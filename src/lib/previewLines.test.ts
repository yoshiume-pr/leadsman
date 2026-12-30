import { describe, expect, it } from "vitest";
import { COLLAPSE_BLANK_KEY, loadCollapseBlank, saveCollapseBlank } from "./collapseBlankPref";
import { manuscriptToParagraphs } from "./docx/manuscript";
import { previewLines } from "./previewLines";

// テストの文は自作（実在の原稿は使わない）
const SAMPLE = [
  "# 第一話　雨の駅",
  "",
  "　雨が降っていた。",
  "",
  "　傘はなかった。",
  "",
  "",
  "---",
  "",
  "## 二",
  "",
  "　|駅舎《えきしゃ》は古い。",
  "［＃挿絵（img/a.png）入る］",
  "",
].join("\r\n");

describe("previewLines：そのまま", () => {
  it("ファイルの 1 行がそのまま 1 行（CRLF でも LF でも）", () => {
    expect(previewLines("あ\r\n\r\nい", false)).toEqual(["あ", "", "い"]);
    expect(previewLines("あ\n\nい", false)).toEqual(["あ", "", "い"]);
  });
});

describe("previewLines：詰める", () => {
  it("Word 書き出しと同じ並び（空行は詰め、--- は空行 1 つ、## の前に空行、二字あけ、挿絵は出さない）", () => {
    expect(previewLines(SAMPLE, true)).toEqual([
      "　　第一話　雨の駅",
      "　雨が降っていた。",
      "　傘はなかった。",
      "",
      "　　二",
      "　|駅舎《えきしゃ》は古い。",
    ]);
  });

  it("決まりは Word 書き出しの関数そのもの（二つに分かれて食い違わない）", () => {
    expect(previewLines(SAMPLE, true)).toEqual(manuscriptToParagraphs(SAMPLE).paras);
  });

  it("ルビの記法は残す（プレビューがルビにする）", () => {
    expect(previewLines("|漢字《かんじ》\n\n", true)).toEqual(["|漢字《かんじ》"]);
  });

  it("元の文字列は変えない（表示のためだけに組み直す）", () => {
    const before = SAMPLE;
    previewLines(SAMPLE, true);
    expect(SAMPLE).toBe(before);
  });
});

describe("collapseBlankPref", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      m,
    };
  };

  it("既定は「そのまま」（今までの見え方を断りなく変えない）", () => {
    expect(loadCollapseBlank(mem())).toBe(false);
    expect(loadCollapseBlank(undefined)).toBe(false);
  });

  it("選んだほうを覚える", () => {
    const s = mem();
    saveCollapseBlank(true, s);
    expect(s.m.get(COLLAPSE_BLANK_KEY)).toBe("collapse");
    expect(loadCollapseBlank(s)).toBe(true);
    saveCollapseBlank(false, s);
    expect(loadCollapseBlank(s)).toBe(false);
  });

  it("読み書きで例外が出ても止まらない", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadCollapseBlank(broken)).toBe(false);
    expect(() => saveCollapseBlank(true, broken)).not.toThrow();
  });
});
