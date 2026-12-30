import { capStyleForChars, type LineCapStyle } from "./pageFormat";

/**
 * 行幅 可変で、作者が紙の端をつかんで決める「1 行の字数」。
 *
 * px ではなく**字数**で持つ。書体や文字の大きさを変えても「38 字」のまま
 * 並ぶし、別の画面（解像度・倍率）に移っても同じ見え方になる。
 */

/** 動かせる範囲。10 字より短いと行が読めず、200 字は横長の窓でも持て余す。 */
export const MIN_LINE_CHARS = 10;
export const MAX_LINE_CHARS = 200;

/** 画面上の長さ（px）を字数にする。半端は四捨五入（つかんだ位置に一番近い字数へ吸い付く）。 */
export function pxToChars(px: number, fontPx: number): number {
  if (!(fontPx > 0) || !Number.isFinite(px)) return MIN_LINE_CHARS;
  return Math.round(px / fontPx);
}

/** 字数を動かせる範囲に収める。整数でないものは四捨五入、数でなければ下限。 */
export function clampChars(n: number): number {
  if (!Number.isFinite(n)) return MIN_LINE_CHARS;
  return Math.min(MAX_LINE_CHARS, Math.max(MIN_LINE_CHARS, Math.round(n)));
}

/**
 * 字数の指定を寸法にする。null（窓いっぱい）なら何も足さない。
 * 式は判型の上限（editorLineCapStyle）と共通（pageFormat.ts の capStyleForChars）。
 */
export function lineCharsCapStyle(
  chars: number | null,
  vertical: boolean,
  scrollbarPx = 0
): LineCapStyle {
  if (chars === null) return {};
  return capStyleForChars(clampChars(chars), vertical, scrollbarPx);
}
