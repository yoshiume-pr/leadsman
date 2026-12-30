import { L, count } from "./i18n";

/**
 * 本文の字数。改行は数えない（作者が知りたいのは本文の量）。
 *
 * ルビ記法は**数に入れる**。除いて数えると投稿先の字数と合わなくなる。
 */
export function countChars(text: string): number {
  // [...text] で数えるのは、絵文字や合字を1文字として数えるため
  // （text.length はサロゲートペアを2と数える）
  return [...text.replace(/\r?\n/g, "")].length;
}

/**
 * 選択範囲の字数。選んでいない（キャレットだけ・start === end）ときは null
 * ——「選択 0字」と出すと、選んでいるように見える。
 * start / end は textarea の selectionStart / selectionEnd（UTF-16 の位置）。
 * 範囲が逆向きでも、本文の外にはみ出していても数えられるよう、内側で整える。
 * 数え方は全体と同じ（改行は数えない、サロゲートペアは1字）。
 */
export function countSelection(text: string, start: number, end: number): number | null {
  const lo = Math.max(0, Math.min(start, end));
  const hi = Math.min(text.length, Math.max(start, end));
  if (hi <= lo) return null;
  const n = countChars(text.slice(lo, hi));
  // 改行だけを選んだ場合も、数える字は無い。0字を出さない
  return n === 0 ? null : n;
}

/** 状態欄の字数。選択があれば「13,047字（選択 120字）」。 */
export function charCountLabel(total: number, selected: number | null): string {
  const base = L(`${total.toLocaleString("ja-JP")}字`, `${count(total, "character")}`);
  return selected === null ? base : L(`${base}（選択 ${selected.toLocaleString("ja-JP")}字）`, `${base} (${selected.toLocaleString("en-US")} selected)`);
}
