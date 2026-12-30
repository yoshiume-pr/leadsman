import { describe, expect, it } from "vitest";
import { DEFAULT_FONT, FONT_OPTIONS, LINE_HEIGHT, manuscriptStyle } from "./manuscriptStyle";

describe("manuscriptStyle", () => {
  it("縦書きでは writing-mode が vertical-rl になる", () => {
    expect(manuscriptStyle(true).writingMode).toBe("vertical-rl");
  });

  it("横書きでは writing-mode が horizontal-tb になる", () => {
    expect(manuscriptStyle(false).writingMode).toBe("horizontal-tb");
  });

  it("行間はどちらでも同じ（縦横で読み味を変えない）", () => {
    expect(manuscriptStyle(true).lineHeight).toBe(LINE_HEIGHT);
    expect(manuscriptStyle(false).lineHeight).toBe(LINE_HEIGHT);
  });

  it("どの書体でも明朝系で締める（既定の sans では原稿に見えない）", () => {
    for (const f of FONT_OPTIONS) {
      expect(String(manuscriptStyle(true, f.id).fontFamily)).toMatch(/serif$/);
    }
  });

  it("游明朝は従来の並びのまま（同梱の書体を前に足していない）", () => {
    expect(String(manuscriptStyle(true, "yu").fontFamily)).toBe(
      '"Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "Noto Serif JP", serif'
    );
  });

  it("同梱の書体は先頭に来て、字が無いときは游明朝に落ちる", () => {
    const shippori = String(manuscriptStyle(true, "shippori").fontFamily);
    expect(shippori.startsWith('"Shippori Mincho", "Yu Mincho"')).toBe(true);
    const bizud = String(manuscriptStyle(true, "bizud").fontFamily);
    expect(bizud.startsWith('"BIZ UDMincho", "Yu Mincho"')).toBe(true);
  });

  it("太さ：標準は 400、太めはしっぽり 600・BIZ UD 700・游明朝 600", () => {
    expect(manuscriptStyle(true, "shippori", "normal").fontWeight).toBe(400);
    expect(manuscriptStyle(true, "shippori", "bold").fontWeight).toBe(600);
    expect(manuscriptStyle(true, "bizud", "normal").fontWeight).toBe(400);
    expect(manuscriptStyle(true, "bizud", "bold").fontWeight).toBe(700);
    expect(manuscriptStyle(true, "yu", "normal").fontWeight).toBe(400);
    expect(manuscriptStyle(true, "yu", "bold").fontWeight).toBe(600);
  });

  it("書体を渡さなければ既定の書体", () => {
    expect(manuscriptStyle(true).fontFamily).toBe(manuscriptStyle(true, DEFAULT_FONT).fontFamily);
  });
});

describe("パソコンのフォント", () => {
  it("名前を引用符で囲み、無い PC では明朝に落ちる", () => {
    const f = String(manuscriptStyle(true, "local:HG正楷書体-PRO").fontFamily);
    expect(f.startsWith('"HG正楷書体-PRO", ')).toBe(true);
    expect(f).toMatch(/serif$/);
  });
  it("名前に引用符があっても、CSS の文字列の外へ出ない", () => {
    expect(String(manuscriptStyle(true, 'local:a"\\b').fontFamily).startsWith('"a\\"\\\\b", ')).toBe(true);
  });
});
