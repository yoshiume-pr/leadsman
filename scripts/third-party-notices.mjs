// 同梱する第三者の部品のライセンス表示（public/licenses/THIRD-PARTY-NOTICES.txt）を作り直す。
//
//   npm run notices
//
// なぜ要るか：配る exe には Rust の部品（tauri・wry ほか）と npm の部品（react ほか）が入っている。
// MIT も Apache-2.0 も「著作権表示と本文を付けて配ること」を条件にしているので、本文を添えずに配れない。
//
// なぜ build に繋がないか：Rust の一覧は cargo に訊くので、cargo の無い環境でブラウザ版を組めなくなる。
// 作り直し忘れは src/lib/thirdPartyNotices.test.ts が見つける（tauri の版が Cargo.lock と食い違うと落ちる）。
//
// Node の標準機能だけで動かす（この用のために部品を足すと、その部品もまた一覧に載せることになる）。

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEBVIEW2_LICENSE = `Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * The name of Microsoft Corporation, or the names of its contributors
may not be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;

const editorDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const tauriDir = join(editorDir, "src-tauri");
const licensesDir = join(editorDir, "public", "licenses");
const outFile = join(licensesDir, "THIRD-PARTY-NOTICES.txt");

// 配る先は Windows だけ。ほかの OS 向けの部品（gtk・objc2 など）は exe に入らないので載せない
const TARGET = "x86_64-pc-windows-msvc";

// フォントの本文は public/licenses に既に置いてある（設定画面から開ける）。同じものを二重に載せない
const FONT_LICENSE_FILES = {
  "@fontsource/biz-udmincho": "BIZUDMincho-OFL.txt",
  "@fontsource/shippori-mincho": "ShipporiMincho-OFL.txt",
};

// ---- 本文の読み取り ----------------------------------------------------------

// 名前が LICENSE などで始まっても、本文ではないもの（LICENSE.spdx は機械向けの目録、license.rs はソース）
const NOT_TEXT_EXT = new Set([
  ".rs", ".toml", ".json", ".spdx", ".html", ".js", ".mjs", ".cjs", ".ts", ".py", ".sh", ".yml", ".yaml", ".lock",
]);
const LICENSE_NAME = /^(licen[sc]e|copying|notice|unlicense|copyright)/i;

function isLicenseFileName(name) {
  return LICENSE_NAME.test(name) && !NOT_TEXT_EXT.has(extname(name).toLowerCase());
}

/** 改行と行末の空白の違いだけで別の本文に数えないよう、揃えてから比べる */
function normalize(text) {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .trim();
}

/** 部品のフォルダにある LICENSE* / COPYING* / NOTICE* を、名前順で返す（LICENSES/ のようなフォルダは一段だけ覗く） */
function readLicenseTexts(dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    if (!LICENSE_NAME.test(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      for (const inner of readdirSync(full).sort()) {
        const innerFull = join(full, inner);
        if (statSync(innerFull).isFile() && !NOT_TEXT_EXT.has(extname(inner).toLowerCase())) {
          found.push({ file: `${name}/${inner}`, text: normalize(readFileSync(innerFull, "utf8")) });
        }
      }
    } else if (isLicenseFileName(name)) {
      found.push({ file: name, text: normalize(readFileSync(full, "utf8")) });
    }
  }
  return found.filter((f) => f.text !== "");
}

// ---- Rust の部品 -------------------------------------------------------------

function collectRust() {
  // --locked：Cargo.lock を書き換えさせない（一覧を作るだけで依存の版が動いては困る）
  const raw = execFileSync(
    "cargo",
    ["metadata", "--format-version", "1", "--locked", "--filter-platform", TARGET],
    { cwd: tauriDir, encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] },
  );
  const meta = JSON.parse(raw);
  const packages = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const root = meta.resolve.root;

  // exe に入るのは「通常の依存」をたどって届くものだけ。build.rs の道具（tauri-build など）や
  // 試験用の部品は組み立てのときに動くだけで、配る物には入らない。
  // （手続きマクロの部品も通常の依存として現れる。厳密には exe に入らないが、生成したコードは入るので、広めに載せておく）
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length > 0) {
    const node = nodes.get(queue.pop());
    for (const dep of node.deps) {
      if (!dep.dep_kinds.some((k) => k.kind === null)) continue;
      if (seen.has(dep.pkg)) continue;
      seen.add(dep.pkg);
      queue.push(dep.pkg);
    }
  }
  seen.delete(root); // アプリ自身は第三者の部品ではない

  return [...seen].map((id) => {
    const p = packages.get(id);
    const dir = dirname(p.manifest_path);
    const texts = readLicenseTexts(dir);
    // license 欄の代わりに license-file で本文を指している部品がある
    if (p.license_file) {
      const full = join(dir, p.license_file);
      const file = p.license_file.replaceAll("\\", "/");
      if (existsSync(full) && !texts.some((t) => t.file === file)) {
        texts.push({ file, text: normalize(readFileSync(full, "utf8")) });
      }
    }
    return {
      name: p.name,
      version: p.version,
      license: p.license ?? (p.license_file ? `（${p.license_file} を参照）` : "（記載なし）"),
      repository: p.repository ?? p.homepage ?? "",
      // 取得元が無い＝手元に写した部品（vendor/wry）。直してあることを一覧でも分かるようにする
      note: p.source === null ? "このアプリ用に一部を直したもの（src-tauri/vendor） modified for this app" : "",
      texts,
    };
  });
}

// ---- npm の部品 --------------------------------------------------------------

function collectNpm() {
  const lock = JSON.parse(readFileSync(join(editorDir, "package-lock.json"), "utf8"));
  const pkgs = lock.packages;

  /** node の探し方と同じく、使う側のフォルダから上へ向かって node_modules を探す */
  function resolve(fromPath, name) {
    let base = fromPath;
    for (;;) {
      const candidate = `${base === "" ? "" : `${base}/`}node_modules/${name}`;
      if (pkgs[candidate]) return candidate;
      if (base === "") return null;
      const i = base.lastIndexOf("/node_modules/");
      base = i === -1 ? "" : base.slice(0, i);
    }
  }

  // 画面に入るのは dependencies とその先だけ。devDependencies（vite・vitest など）は組み立ての道具で、配る物に入らない
  const seen = new Set();
  const queue = [];
  for (const name of Object.keys(pkgs[""].dependencies ?? {})) queue.push(["", name]);
  while (queue.length > 0) {
    const [from, name] = queue.pop();
    const path = resolve(from, name);
    if (path === null || seen.has(path)) continue; // 入れていない任意の依存は飛ばす
    seen.add(path);
    const entry = pkgs[path];
    // peerDependencies も束ねられて画面に入る（react-dom から見た react など）
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const dep of Object.keys(entry[field] ?? {})) queue.push([path, dep]);
    }
  }

  return [...seen].map((path) => {
    const name = path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
    const dir = join(editorDir, ...path.split("/"));
    // package-lock.json に license が無い古い形のときは、部品の package.json を見る
    let manifest = {};
    const manifestPath = join(dir, "package.json");
    if (existsSync(manifestPath)) manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const repo = manifest.repository;
    const repository = (typeof repo === "string" ? repo : (repo?.url ?? ""))
      .replace(/^git\+/, "")
      .replace(/\.git$/, "");
    const fontFile = FONT_LICENSE_FILES[name];
    if (fontFile && !existsSync(join(licensesDir, fontFile))) {
      throw new Error(`フォントのライセンス本文がありません：public/licenses/${fontFile}`);
    }
    return {
      name,
      version: pkgs[path].version,
      license: pkgs[path].license ?? manifest.license ?? "（記載なし）",
      repository,
      note: "",
      seeFile: fontFile ?? null,
      texts: fontFile ? [] : readLicenseTexts(dir),
    };
  });
}

// ---- 組み立て ----------------------------------------------------------------

const byName = (a, b) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : a.version > b.version ? 1 : 0;

const rust = collectRust().sort(byName);
const npm = collectNpm().sort(byName);

// 同じ本文は一度だけ載せる（Apache-2.0 の本文は 200 個近い部品で一字一句同じ）。
// 番号は名前順に部品を見ていって最初に出た順に振る。日時や実行のたびに変わるものは使わない
const bodies = []; // { no, text, users: ["名前 版（ファイル名）"] }
const bodyByHash = new Map();
function register(kind, part) {
  part.bodyNos = [];
  for (const { file, text } of part.texts) {
    const hash = createHash("sha256").update(text).digest("hex");
    let body = bodyByHash.get(hash);
    if (!body) {
      body = { no: bodies.length + 1, text, users: [] };
      bodies.push(body);
      bodyByHash.set(hash, body);
    }
    body.users.push(`${part.name} ${part.version}（${kind}、${file}）`);
    if (!part.bodyNos.includes(body.no)) part.bodyNos.push(body.no);
  }
}
for (const part of rust) register("Rust", part);
for (const part of npm) register("npm", part);

function listLines(parts) {
  const lines = [];
  for (const p of parts) {
    lines.push(`${p.name} ${p.version}`);
    lines.push(`  ライセンス License: ${p.license}`);
    if (p.repository) lines.push(`  入手元 Source: ${p.repository}`);
    if (p.note) lines.push(`  備考 Note: ${p.note}`);
    if (p.seeFile) lines.push(`  本文 Text: ${p.seeFile}（この一覧と同じ場所にあります in this folder）`);
    else if (p.bodyNos.length > 0) lines.push(`  本文 Text: ${p.bodyNos.map((n) => `[${n}]`).join(" ")}`);
    else lines.push("  本文 Text: 部品に本文のファイルが付いていません。上のライセンス名（SPDX）のとおりです (no license file in the package; see the SPDX name above)");
    lines.push("");
  }
  return lines;
}

const RULE = "=".repeat(78);
const out = [
  "Leadsman に含まれる第三者の部品 / Third-party components in Leadsman",
  "",
  "このアプリは次の部品を含みます。それぞれの部品は、ここに記したライセンスに従って配られています。",
  "前半が部品の一覧、後半がライセンスの本文です。一覧の「本文 Text: [番号]」は、後半の同じ番号の本文を指します。",
  "同じ本文は一度だけ載せ、それを使う部品の名前を並べています。",
  "",
  "This app contains the components below, each distributed under the license noted with it.",
  "The first part lists the components; the second part holds the license texts. \"Text: [n]\" points to text n.",
  "",
  RULE,
  `Rust の部品 / Rust packages（${rust.length}）`,
  RULE,
  "",
  ...listLines(rust),
  RULE,
  `npm の部品 / npm packages（${npm.length}）`,
  RULE,
  "",
  ...listLines(npm),
  RULE,
  `ライセンスの本文 / License texts（${bodies.length}）`,
  RULE,
  "",
];
for (const body of bodies) {
  out.push("-".repeat(78));
  out.push(`[${body.no}] 次の部品のライセンス / License of:`);
  for (const user of body.users) out.push(`  - ${user}`);
  out.push("-".repeat(78));
  out.push("");
  out.push(body.text);
  out.push("");
}
// Cargo にも npm にも名前の出ない同梱物。webview2-com-sys が Microsoft の WebView2 ローダーを
// アプリに結び付けるが、crate にはその利用条件の文面が入っていないので、ここに持つ
out.push("-".repeat(78));
out.push("Microsoft WebView2 ローダー（WebView2 SDK の一部。webview2-com-sys がアプリに結び付ける） / Microsoft WebView2 Loader");
out.push("-".repeat(78));
out.push("");
out.push(WEBVIEW2_LICENSE);
out.push("");
const result = `${out.join("\n").trimEnd()}\n`;

// 配るファイルに、この PC の利用者名やフォルダの場所を混ぜない。
// 本文にそういうものは入らないはずだが、部品のフォルダは利用者フォルダの下にあるので、万一を書き出す前に止める
const home = homedir();
const leaks = [home, home.replaceAll("\\", "/")].filter((s) => s.length > 3 && result.includes(s));
if (leaks.length > 0 || /[A-Za-z]:\\Users\\/.test(result)) {
  throw new Error("一覧にこの PC のフォルダの場所が混ざっています。書き出しをやめました");
}

mkdirSync(licensesDir, { recursive: true });
writeFileSync(outFile, result, "utf8");

// ---- 報告 --------------------------------------------------------------------

function tally(parts) {
  const counts = new Map();
  for (const p of parts) counts.set(p.license, (counts.get(p.license) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}
// 条件の重いもの（改変したソースの公開を求めるなど）は、配る前に人の目で確かめたいので名前を出す
const CAREFUL = /GPL|MPL|EPL|CDDL|EUPL|OSL|SSPL|CC-BY-SA|CC-BY-NC/i;

console.log("public/licenses/THIRD-PARTY-NOTICES.txt を作り直しました");
console.log(`  大きさ: ${Buffer.byteLength(result, "utf8")} バイト`);
console.log(`  部品: Rust ${rust.length} 個、npm ${npm.length} 個／本文 ${bodies.length} 種類`);
for (const [label, parts] of [["Rust", rust], ["npm", npm]]) {
  console.log(`\n${label} のライセンス別の数`);
  for (const [license, count] of tally(parts)) console.log(`  ${String(count).padStart(4)}  ${license}`);
}
const careful = [...rust, ...npm].filter((p) => CAREFUL.test(p.license));
console.log(`\n注意の要るライセンス（GPL・LGPL・MPL など）を含む部品: ${careful.length} 個`);
for (const p of careful) console.log(`  ${p.name} ${p.version}: ${p.license}`);
const missing = [...rust, ...npm].filter((p) => !p.seeFile && p.texts.length === 0);
console.log(`\n本文が見つからなかった部品: ${missing.length} 個`);
for (const p of missing) console.log(`  ${p.name} ${p.version}: ${p.license}`);
