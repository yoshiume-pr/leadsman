import { describe, expect, it } from "vitest";
import {
  LINE_CHARS_KEY_HORIZONTAL,
  LINE_CHARS_KEY_VERTICAL,
  loadLineChars,
  saveLineChars,
} from "./lineCharsPref";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

const throwing = {
  getItem: () => { throw new DOMException("blocked", "SecurityError"); },
  setItem: () => { throw new DOMException("blocked", "SecurityError"); },
  removeItem: () => { throw new DOMException("blocked", "SecurityError"); },
};

describe("行の字数の記憶", () => {
  it("何も保存されていなければ null（窓いっぱい）", () => {
    expect(loadLineChars(true, memory())).toBeNull();
    expect(loadLineChars(false, memory())).toBeNull();
  });

  it("書字方向ごとに別々に覚える", () => {
    const s = memory();
    saveLineChars(false, 40, s);
    saveLineChars(true, 30, s);
    expect(s.getItem(LINE_CHARS_KEY_HORIZONTAL)).toBe("40");
    expect(s.getItem(LINE_CHARS_KEY_VERTICAL)).toBe("30");
    expect(loadLineChars(false, s)).toBe(40);
    expect(loadLineChars(true, s)).toBe(30);
  });

  it("null を保存すると消える（窓いっぱいに戻る）。もう一方は残る", () => {
    const s = memory();
    saveLineChars(false, 40, s);
    saveLineChars(true, 30, s);
    saveLineChars(false, null, s);
    expect(loadLineChars(false, s)).toBeNull();
    expect(loadLineChars(true, s)).toBe(30);
  });

  it("壊れた値・範囲外の値は null に倒す", () => {
    for (const bad of ["abc", "", "4.5", "-3", "9", "201", "40字"]) {
      const s = memory();
      s.setItem(LINE_CHARS_KEY_HORIZONTAL, bad);
      expect(loadLineChars(false, s)).toBeNull();
    }
  });

  it("範囲の端はそのまま読める", () => {
    const s = memory();
    s.setItem(LINE_CHARS_KEY_HORIZONTAL, "10");
    s.setItem(LINE_CHARS_KEY_VERTICAL, "200");
    expect(loadLineChars(false, s)).toBe(10);
    expect(loadLineChars(true, s)).toBe(200);
  });

  it("localStorage が投げても落ちない", () => {
    expect(loadLineChars(true, throwing)).toBeNull();
    expect(() => saveLineChars(true, 30, throwing)).not.toThrow();
    expect(() => saveLineChars(true, null, throwing)).not.toThrow();
  });

  it("保存先が無くても落ちない", () => {
    expect(loadLineChars(true, undefined)).toBeNull();
  });
});
