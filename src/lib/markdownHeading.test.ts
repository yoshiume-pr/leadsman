import { describe, expect, it } from "vitest";
import { parseHeadingLine } from "./markdownHeading";

describe("parseHeadingLine", () => {
  it("`# 見出し` を見出しにして # を外す", () => {
    expect(parseHeadingLine("# 序章")).toEqual({ level: 1, text: "序章" });
  });

  it("`## 見出し` も見出し", () => {
    expect(parseHeadingLine("## 小見出し")).toEqual({ level: 2, text: "小見出し" });
  });

  it("見出しの中のルビ記法はそのまま残す（プレビューが後で解く）", () => {
    expect(parseHeadingLine("# ｜戸田修《とだおさむ》")).toEqual({
      level: 1,
      text: "｜戸田修《とだおさむ》",
    });
  });

  it("行の途中の # や、空白の無い #タグ は本文のまま", () => {
    expect(parseHeadingLine("彼は # を書いた")).toBeNull();
    expect(parseHeadingLine("#タグ")).toBeNull();
    expect(parseHeadingLine("##タグ")).toBeNull();
  });

  it("行頭が空白・全角 # ・三つ以上の # は見出しにしない", () => {
    expect(parseHeadingLine(" # 見出し")).toBeNull();
    expect(parseHeadingLine("　# 見出し")).toBeNull();
    expect(parseHeadingLine("＃ 見出し")).toBeNull();
    expect(parseHeadingLine("### 見出し")).toBeNull();
  });

  it("本文の無い `# ` だけの行は見出しにしない", () => {
    expect(parseHeadingLine("# ")).toBeNull();
    expect(parseHeadingLine("#   ")).toBeNull();
    expect(parseHeadingLine("")).toBeNull();
  });
});
