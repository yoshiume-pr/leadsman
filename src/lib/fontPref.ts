import {
  DEFAULT_FONT,
  DEFAULT_FONT_WEIGHT,
  FONT_OPTIONS,
  WEIGHT_OPTIONS,
  localFamilyOf,
  type FontId,
  type FontWeightId,
} from "./manuscriptStyle";

/**
 * 書体と太さの記憶。作者ごとの好みで、原稿には関係しない。
 *
 * lineWidthPref.ts と同じ作り。localStorage は private window・サイトデータの消去・
 * ブロックで例外を投げたり空で返ったりする。読み書きは必ず try/catch に包み、読めなければ
 * 既定（しっぽり明朝・標準）で動く——記憶できないことで編集面が使えなくなってはいけない。
 */

export const FONT_KEY = "editor.font";
export const FONT_WEIGHT_KEY = "editor.fontWeight";

/** 保存値が知らない書体（消えた・壊れた）なら既定に倒す。 */
export function loadFont(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): FontId {
  try {
    const v = storage?.getItem(FONT_KEY);
    if (v !== null && v !== undefined && localFamilyOf(v) !== null) return v as FontId;
    return FONT_OPTIONS.find((f) => f.id === v)?.id ?? DEFAULT_FONT;
  } catch {
    return DEFAULT_FONT;
  }
}

export function saveFont(
  font: FontId,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(FONT_KEY, font);
  } catch {
    // 記憶できなくても、この画面では選んだとおりに動く
  }
}

export function loadFontWeight(
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): FontWeightId {
  try {
    const v = storage?.getItem(FONT_WEIGHT_KEY);
    return WEIGHT_OPTIONS.find((w) => w.id === v)?.id ?? DEFAULT_FONT_WEIGHT;
  } catch {
    return DEFAULT_FONT_WEIGHT;
  }
}

export function saveFontWeight(
  weight: FontWeightId,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(FONT_WEIGHT_KEY, weight);
  } catch {
    // 同上
  }
}

/** window.localStorage へのアクセサ自体が投げることがある（ブロック時）。 */
function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
