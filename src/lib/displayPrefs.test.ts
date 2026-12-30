import { describe, expect, it } from "vitest";
import {
  BASE_BODY_PX,
  DEFAULT_DISPLAY_PREFS,
  DISPLAY_PREFS_KEY,
  TEXT_SIZE_PRESETS,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  bodyPxOf,
  clampLineHeight,
  clampUiScale,
  loadDisplayPrefs,
  parseDisplayPrefs,
  presetOf,
  saveDisplayPrefs,
  stepUiScale,
  textSizeKey,
  withPreset,
} from "./displayPrefs";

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

describe("見やすさの設定", () => {
  it("何も保存されていなければ既定（中・本文は倍率に付く・行間 1.9）", () => {
    expect(loadDisplayPrefs(memory())).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(bodyPxOf(DEFAULT_DISPLAY_PREFS)).toBe(BASE_BODY_PX);
    expect(presetOf(DEFAULT_DISPLAY_PREFS.uiScale)?.label).toBe("中");
  });

  it("保存して読み戻せる", () => {
    const s = memory();
    const prefs = { uiScale: 1.25, bodyPx: 22, lineHeight: 2.2, highContrast: true, reduceMotion: true };
    saveDisplayPrefs(prefs, s);
    expect(loadDisplayPrefs(s)).toEqual(prefs);
  });

  it("壊れた項目だけ既定に倒し、ほかの好みは残す", () => {
    const s = memory();
    s.setItem(DISPLAY_PREFS_KEY, JSON.stringify({ uiScale: "big", bodyPx: 20, lineHeight: null, highContrast: true }));
    expect(loadDisplayPrefs(s)).toEqual({ ...DEFAULT_DISPLAY_PREFS, bodyPx: 20, highContrast: true });
    expect(parseDisplayPrefs("{not json")).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(parseDisplayPrefs("42")).toEqual(DEFAULT_DISPLAY_PREFS);
  });

  it("範囲の外は範囲に押し込み、5% 刻み・0.1 刻みにそろえる", () => {
    expect(clampUiScale(9)).toBe(UI_SCALE_MAX);
    expect(clampUiScale(0.1)).toBe(UI_SCALE_MIN);
    expect(clampUiScale(1.12)).toBe(1.1);
    expect(clampLineHeight(2.04)).toBe(2);
    expect(parseDisplayPrefs(JSON.stringify({ bodyPx: 500 })).bodyPx).toBe(48);
  });

  it("本文は個別の指定が無ければ倍率に付いていく", () => {
    expect(bodyPxOf({ ...DEFAULT_DISPLAY_PREFS, uiScale: 1.5 })).toBe(26);
    expect(bodyPxOf({ ...DEFAULT_DISPLAY_PREFS, uiScale: 1.5, bodyPx: 18 })).toBe(18);
  });

  it("上の帯の四つを押すと倍率が替わり、本文の個別の指定は外れる", () => {
    const xl = TEXT_SIZE_PRESETS.find((p) => p.label === "特大")!;
    const next = withPreset({ ...DEFAULT_DISPLAY_PREFS, bodyPx: 14, highContrast: true }, xl);
    expect(next).toEqual({ ...DEFAULT_DISPLAY_PREFS, uiScale: 1.5, bodyPx: null, highContrast: true });
  });

  it("5% 刻みの間の値は四つのどれにも当たらない", () => {
    expect(presetOf(1.1)).toBeNull();
    expect(presetOf(1.25)?.label).toBe("大");
  });

  it("Ctrl＋＋／－ は四つの値で止まりながら一段ずつ動き、端で止まる", () => {
    expect(stepUiScale(1, 1)).toBe(1.25);
    expect(stepUiScale(1.25, 1)).toBe(1.5);
    expect(stepUiScale(1.5, 1)).toBe(1.75);
    expect(stepUiScale(UI_SCALE_MAX, 1)).toBe(UI_SCALE_MAX);
    expect(stepUiScale(1, -1)).toBe(0.85);
    expect(stepUiScale(0.85, -1)).toBe(UI_SCALE_MIN);
    expect(stepUiScale(UI_SCALE_MIN, -1)).toBe(UI_SCALE_MIN);
    expect(stepUiScale(1.1, 1)).toBe(1.25);
    expect(stepUiScale(1.1, -1)).toBe(1);
  });

  it("storage が例外を投げても落ちない", () => {
    expect(loadDisplayPrefs(throwing)).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(() => saveDisplayPrefs(DEFAULT_DISPLAY_PREFS, throwing)).not.toThrow();
  });
});

describe("文字の大きさのキー", () => {
  const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = { ctrlKey: true }) =>
    textSizeKey({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
  it("Ctrl と ＋（US の = / JIS の ; も）で大きく、－で小さく、0 で中へ", () => {
    expect(k("+")).toBe(1);
    expect(k("=")).toBe(1);
    expect(k(";")).toBe(1);
    expect(k("-")).toBe(-1);
    expect(k("0")).toBe(0);
    expect(k("+", { metaKey: true })).toBe(1);
  });
  it("Ctrl なし・Alt つき・ほかのキーは関係ない", () => {
    expect(k("+", {})).toBeNull();
    expect(k("+", { ctrlKey: true, altKey: true })).toBeNull();
    expect(k("s")).toBeNull();
  });
});
