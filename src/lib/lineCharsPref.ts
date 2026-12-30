import { MAX_LINE_CHARS, MIN_LINE_CHARS } from "./lineChars";

/**
 * 行幅 可変で作者が決めた「1 行の字数」の記憶。書字方向ごとに別（横書きは広め・
 * 縦書きは短め、と好みが違う）。null は「窓いっぱい」で、既定。
 *
 * localStorage は private window・サイトデータの消去・ブロックで例外を投げたり
 * 空で返ったりする。読み書きは必ず try/catch に包み、読めなければ窓いっぱいで
 * 動く——記憶できないことで編集面が使えなくなってはいけない（lineWidthPref.ts と同じ）。
 */

export const LINE_CHARS_KEY_VERTICAL = "editor.lineChars.vertical";
export const LINE_CHARS_KEY_HORIZONTAL = "editor.lineChars.horizontal";

export function lineCharsKey(vertical: boolean): string {
  return vertical ? LINE_CHARS_KEY_VERTICAL : LINE_CHARS_KEY_HORIZONTAL;
}

/** 壊れた値・範囲外の値は「窓いっぱい」に倒す（範囲に押し込んで別の幅にはしない）。 */
export function loadLineChars(
  vertical: boolean,
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): number | null {
  try {
    const raw = storage?.getItem(lineCharsKey(vertical));
    if (raw == null || !/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    return n >= MIN_LINE_CHARS && n <= MAX_LINE_CHARS ? n : null;
  } catch {
    return null;
  }
}

/** null で記憶を消す（窓いっぱいに戻す）。 */
export function saveLineChars(
  vertical: boolean,
  chars: number | null,
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined = safeStorage()
): void {
  try {
    if (chars === null) storage?.removeItem(lineCharsKey(vertical));
    else storage?.setItem(lineCharsKey(vertical), String(chars));
  } catch {
    // 記憶できなくても、この画面では選んだとおりに動く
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
