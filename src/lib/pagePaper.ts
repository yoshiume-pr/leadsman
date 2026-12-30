import type { CSSProperties } from "react";
import { EDITOR_PADDING, type PageFormat } from "./pageFormat";
import { L } from "./i18n";

/**
 * 編集面を「紙のページ」に見せるための計算。画面（DOM）に触らない部分だけをここに置く
 * （DOM を測る側は linePitch.ts）。
 *
 * **編集面は素の textarea のまま**（Editor.tsx の冒頭）。textarea の中身にはページの
 * 隙間を挿せない——IME・元に戻す・範囲選択が textarea 頼みだから。そこでページの継ぎ目は
 * textarea の**背景**に描く。背景は中身と一緒にスクロールし（background-attachment: local）、
 * 継ぎ目は行と行の間（行間の真ん中）に来るように置く。
 */

/** 判型を指定しないときに使う 1 ページの行数（文庫判）。 */
export const DEFAULT_LINES_PER_PAGE = 16;

/** 1 ページの行数。指定なし（0 行）は文庫判。 */
export function linesPerPageOf(format: PageFormat): number {
  return format.linesPerPage > 0 ? format.linesPerPage : DEFAULT_LINES_PER_PAGE;
}

/** A4 などの紙の縦横比（長辺÷短辺）。 */
export const PORTRAIT_RATIO = Math.SQRT2;

/**
 * 横書きの 1 ページの行数。**紙を縦長（A4 縦置きの比率）にする。**
 *
 * 判型の行数（文庫 16 行）は縦書きの紙の寸法で、横書きにそのまま使うと 40 字の行が
 * 16 行並ぶだけの**ほぼ正方形**になる（2026-10-14、作者の指摘）。横書きでは Word の
 * ように、1 行の長さ（＝紙の幅）の √2 倍を紙の高さとし、そこに入る行数にする。
 * 40 字・17px・行の送り 32.3px なら 30 行。行幅 可変では窓の幅で紙の幅が決まる。
 */
export function horizontalLinesPerPage(lineLengthPx: number, pitchPx: number): number {
  if (!(lineLengthPx > 0) || !(pitchPx > 0)) return DEFAULT_LINES_PER_PAGE;
  return Math.max(1, Math.round((lineLengthPx * PORTRAIT_RATIO) / pitchPx));
}

/** 机と紙の色。まぶしさに敏感な作者向けに、白すぎず暗すぎない落ち着いた色にする。 */
export const DESK_COLOR = "#ecebe7";
export const PAPER_COLOR = "#fff";
export const PAPER_SHADOW = "0 1px 3px rgba(0,0,0,.08)";

const SEAM_LINE = "#d6d3cc";
const SEAM_SHADOW = "rgba(0,0,0,.06)";
/** 継ぎ目の影が両側に伸びる距離。行間（行高 1.9 のうち字の外側は片側 0.45em）に収める。 */
const SEAM_FADE_EM = 0.35;

/**
 * ページの継ぎ目を描く背景。`pitchPx` は**測った**行の送り（linePitch.ts）。
 *
 * **周期を px で与える理由。** 行の送りは `行高 × 文字サイズ` と書けるが、ブラウザは
 * 行の箱を 1/64px の単位に丸める。17px × 1.9 = 32.3px は 32.296875px になり、1 行あたり
 * 0.003px ずつ継ぎ目とずれる——数百行で数 px、千行を超えると行間を越えて字にかかる。
 * 実際に測った送りから周期を作れば、ずれは丸めの影響を受けない。
 *
 * **周期は 1 本の repeating-linear-gradient の中に持たせる**（background-size で
 * タイルを繰り返さない）。タイルの大きさは整数の画素に丸められることがあり、
 * その丸めがそのまま周期のずれになる。
 *
 * 最初の継ぎ目は 1 ページ目の末尾（余白 + `linesPerPage` 行の先）。先頭（余白の直後）に
 * 出る 0 番目の継ぎ目は、紙の縁ではなく紙の中に線が見えてしまうので、紙と同じ色の
 * 覆いで隠す。
 *
 * 向きは、縦書き（vertical-rl）は行が右から左へ進むので `to left`、横書きは `to bottom`。
 */
export function pageSeamStyle(
  vertical: boolean,
  pitchPx: number,
  linesPerPage: number
): Pick<CSSProperties, "backgroundImage" | "backgroundAttachment"> {
  if (!(pitchPx > 0) || !(linesPerPage > 0)) return {};
  const dir = vertical ? "to left" : "to bottom";
  const period = (pitchPx * linesPerPage).toFixed(4);
  const fade = `${SEAM_FADE_EM}em`;
  // 継ぎ目の中心。最初の周期の中（余白の直後）に置く。繰り返しで ページ 2, 3, … になる
  const c = EDITOR_PADDING;
  const seam = [
    `transparent 0`,
    `transparent calc(${c} - ${fade} - 0.5px)`,
    `${SEAM_SHADOW} calc(${c} - 0.5px)`,
    `${SEAM_LINE} calc(${c} - 0.5px)`,
    `${SEAM_LINE} calc(${c} + 0.5px)`,
    `${SEAM_SHADOW} calc(${c} + 0.5px)`,
    `transparent calc(${c} + ${fade} + 0.5px)`,
    `transparent ${period}px`,
  ].join(", ");
  const coverEnd = `calc(${c} + ${fade} + 1px)`;
  return {
    backgroundImage:
      `linear-gradient(${dir}, ${PAPER_COLOR} ${coverEnd}, transparent ${coverEnd}), ` +
      `repeating-linear-gradient(${dir}, ${seam})`,
    // 継ぎ目を中身と一緒にスクロールさせる
    backgroundAttachment: "local",
  };
}

export interface PageInfo {
  /** いま見ているページ（1 始まり）。 */
  page: number;
  /** 全ページ数。 */
  total: number;
}

/**
 * 「3／12ページ」の 3 と 12。textarea のスクロール位置と大きさから出す。
 *
 * - `offsetPx` は**読み始めの側の端からの距離**（正の値）。縦書きは `-scrollLeft`
 *   （Chromium では先頭が 0、末尾へ向かって負）、横書きは `scrollTop`。
 * - `scrollExtentPx` / `clientExtentPx` は行が進む向きのスクロール全長と見えている長さ
 *   （縦書きは scrollWidth / clientWidth、横書きは scrollHeight / clientHeight）。
 * - `paddingPx` は進む向きの片側の余白。
 *
 * 全ページ数は**背景に継ぎ目が描かれる範囲と同じ**スクロール全長から数える。字が少なくて
 * 窓より短いときは窓の長さまでが紙なので、その分も数える（見えている継ぎ目と食い違わない）。
 *
 * 「いま」のページは、窓の**読み始めの側の端**にある行が属するページ。ただし一番
 * 最後までスクロールしたら最終ページ——窓が 2 ページぶん見えていると、端の行は
 * 最後まで進んでも手前のページのままで、進み具合が最後に届かないため。
 */
export function pageIndicator(i: {
  offsetPx: number;
  scrollExtentPx: number;
  clientExtentPx: number;
  pitchPx: number;
  linesPerPage: number;
  paddingPx: number;
}): PageInfo | null {
  const { offsetPx, scrollExtentPx, clientExtentPx, pitchPx, linesPerPage, paddingPx } = i;
  if (!(pitchPx > 0) || !(linesPerPage > 0) || !(scrollExtentPx > 0)) return null;

  // scrollWidth などは整数に丸められる。誤差は 1 行の 0.02 ほどなので、行数は四捨五入で戻す
  const lines = Math.max(1, Math.round((scrollExtentPx - 2 * paddingPx) / pitchPx));
  const total = Math.ceil(lines / linesPerPage);

  const atEnd = offsetPx > 0 && offsetPx >= scrollExtentPx - clientExtentPx - 1;
  if (atEnd) return { page: total, total };

  const lineIndex = Math.max(0, Math.floor((offsetPx - paddingPx) / pitchPx + 1e-9));
  const page = Math.min(total, Math.floor(lineIndex / linesPerPage) + 1);
  return { page, total };
}

/** 状態表示の文言。 */
export function pageIndicatorLabel(info: PageInfo): string {
  return L(`${info.page}／${info.total}ページ`, `Page ${info.page} of ${info.total}`);
}
