import { describe, expect, it } from "vitest";
import { FONT_KEY, FONT_WEIGHT_KEY, loadFont, loadFontWeight, saveFont, saveFontWeight } from "./fontPref";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const throwing = {
  getItem: () => { throw new DOMException("blocked", "SecurityError"); },
  setItem: () => { throw new DOMException("blocked", "SecurityError"); },
};

describe("書体の記憶", () => {
  it("何も保存されていなければしっぽり明朝", () => {
    expect(loadFont(memory())).toBe("shippori");
  });

  it("選んだ書体が次に読んでも残る", () => {
    const s = memory();
    saveFont("bizud", s);
    expect(s.getItem(FONT_KEY)).toBe("bizud");
    expect(loadFont(s)).toBe("bizud");
    saveFont("yu", s);
    expect(loadFont(s)).toBe("yu");
  });

  it("パソコンのフォントも覚える", () => {
    const s = memory();
    saveFont("local:HG正楷書体-PRO", s);
    expect(loadFont(s)).toBe("local:HG正楷書体-PRO");
    s.setItem(FONT_KEY, "local:");
    expect(loadFont(s)).toBe("shippori");
  });

  it("知らない保存値は既定に倒す", () => {
    const s = memory();
    s.setItem(FONT_KEY, "comic-sans");
    expect(loadFont(s)).toBe("shippori");
  });

  it("storage が例外を投げても落ちない", () => {
    expect(loadFont(throwing)).toBe("shippori");
    expect(() => saveFont("yu", throwing)).not.toThrow();
  });
});

describe("太さの記憶", () => {
  it("何も保存されていなければ標準", () => {
    expect(loadFontWeight(memory())).toBe("normal");
  });

  it("太めを保存すると次に読んでも太め", () => {
    const s = memory();
    saveFontWeight("bold", s);
    expect(s.getItem(FONT_WEIGHT_KEY)).toBe("bold");
    expect(loadFontWeight(s)).toBe("bold");
  });

  it("壊れた保存値は標準に倒す", () => {
    const s = memory();
    s.setItem(FONT_WEIGHT_KEY, "900");
    expect(loadFontWeight(s)).toBe("normal");
  });

  it("storage が例外を投げても落ちない", () => {
    expect(loadFontWeight(throwing)).toBe("normal");
    expect(() => saveFontWeight("bold", throwing)).not.toThrow();
  });
});
