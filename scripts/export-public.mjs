// 公開用の一式を、別のフォルダに書き出す（node scripts/export-public.mjs <出力先> [--deny <語の一覧>]）。
//
// 入れるのは editor/ の中で git が追っているファイルだけ（履歴は持っていかない）。
// release/ の中身（利用者向けの README・Issue のひな形・配布の手順）を一番上に置き、
// 開発用の README は docs/開発メモ.md に回す。
//
// --deny に渡したファイルの各行（公開したくない語）がどこかに残っていたら、書き出しをやめる。
// 語の一覧そのものは公開物に入れたくないので、このリポジトリの外に置く。
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir, userInfo } from "node:os";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const denyAt = args.indexOf("--deny");
const denyFile = denyAt >= 0 ? args[denyAt + 1] : null;
const out = args.find((a, i) => !a.startsWith("--") && i !== denyAt + 1 - (denyAt < 0 ? 1e9 : 0));
if (!out) throw new Error("出力先のフォルダを渡してください");
const dest = resolve(out);
if (existsSync(dest) && readdirSync(dest).some((n) => n !== ".git")) {
  throw new Error(`出力先が空ではありません: ${dest}`);
}

const files = execFileSync("git", ["-c", "core.quotepath=off", "ls-files", "-z"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
for (const rel of files) {
  if (!existsSync(join(root, rel))) continue;
  let to = rel;
  if (rel.startsWith("release/")) to = rel.slice("release/".length);
  else if (rel === "README.md") to = "docs/開発メモ.md";
  mkdirSync(dirname(join(dest, to)), { recursive: true });
  cpSync(join(root, rel), join(dest, to));
}

// ---- 公開したくないものが残っていないか --------------------------------------
const TEXT = /\.(ts|tsx|js|mjs|json|md|txt|css|html|rs|toml|yml|yaml|svg|lock)$|(^|\/)(LICENSE|\.gitignore)$/;
const words = [homedir(), userInfo().username];
if (denyFile) {
  for (const line of readFileSync(denyFile, "utf8").split(/\r?\n/)) if (line.trim()) words.push(line.trim());
}
const hits = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === ".git") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    const rel = full.slice(dest.length + 1).replaceAll("\\", "/");
    if (!TEXT.test(rel)) continue;
    const text = readFileSync(full, "utf8");
    for (const w of words) {
      if (w.length >= 3 && text.toLowerCase().includes(w.toLowerCase())) hits.push(`${rel}: 「${w}」`);
    }
  }
})(dest);
if (hits.length > 0) {
  writeFileSync(join(dest, "..", "export-public-hits.txt"), `${hits.join("\n")}\n`);
  throw new Error(`公開したくない語が ${hits.length} か所に残っています。出力先の隣の export-public-hits.txt を見てください`);
}
console.log(`${dest} に ${files.length} 個のファイルを書き出しました`);
