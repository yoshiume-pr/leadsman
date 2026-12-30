import { describe, expect, it } from "vitest";
import { clampChars, lineCharsCapStyle, MAX_LINE_CHARS, MIN_LINE_CHARS, pxToChars } from "./lineChars";
import { PAGE_FORMATS, editorLineCapStyle } from "./pageFormat";

describe("pxToChars", () => {
  it("文字の大きさで割って四捨五入する", () => {
    expect(pxToChars(680, 17)).toBe(40);
    expect(pxToChars(680 + 8, 17)).toBe(40); // 半字（8.5）未満は切り下げ
    expect(pxToChars(680 + 9, 17)).toBe(41);
  });

  it("文字の大きさが違っても、同じ字数なら同じ値", () => {
    expect(pxToChars(38 * 20, 20)).toBe(38);
    expect(pxToChars(38 * 12, 12)).toBe(38);
  });

  it("不正な入力は下限に倒す", () => {
    expect(pxToChars(100, 0)).toBe(MIN_LINE_CHARS);
    expect(pxToChars(NaN, 17)).toBe(MIN_LINE_CHARS);
  });
});

describe("clampChars", () => {
  it("10〜200 に収める", () => {
    expect(clampChars(3)).toBe(MIN_LINE_CHARS);
    expect(clampChars(9999)).toBe(MAX_LINE_CHARS);
    expect(clampChars(38)).toBe(38);
  });

  it("小数は四捨五入、数でなければ下限", () => {
    expect(clampChars(37.6)).toBe(38);
    expect(clampChars(NaN)).toBe(MIN_LINE_CHARS);
  });
});

describe("lineCharsCapStyle", () => {
  it("null（窓いっぱい）なら何も足さない", () => {
    expect(lineCharsCapStyle(null, true)).toEqual({});
    expect(lineCharsCapStyle(null, false, 15)).toEqual({});
  });

  it("判型の上限と同じ式で寸法を出す（文庫の 40 字と同じ値になる）", () => {
    const bunko = PAGE_FORMATS.find((f) => f.id === "bunko")!;
    for (const vertical of [true, false]) {
      expect(lineCharsCapStyle(40, vertical, 15)).toEqual(editorLineCapStyle(bunko, vertical, true, 15));
    }
  });

  it("縦書きは高さ（上端に寄せたまま）、横書きは幅（中央・block）", () => {
    expect(lineCharsCapStyle(30, true)).toEqual({ maxHeight: "calc(30em + 2 * 1.5rem + 3px)" });
    expect(lineCharsCapStyle(30, false, 15)).toEqual({
      maxWidth: "calc(30em + 2 * 1.5rem + 18px)",
      margin: "0 auto",
      display: "block",
    });
  });

  it("範囲外の字数は範囲に収めてから寸法にする", () => {
    expect(lineCharsCapStyle(2, true).maxHeight).toContain("calc(10em");
    expect(lineCharsCapStyle(500, true).maxHeight).toContain("calc(200em");
  });
});
