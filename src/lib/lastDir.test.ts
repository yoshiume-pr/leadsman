import { describe, expect, it } from "vitest";
import { lastDirKey, loadLastDir, saveLastDir } from "./lastDir";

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

describe("前回のフォルダ（階層の中）の記憶", () => {
  it("何も無ければ null", () => {
    expect(loadLastDir("原稿", memory())).toBeNull();
  });

  it("Vault の名前ごとに覚える", () => {
    const s = memory();
    saveLastDir("原稿", "episodes/old", s);
    saveLastDir("別の作品", "本文", s);
    expect(s.getItem(lastDirKey("原稿"))).toBe("episodes/old");
    expect(loadLastDir("原稿", s)).toBe("episodes/old");
    expect(loadLastDir("別の作品", s)).toBe("本文");
  });

  it("根（空文字）は「記憶なし」と区別して覚える", () => {
    const s = memory();
    saveLastDir("原稿", "", s);
    expect(loadLastDir("原稿", s)).toBe("");
  });

  it("localStorage が使えなくても投げない", () => {
    expect(loadLastDir("原稿", throwing)).toBeNull();
    expect(() => saveLastDir("原稿", "x", throwing)).not.toThrow();
  });
});
