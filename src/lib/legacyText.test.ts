import { describe, expect, it } from "vitest";
import { decodeLegacy, utf8CopyName } from "./legacyText";
import { dropMessage } from "./dropGuide";
import { copyNameOf } from "./saveFileAs";

const bytes = (...b: number[]) => new Uint8Array(b);

describe("decodeLegacy", () => {
  it("Shift_JIS を読む（改行はそのまま）", () => {
    // 海の音 CRLF
    expect(decodeLegacy(bytes(0x8a, 0x43, 0x82, 0xcc, 0x89, 0xb9, 0x0d, 0x0a))).toEqual({ text: "海の音\r\n", encoding: "Shift_JIS" });
  });
  it("UTF-16 は BOM で見分ける", () => {
    expect(decodeLegacy(bytes(0xff, 0xfe, 0x77, 0x6d))).toEqual({ text: "海", encoding: "UTF-16" });
    expect(decodeLegacy(bytes(0xfe, 0xff, 0x6d, 0x77))).toEqual({ text: "海", encoding: "UTF-16" });
  });
  it("EUC-JP を半角カナの羅列と取り違えない", () => {
    // 海の音
    expect(decodeLegacy(bytes(0xb3, 0xa4, 0xa4, 0xce, 0xb2, 0xbb))).toEqual({ text: "海の音", encoding: "EUC-JP" });
  });
  it("どれとしても読めなければ null（推測で化けた本文を作らない）", () => {
    expect(decodeLegacy(bytes(0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xff))).toBeNull();
    expect(decodeLegacy(bytes(0xff, 0xfe, 0x77))).toBeNull();
  });
});

describe("名前と案内", () => {
  it("UTF-8 の写しの名前は、既にあるものを避ける", () => {
    expect(utf8CopyName("第03話_波.txt", [])).toBe("第03話_波_UTF-8.txt");
    expect(utf8CopyName("a.md", ["A_utf-8.md"])).toBe("a_UTF-8_2.md");
  });
  it("写しの名前", () => {
    expect(copyNameOf("第03話_波.txt")).toBe("第03話_波_写し.txt");
  });
  it("落とされたファイルの名前を言う", () => {
    expect(dropMessage(["波.txt"])).toContain("「波.txt」は");
    expect(dropMessage(["a", "b", "c"])).toContain("ほか2件");
    expect(dropMessage([])).toContain("フォルダを選ぶ");
  });
});
