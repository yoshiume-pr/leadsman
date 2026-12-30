import { L } from "../i18n";

/**
 * 応募用 .docx の版面（用紙・向き・組み方向・字数×行数・文字の大きさ）。
 *
 * 既定は小説すばる新人賞の要項：A4 横置き・縦組・1 ページ 40 字×30 行・明朝 11pt・
 * ページ番号は下の真ん中。公式テンプレートの値（余白・docGrid）を数で写してある
 * （テンプレートのファイルそのものは集英社のものなので同梱しない。版面はここで組み立てる）。
 *
 * 長さは Word の単位 twip（1/20 pt、1440 twip = 1 inch）で持つ。
 */

export type PaperId = "A4" | "B5" | "A5";

/** 用紙の縦置きの幅×高さ（twip）。B5 は日本の B5（JIS、182×257mm）。 */
export const PAPERS: { id: PaperId; label: string; w: number; h: number }[] = [
  { id: "A4", label: "A4", w: 11906, h: 16838 },
  { id: "B5", get label() { return L("B5（JIS）", "B5 (JIS)"); }, w: 10318, h: 14570 },
  { id: "A5", label: "A5", w: 8391, h: 11906 },
];

export interface DocxLayout {
  paper: PaperId;
  /** 横置きなら true。 */
  landscape: boolean;
  /** 縦組なら true（w:textDirection tbRl）。 */
  vertical: boolean;
  /** 1 行の字数。 */
  chars: number;
  /** 1 ページの行数。 */
  lines: number;
  /** 本文の文字の大きさ（pt）。0.5 刻み。 */
  fontPt: number;
}

export interface DocxPreset {
  id: string;
  label: string;
  layout: DocxLayout;
}

export const SUBARU_LAYOUT: DocxLayout = {
  paper: "A4",
  landscape: true,
  vertical: true,
  chars: 40,
  lines: 30,
  fontPt: 11,
};

export const DOCX_PRESETS: DocxPreset[] = [
  { id: "subaru", get label() { return L("小説すばる新人賞（A4横・縦組・40字×30行・11pt）", "Shosetsu Subaru New Writer Award (A4, vertical, 40 × 30, 11 pt)"); }, layout: SUBARU_LAYOUT },
];

/** 余白（twip。実際の紙の上下左右）。公式テンプレートの値。どの版面でも同じ余白を使う。 */
export const MARGINS = { top: 1985, right: 1701, bottom: 1701, left: 1701, header: 720, footer: 720 };

/** 本文の書体。和文も欧文も同じ明朝にする（要項の「明朝」）。 */
export const BODY_FONT = "ＭＳ 明朝";

export const CHARS_MIN = 10;
export const CHARS_MAX = 80;
export const LINES_MIN = 5;
export const LINES_MAX = 80;
export const FONT_PT_MIN = 6;
export const FONT_PT_MAX = 20;

export interface PageGeometry {
  /** 紙の幅・高さ（twip。向きを当てたあと）。 */
  pageW: number;
  pageH: number;
  /** 行送り（twip）。docGrid の linePitch。 */
  linePitch: number;
  /** 字送り（pt）。 */
  charPitchPt: number;
  /** docGrid の charSpace（字送りと文字の大きさの差を 1/4096 pt で）。 */
  charSpace: number;
}

/**
 * 字数×行数から docGrid を割り出す。
 *
 * 字が並ぶ向きの長さを字数で割ったのが字送り、行が並ぶ向きの長さを行数で割ったのが行送り。
 * Word は charSpace を「字送り − 標準スタイルの文字の大きさ」を 4096 倍した数で持つ。
 * **どちらも切り捨てる**：切り上げると送りがわずかに大きくなり、Word が 39 字・29 行に数える。
 * （すばるのテンプレート：linePitch 447・charSpace −2970 と一致する。）
 */
export function pageGeometry(l: DocxLayout): PageGeometry {
  const paper = PAPERS.find((p) => p.id === l.paper) ?? PAPERS[0];
  const pageW = l.landscape ? paper.h : paper.w;
  const pageH = l.landscape ? paper.w : paper.h;
  const bodyW = pageW - MARGINS.left - MARGINS.right;
  const bodyH = pageH - MARGINS.top - MARGINS.bottom;
  const charsLen = l.vertical ? bodyH : bodyW;
  const linesLen = l.vertical ? bodyW : bodyH;
  const linePitch = Math.floor(linesLen / l.lines);
  const charPitchPt = charsLen / 20 / l.chars;
  const charSpace = Math.floor((charPitchPt - l.fontPt) * 4096);
  return { pageW, pageH, linePitch, charPitchPt, charSpace };
}

/** 書き出せない版面なら理由を返す。書き出せるなら null。 */
export function validateLayout(l: DocxLayout): string | null {
  if (!PAPERS.some((p) => p.id === l.paper)) return L("用紙が分かりません", "Unknown paper size");
  if (!Number.isInteger(l.chars) || l.chars < CHARS_MIN || l.chars > CHARS_MAX) {
    return L(`1行の字数は ${CHARS_MIN}〜${CHARS_MAX} の整数にしてください`, `Characters per line must be a whole number from ${CHARS_MIN} to ${CHARS_MAX}`);
  }
  if (!Number.isInteger(l.lines) || l.lines < LINES_MIN || l.lines > LINES_MAX) {
    return L(`1ページの行数は ${LINES_MIN}〜${LINES_MAX} の整数にしてください`, `Lines per page must be a whole number from ${LINES_MIN} to ${LINES_MAX}`);
  }
  if (!Number.isFinite(l.fontPt) || l.fontPt < FONT_PT_MIN || l.fontPt > FONT_PT_MAX || Math.round(l.fontPt * 2) !== l.fontPt * 2) {
    return L(`文字の大きさは ${FONT_PT_MIN}〜${FONT_PT_MAX} pt（0.5 刻み）にしてください`, `Font size must be from ${FONT_PT_MIN} to ${FONT_PT_MAX} pt, in steps of 0.5`);
  }
  const g = pageGeometry(l);
  // 字を詰めすぎると Word は字を重ねるか、字数を守らない
  if (g.charPitchPt < l.fontPt * 0.75) {
    return L(`${l.chars}字は、この用紙と文字の大きさ（${l.fontPt}pt）では1行に入りません。字数を減らすか、文字を小さくしてください`, `${l.chars} characters do not fit on one line with this paper and font size (${l.fontPt} pt). Use fewer characters or a smaller font.`);
  }
  // 行送りが字の高さより狭いと行が重なる（ルビの分も見て 1.3 倍を下限にする）
  if (g.linePitch / 20 < l.fontPt * 1.3) {
    return L(`${l.lines}行は、この用紙と文字の大きさ（${l.fontPt}pt）では1ページに入りません。行数を減らすか、文字を小さくしてください`, `${l.lines} lines do not fit on one page with this paper and font size (${l.fontPt} pt). Use fewer lines or a smaller font.`);
  }
  return null;
}

export function sameLayout(a: DocxLayout, b: DocxLayout): boolean {
  return (
    a.paper === b.paper &&
    a.landscape === b.landscape &&
    a.vertical === b.vertical &&
    a.chars === b.chars &&
    a.lines === b.lines &&
    a.fontPt === b.fontPt
  );
}
