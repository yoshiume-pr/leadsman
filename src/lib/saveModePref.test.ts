import { describe, expect, it } from "vitest";
import { loadSaveMode, SAVE_MODE_KEY, saveSaveMode } from "./saveModePref";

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

describe("保存モードの記憶", () => {
  it("何も保存されていなければ自動保存", () => {
    expect(loadSaveMode(memory())).toBe("auto");
  });

  it("手動を保存すると、次に読んでも手動", () => {
    const s = memory();
    saveSaveMode("manual", s);
    expect(s.getItem(SAVE_MODE_KEY)).toBe("manual");
    expect(loadSaveMode(s)).toBe("manual");
  });

  it("自動に戻せる", () => {
    const s = memory();
    saveSaveMode("manual", s);
    saveSaveMode("auto", s);
    expect(loadSaveMode(s)).toBe("auto");
  });

  it("壊れた保存値は自動保存に倒す", () => {
    const s = memory();
    s.setItem(SAVE_MODE_KEY, "???");
    expect(loadSaveMode(s)).toBe("auto");
  });

  it("storage が例外を投げても落ちない（読めなければ自動保存）", () => {
    expect(loadSaveMode(throwing)).toBe("auto");
    expect(() => saveSaveMode("manual", throwing)).not.toThrow();
  });
});
