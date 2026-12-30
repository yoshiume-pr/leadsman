import { describe, expect, it } from "vitest";
import { LINE_WIDTH_KEY, loadLineFixed, saveLineFixed } from "./lineWidthPref";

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

describe("行幅の記憶", () => {
  it("何も保存されていなければ固定", () => {
    expect(loadLineFixed(memory())).toBe(true);
  });

  it("可変を保存すると、次に読んでも可変", () => {
    const s = memory();
    saveLineFixed(false, s);
    expect(s.getItem(LINE_WIDTH_KEY)).toBe("variable");
    expect(loadLineFixed(s)).toBe(false);
  });

  it("固定に戻せる", () => {
    const s = memory();
    saveLineFixed(false, s);
    saveLineFixed(true, s);
    expect(loadLineFixed(s)).toBe(true);
  });

  it("壊れた保存値は固定に倒す", () => {
    const s = memory();
    s.setItem(LINE_WIDTH_KEY, "???");
    expect(loadLineFixed(s)).toBe(true);
  });

  it("storage が例外を投げても落ちない（読めなければ固定）", () => {
    expect(loadLineFixed(throwing)).toBe(true);
    expect(() => saveLineFixed(false, throwing)).not.toThrow();
  });
});
