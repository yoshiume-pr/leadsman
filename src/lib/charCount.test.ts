import { describe, expect, it } from "vitest";
import { charCountLabel, countChars, countSelection } from "./charCount";

describe("countChars", () => {
  it("本文の字数を数える", () => {
    expect(countChars("あいうえお")).toBe(5);
  });

  it("改行は数えない（作者が知りたいのは本文の量）", () => {
    expect(countChars("あい\nうえ")).toBe(4);
  });

  it("改行の書き方で数が変わらない", () => {
    expect(countChars("あい\r\nうえ")).toBe(countChars("あい\nうえ"));
  });

  it("ルビ記法も字数に入れる（ファイルにある通りを数える）", () => {
    // 記法を除いて数えると、投稿先の字数と合わなくなる
    expect(countChars("|雨《あめ》")).toBe(6);
  });

  it("空は 0", () => {
    expect(countChars("")).toBe(0);
  });

  it("絵文字や合字を1つと数える", () => {
    expect(countChars("👍")).toBe(1);
  });
});

describe("countSelection", () => {
  it("選んだ範囲の字数を数える", () => {
    expect(countSelection("あいうえお", 1, 4)).toBe(3);
  });

  it("選んでいない（キャレットだけ）なら null", () => {
    expect(countSelection("あいうえお", 2, 2)).toBeNull();
  });

  it("改行は数えない（全体の数え方と同じ）", () => {
    expect(countSelection("あい\nうえ", 0, 5)).toBe(4);
    expect(countSelection("あい\r\nうえ", 0, 6)).toBe(4);
  });

  it("改行だけを選んだときは null（0字を出さない）", () => {
    expect(countSelection("あ\n\nい", 1, 3)).toBeNull();
  });

  it("絵文字を1字と数える", () => {
    expect(countSelection("a👍b", 0, 4)).toBe(3);
  });

  it("範囲が逆でも、本文の外にはみ出しても数えられる", () => {
    expect(countSelection("あいうえお", 4, 1)).toBe(3);
    expect(countSelection("あいう", 1, 99)).toBe(2);
    expect(countSelection("あいう", -5, 2)).toBe(2);
  });
});

describe("charCountLabel", () => {
  it("選択がなければ全体だけ", () => {
    expect(charCountLabel(13047, null)).toBe("13,047字");
  });

  it("選択があれば括弧で添える", () => {
    expect(charCountLabel(13047, 120)).toBe("13,047字（選択 120字）");
  });
});
