import { describe, expect, it } from "vitest";
import {
  SIDEBAR_DEFAULT_PX,
  SIDEBAR_MAX_PX,
  SIDEBAR_MIN_PX,
  clampSidebarWidth,
  draggedSidebarWidth,
} from "./sidebarWidth";
import { SIDEBAR_WIDTH_KEY, loadSidebarWidth, saveSidebarWidth } from "./sidebarWidthPref";

describe("clampSidebarWidth", () => {
  it("範囲内はそのまま", () => {
    expect(clampSidebarWidth(200)).toBe(200);
    expect(clampSidebarWidth(SIDEBAR_MIN_PX)).toBe(140);
    expect(clampSidebarWidth(SIDEBAR_MAX_PX)).toBe(600);
  });

  it("範囲の外は端に押し込む", () => {
    expect(clampSidebarWidth(0)).toBe(140);
    expect(clampSidebarWidth(-50)).toBe(140);
    expect(clampSidebarWidth(601)).toBe(600);
    expect(clampSidebarWidth(1e9)).toBe(600);
  });

  it("小数は整数に丸める", () => {
    expect(clampSidebarWidth(200.6)).toBe(201);
  });

  it("数でなければ既定", () => {
    expect(clampSidebarWidth(NaN)).toBe(SIDEBAR_DEFAULT_PX);
    expect(clampSidebarWidth(Infinity)).toBe(SIDEBAR_DEFAULT_PX);
  });
});

describe("draggedSidebarWidth", () => {
  it("つかんだ時点の幅に動いた距離を足す", () => {
    expect(draggedSidebarWidth(200, 400, 550)).toBe(350);
    expect(draggedSidebarWidth(200, 400, 350)).toBe(150);
  });

  it("動かなければ幅は変わらない（つかんだ位置が帯のどこでも跳ねない）", () => {
    expect(draggedSidebarWidth(237, 1000, 1000)).toBe(237);
  });

  it("行き過ぎても範囲に収める", () => {
    expect(draggedSidebarWidth(200, 400, 5000)).toBe(600);
    expect(draggedSidebarWidth(200, 400, -5000)).toBe(140);
  });
});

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

describe("左の欄の幅の記憶", () => {
  it("何も保存されていなければ既定の 200", () => {
    expect(loadSidebarWidth(memory())).toBe(200);
  });

  it("保存した幅を読み戻す", () => {
    const s = memory();
    saveSidebarWidth(350, s);
    expect(s.getItem(SIDEBAR_WIDTH_KEY)).toBe("350");
    expect(loadSidebarWidth(s)).toBe(350);
  });

  it("既定に戻したら記憶を消す", () => {
    const s = memory();
    saveSidebarWidth(350, s);
    saveSidebarWidth(200, s);
    expect(s.getItem(SIDEBAR_WIDTH_KEY)).toBeNull();
    expect(loadSidebarWidth(s)).toBe(200);
  });

  it("保存するときも範囲に収める", () => {
    const s = memory();
    saveSidebarWidth(9999, s);
    expect(s.getItem(SIDEBAR_WIDTH_KEY)).toBe("600");
  });

  it("壊れた値は既定、範囲外の数は端に寄せる", () => {
    for (const bad of ["abc", "", "4.5", "-3", "350px"]) {
      const s = memory();
      s.setItem(SIDEBAR_WIDTH_KEY, bad);
      expect(loadSidebarWidth(s)).toBe(200);
    }
    const s = memory();
    s.setItem(SIDEBAR_WIDTH_KEY, "50");
    expect(loadSidebarWidth(s)).toBe(140);
    s.setItem(SIDEBAR_WIDTH_KEY, "9000");
    expect(loadSidebarWidth(s)).toBe(600);
  });

  it("localStorage が投げても落ちない", () => {
    expect(loadSidebarWidth(throwing)).toBe(200);
    expect(() => saveSidebarWidth(350, throwing)).not.toThrow();
    expect(() => saveSidebarWidth(200, throwing)).not.toThrow();
  });

  it("保存先が無くても落ちない", () => {
    expect(loadSidebarWidth(undefined)).toBe(200);
    expect(() => saveSidebarWidth(300, undefined)).not.toThrow();
  });
});
