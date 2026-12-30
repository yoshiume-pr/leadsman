import { expect, it } from "vitest";
import lockRaw from "../../src-tauri/Cargo.lock?raw";
import notices from "../../public/licenses/THIRD-PARTY-NOTICES.txt?raw";

/**
 * 配る exe に入る第三者の部品のライセンス表示（public/licenses/THIRD-PARTY-NOTICES.txt）は、
 * `npm run notices` で作り直す。build には繋いでいない（cargo の無い環境でブラウザ版を組めなくなる）ので、
 * 部品の版を上げたのに作り直し忘れると、古い一覧のまま配ってしまう。ここで止める。
 */

/** 一覧の見出しは「名前 版」で行が始まる。本文の中にたまたま出てくる名前と取り違えないよう、行頭で探す */
function listed(name: string): boolean {
  return notices.split(/\r?\n/).some((line) => line.startsWith(`${name} `));
}

it("主な部品が一覧に載っている", () => {
  for (const name of ["tauri", "wry", "tao", "serde", "react", "react-dom"]) {
    expect(listed(name), name).toBe(true);
  }
});

it("一覧の tauri の版が Cargo.lock と同じ（上げたら npm run notices で作り直す）", () => {
  const lock = lockRaw.replaceAll("\r\n", "\n");
  const tauri = lock.split("[[package]]").filter((p) => p.includes('\nname = "tauri"\n'));
  expect(tauri).toHaveLength(1);
  const version = /\nversion = "([^"]+)"/.exec(tauri[0])?.[1];
  expect(version).toBeTruthy();
  expect(notices.split(/\r?\n/)).toContain(`tauri ${version}`);
});

it("この PC のフォルダの場所が混ざっていない", () => {
  // 部品の本文は利用者フォルダの下（cargo の置き場）から読むので、場所ごと写していないことを確かめる
  expect(notices).not.toContain("C:\\Users");
  expect(notices).not.toContain("C:/Users");
});
