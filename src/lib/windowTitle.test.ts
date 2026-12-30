import { describe, expect, it } from "vitest";
import { windowTitle } from "./windowTitle";

describe("窓の題", () => {
  it("話を開いていなければアプリ名だけ", () => {
    expect(windowTitle(null, false)).toBe("執筆エディタ");
    expect(windowTitle(null, true)).toBe("執筆エディタ");
  });

  it("開いている話は「第N話 タイトル — 執筆エディタ」", () => {
    expect(windowTitle("第01話_雨.txt", false)).toBe("第1話 雨 — 執筆エディタ");
  });

  it("未保存なら先頭に ●", () => {
    expect(windowTitle("第12話_霧の中.md", true)).toBe("● 第12話 霧の中 — 執筆エディタ");
  });

  it("序章やパートも一覧と同じ呼び名で出る", () => {
    expect(windowTitle("序章.md", false)).toBe("序章 — 執筆エディタ");
  });

  it("話数の読めないファイルはファイル名の幹をそのまま出す", () => {
    expect(windowTitle("解説_史実メモ.txt", false)).toBe("解説_史実メモ — 執筆エディタ");
  });
});
