import { LINE_HEIGHT } from "./manuscriptStyle";
import { L } from "./i18n";

/**
 * 見やすさの設定（文字の大きさ・行間・コントラスト・動き）。作者ごとの好みで、原稿には関係しない。
 *
 * **画面の文字は「倍率」一つで決める。** 画面の部品の文字は rem で書いてあり、根（html）の
 * 文字サイズ＝16px × 倍率 にすると、帯・左の欄・状態の行がそろって大きくなる。上の帯の
 * 「小・中・大・特大」は倍率の決まった四つの値で、設定画面では 5% 刻みで選べる
 * （2026-11-03 作者：障害のある人にも使いやすく、全体の文字を簡単に変えたい）。
 *
 * **本文は既定で倍率に付いていく**（17px × 倍率）。設定画面で個別に px を決めることもできる。
 * 上の帯の四つを押すと個別の指定は外れ、また倍率に付いていく——「全体を特大に」と押して
 * 本文だけ小さいまま、という食い違いを出さないため。
 *
 * 記憶は lineWidthPref.ts などと同じく try/catch に包む。読めなければ既定で動く。
 */

export const DISPLAY_PREFS_KEY = "editor.display";

/** 本文の文字の大きさの基準（倍率 1 のとき、px）。 */
export const BASE_BODY_PX = 17;
/** 根の文字サイズの基準（倍率 1 のとき、px）。ブラウザの既定と同じ。 */
export const BASE_ROOT_PX = 16;

export const UI_SCALE_MIN = 0.75;
export const UI_SCALE_MAX = 2;
export const UI_SCALE_STEP = 0.05;
export const BODY_PX_MIN = 12;
export const BODY_PX_MAX = 48;
export const LINE_HEIGHT_MIN = 1.4;
export const LINE_HEIGHT_MAX = 2.6;
export const LINE_HEIGHT_STEP = 0.1;

export interface TextSizePreset {
  id: "small" | "medium" | "large" | "xlarge";
  label: string;
  scale: number;
}

/** 上の帯の四つ。中が今までの見た目。 */
export const TEXT_SIZE_PRESETS: readonly TextSizePreset[] = [
  { id: "small", get label() { return L("小", "S"); }, scale: 0.85 },
  { id: "medium", get label() { return L("中", "M"); }, scale: 1 },
  { id: "large", get label() { return L("大", "L"); }, scale: 1.25 },
  { id: "xlarge", get label() { return L("特大", "XL"); }, scale: 1.5 },
];

export interface DisplayPrefs {
  /** 画面全体の倍率（1 = 中）。 */
  uiScale: number;
  /** 本文の文字の大きさ（px）。null は倍率に付いていく。 */
  bodyPx: number | null;
  /** 編集面の行間（文字の大きさに対する倍数）。 */
  lineHeight: number;
  /** 灰色の字を黒に、枠を濃くする。 */
  highContrast: boolean;
  /** 切り替えの動き（つまみが滑るなど）を止める。OS の「アニメーションを減らす」は設定しなくても効く。 */
  reduceMotion: boolean;
}

export const DEFAULT_DISPLAY_PREFS: DisplayPrefs = {
  uiScale: 1,
  bodyPx: null,
  lineHeight: LINE_HEIGHT,
  highContrast: false,
  reduceMotion: false,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const snap = (n: number, step: number) => Math.round(n / step) * step;
/** 0.1 + 0.2 のような端数を落とす（記憶と表示が 1.2000000000000002 にならないように）。 */
const tidy = (n: number) => Math.round(n * 1000) / 1000;

export function clampUiScale(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_DISPLAY_PREFS.uiScale;
  return tidy(clamp(snap(n, UI_SCALE_STEP), UI_SCALE_MIN, UI_SCALE_MAX));
}

export function clampBodyPx(n: number): number {
  if (!Number.isFinite(n)) return BASE_BODY_PX;
  return clamp(Math.round(n), BODY_PX_MIN, BODY_PX_MAX);
}

export function clampLineHeight(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_DISPLAY_PREFS.lineHeight;
  return tidy(clamp(snap(n, LINE_HEIGHT_STEP), LINE_HEIGHT_MIN, LINE_HEIGHT_MAX));
}

/** 本文の文字の大きさ（px）。個別の指定が無ければ倍率に付いていく。 */
export function bodyPxOf(prefs: DisplayPrefs): number {
  return prefs.bodyPx ?? clampBodyPx(BASE_BODY_PX * prefs.uiScale);
}

/** いまの倍率に当たる四つのどれか。5% 刻みで間の値にしていれば null。 */
export function presetOf(uiScale: number): TextSizePreset | null {
  return TEXT_SIZE_PRESETS.find((p) => Math.abs(p.scale - uiScale) < 0.001) ?? null;
}

/** 上の帯の四つを押したとき。倍率を替え、本文の個別の指定を外す（冒頭の注記）。 */
export function withPreset(prefs: DisplayPrefs, preset: TextSizePreset): DisplayPrefs {
  return { ...prefs, uiScale: preset.scale, bodyPx: null };
}

/**
 * Ctrl＋＋／Ctrl＋－ の一段。四つの値と、その外側の段（75%・175%・200%）を順にたどる
 * （中→大 のあいだを 5% ずつ 5 回押させない）。間の値からは近い方の段へ。
 */
export function stepUiScale(uiScale: number, direction: 1 | -1): number {
  const stops = [UI_SCALE_MIN, ...TEXT_SIZE_PRESETS.map((p) => p.scale), 1.75, UI_SCALE_MAX];
  const next =
    direction > 0
      ? stops.find((s) => s > uiScale + 0.001)
      : [...stops].reverse().find((s) => s < uiScale - 0.001);
  return clampUiScale(next ?? uiScale);
}

/** 保存値を読み、壊れた項目だけ既定に倒す（一つ壊れても他の好みは残す）。 */
export function parseDisplayPrefs(raw: string | null): DisplayPrefs {
  if (raw == null) return { ...DEFAULT_DISPLAY_PREFS };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
  if (typeof data !== "object" || data === null) return { ...DEFAULT_DISPLAY_PREFS };
  const d = data as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const uiScale = num(d.uiScale);
  const bodyPx = num(d.bodyPx);
  const lineHeight = num(d.lineHeight);
  return {
    uiScale: uiScale === null ? DEFAULT_DISPLAY_PREFS.uiScale : clampUiScale(uiScale),
    bodyPx: bodyPx === null ? null : clampBodyPx(bodyPx),
    lineHeight: lineHeight === null ? DEFAULT_DISPLAY_PREFS.lineHeight : clampLineHeight(lineHeight),
    highContrast: d.highContrast === true,
    reduceMotion: d.reduceMotion === true,
  };
}

export function loadDisplayPrefs(
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): DisplayPrefs {
  try {
    return parseDisplayPrefs(storage?.getItem(DISPLAY_PREFS_KEY) ?? null);
  } catch {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
}

export function saveDisplayPrefs(
  prefs: DisplayPrefs,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(DISPLAY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 記憶できなくても、この画面では選んだとおりに動く
  }
}

/**
 * 根（html）に効かせる。文字の倍率は根の文字サイズ、コントラストと動きは class
 * （index.css の .hc と .rm）。描画の前に一度呼ぶ（main.tsx）と、開いた瞬間に小さく出て
 * から大きくなる、というちらつきが出ない。
 */
export function applyDisplayPrefs(prefs: DisplayPrefs, root: HTMLElement = document.documentElement): void {
  root.style.fontSize = `${tidy(BASE_ROOT_PX * prefs.uiScale)}px`;
  root.classList.toggle("hc", prefs.highContrast);
  root.classList.toggle("rm", prefs.reduceMotion);
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * 文字の大きさのキー。Ctrl（Mac は Cmd）＋＋ で一段大きく、＋－ で一段小さく、＋0 で「中」へ。
 * 返り値は 1（大きく）・-1（小さく）・0（中へ）・null（関係ないキー）。
 *
 * ＋ は配列で出方が違う：US は Shift＋= で「+」（Shift なしは「=」）、JIS は Shift＋; で「+」
 * （Shift なしは「;」）。どれでも効くように並べる。テンキーの＋－も key は「+」「-」。
 */
export function textSizeKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">): 1 | -1 | 0 | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (e.key === "+" || e.key === "=" || e.key === ";") return 1;
  if (e.key === "-" || e.key === "_") return -1;
  if (e.key === "0") return 0;
  return null;
}
