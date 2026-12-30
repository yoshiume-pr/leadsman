import { describe, expect, it } from "vitest";
import {
  loadPageBreaks,
  PAGE_BREAKS_KEY_HORIZONTAL,
  PAGE_BREAKS_KEY_LEGACY,
  PAGE_BREAKS_KEY_VERTICAL,
  savePageBreaks,
} from "./pageBreaksPref";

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

describe("ページ区切りの記憶（書字方向ごと）", () => {
  it("何も保存されていなければ、縦書きは区切る・横書きはつなげる", () => {
    const s = memory();
    expect(loadPageBreaks(true, s)).toBe(true);
    expect(loadPageBreaks(false, s)).toBe(false);
  });

  it("縦書きでつなげるを保存しても、横書きの記憶には影響しない（逆も同様）", () => {
    const s = memory();
    savePageBreaks(true, false, s);
    expect(s.getItem(PAGE_BREAKS_KEY_VERTICAL)).toBe("joined");
    expect(loadPageBreaks(true, s)).toBe(false);
    expect(loadPageBreaks(false, s)).toBe(false); // 既定のまま

    savePageBreaks(false, true, s);
    expect(s.getItem(PAGE_BREAKS_KEY_HORIZONTAL)).toBe("break");
    expect(loadPageBreaks(false, s)).toBe(true);
    expect(loadPageBreaks(true, s)).toBe(false); // 縦書きの記憶はそのまま
  });

  it("区切るに戻せる", () => {
    const s = memory();
    savePageBreaks(true, false, s);
    savePageBreaks(true, true, s);
    expect(loadPageBreaks(true, s)).toBe(true);
  });

  it("壊れた保存値は既定に倒す", () => {
    const s = memory();
    s.setItem(PAGE_BREAKS_KEY_VERTICAL, "???");
    s.setItem(PAGE_BREAKS_KEY_HORIZONTAL, "???");
    expect(loadPageBreaks(true, s)).toBe(true);
    expect(loadPageBreaks(false, s)).toBe(false);
  });

  it("方向を分ける前の鍵は、縦書きの記憶として読む（横書きには効かない）", () => {
    const s = memory();
    s.setItem(PAGE_BREAKS_KEY_LEGACY, "break");
    savePageBreaks(false, false, s);
    expect(loadPageBreaks(true, s)).toBe(true);
    s.setItem(PAGE_BREAKS_KEY_LEGACY, "joined");
    expect(loadPageBreaks(true, s)).toBe(false);
    // 横書きは旧鍵を読まない：旧鍵が break でも既定（つなげる）のまま
    s.setItem(PAGE_BREAKS_KEY_LEGACY, "break");
    const t = memory();
    t.setItem(PAGE_BREAKS_KEY_LEGACY, "break");
    expect(loadPageBreaks(false, t)).toBe(false);
    // 新しい鍵があればそちらが勝つ
    savePageBreaks(true, true, s);
    s.setItem(PAGE_BREAKS_KEY_LEGACY, "joined");
    expect(loadPageBreaks(true, s)).toBe(true);
  });

  it("storage が例外を投げても落ちない（読めなければ既定）", () => {
    expect(loadPageBreaks(true, throwing)).toBe(true);
    expect(loadPageBreaks(false, throwing)).toBe(false);
    expect(() => savePageBreaks(true, false, throwing)).not.toThrow();
  });
});
