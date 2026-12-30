import { MAX_CHARS_PER_LINE } from "./manuscriptStyle";
import { L } from "./i18n";
/**
 * （別の道具から写した。2026-09-19。
 *  写しであって共有ではない。こちらで自由に変えてよい。）
 */

/**
 * 縦書きプレビューの判型。商業出版でよく使われる組み方を目安として持つ。
 *
 * **出版社によって実際の値は違う。** ここに置いてあるのは「だいたいこのくらい」
 * という目安で、特定の版元の仕様ではない。作者が自分の原稿の見え方を掴むための
 * ものなので、厳密さより「文庫で読むとこうなる」が分かることを優先している。
 *
 * **応募原稿（40字×30行）だけは目安ではない。** 小説すばる新人賞などの応募規定の
 * 1 ページ（A4 横・縦組・40字×30行）。縦書きの編集面で継ぎ目が 30 行ごとに入り、
 * 応募用の Word（lib/docx）に書き出したときのページの切れ目とそろう。
 *
 * **編集欄では文字の大きさを変えない。** 一度は編集欄にも判型を入れたが、1行40字を
 * 読める文字サイズで出すと枠の高さが700px前後になり、ノートPCの表示領域から
 * はみ出して使えなかった（2026-08-16、作者の指摘で撤去）。プレビューは画面に
 * 合わせて自動縮小するので成立する——読むだけなら小さくても用が足りる。
 *
 * 編集欄で判型が効くのは**1行の長さの上限だけ**（`editorLineCapStyle`）。
 * 窓いっぱいに字が伸びると編集中に読みにくい、という作者の指摘から。字は縮めない
 * ——上限より窓が狭ければ何も変わらず、広いときだけ余白になる。
 */

export interface PageFormat {
  id: string;
  label: string;
  /** 1行あたりの文字数（縦方向）。0 は判型を指定しない。 */
  charsPerLine: number;
  /** 1ページあたりの行数（横方向）。 */
  linesPerPage: number;
  /**
   * 投稿サイトの本文欄の寸法。**これがある判型だけは、字の大きさと行間もサイトに合わせる**
   * ——幅（px）と 1 行の字数の両方を同じにするには、字の大きさが同じでなければならない。
   */
  site?: { widthPx: number; fontPx: number; lineHeight: number };
}

export const FREE_FORMAT_ID = "free";
export const NAROU_FORMAT_ID = "narou";

export const PAGE_FORMATS: PageFormat[] = [
  { id: "free", get label() { return L("指定なし", "No page format"); }, charsPerLine: 0, linesPerPage: 0 },
  { id: "bunko", get label() { return L("文庫判", "Bunko paperback"); }, charsPerLine: 40, linesPerPage: 16 },
  { id: "shinsho", get label() { return L("新書判", "Shinsho paperback"); }, charsPerLine: 41, linesPerPage: 17 },
  { id: "tankobon", get label() { return L("単行本（四六判）", "Hardcover (Shirokuban)"); }, charsPerLine: 43, linesPerPage: 18 },
  { id: "submission", get label() { return L("応募原稿（40字×30行）", "Submission (40 × 30)"); }, charsPerLine: 40, linesPerPage: 30 },
];

/**
 * 横書きだけの選択肢：投稿サイトの PC 版で読んだときの幅と字数（2026-12-29、著者の頼み）。
 *
 * 値は実物のページを Chrome（倍率 100%・窓 1920px・サイトの表示設定は既定）で測った。
 * - 小説家になろう：本文欄 600px・16px → 37 字で折り返す（0.5 字ぶん余る）。行間 28.8px
 * - カクヨム：本文欄 665px・17.5px → 38 字で折り返す。行間 31.5px
 * サイトの作りが変われば、測り直してここだけ直す。
 */
export const SITE_FORMATS: PageFormat[] = [
  { id: NAROU_FORMAT_ID, get label() { return L("小説家になろう（37字）", "Shosetsuka ni Naro (37)"); }, charsPerLine: 37, linesPerPage: 0, site: { widthPx: 600, fontPx: 16, lineHeight: 1.8 } },
  { id: "kakuyomu", get label() { return L("カクヨム（38字）", "Kakuyomu (38)"); }, charsPerLine: 38, linesPerPage: 0, site: { widthPx: 665, fontPx: 17.5, lineHeight: 1.8 } },
];

/** その書字方向で選べる判型。投稿サイトの幅は横書きのときだけ。 */
export function formatsFor(vertical: boolean): PageFormat[] {
  return vertical ? PAGE_FORMATS : [...PAGE_FORMATS, ...SITE_FORMATS];
}

/** id から判型。その書字方向に無いもの（縦書きの「なろう」など）は「指定なし」。 */
export function formatOf(id: string, vertical: boolean): PageFormat {
  return formatsFor(vertical).find((f) => f.id === id) ?? PAGE_FORMATS[0];
}

/** 1 行の長さ（em）。投稿サイトは本文欄の px をそのまま字の大きさで割る（端数も残す）。 */
export function lineEm(format: PageFormat): number {
  return format.site ? format.site.widthPx / format.site.fontPx : format.charsPerLine;
}

/**
 * 判型が `availableLineExtentPx` に収まる文字サイズ（px）を返す。
 *
 * 渡すのは**1行が伸びる向きの長さ**。縦書きでは1行が上から下へ伸びるので
 * コンテナの**高さ**、横書きでは左から右なので**幅**。
 * 「1行の字数 × 文字サイズ」がその長さに収まる必要がある。行の両端の余白に
 * 1文字ぶんずつ見ておく。
 *
 * 下限を 9px にしてあるのは、それ以下だと judging 以前に字が読めないため。
 * 上限が既定の文字サイズなのは、判型を選んだからといって**拡大はしない**から
 * ——収めるための機能であって、大きく見せるための機能ではない。
 */
export function fitFontSizePx(
  format: PageFormat,
  availableLineExtentPx: number,
  baseFontSizePx: number
): number | null {
  if (format.charsPerLine === 0 || availableLineExtentPx <= 0) return null;
  const fitted = availableLineExtentPx / (lineEm(format) + 2);
  return Math.max(9, Math.min(baseFontSizePx, fitted));
}

/**
 * 本文の段を「1行 N 字」に固定する寸法。**判型が実際に効くのはここ。**
 *
 * 字を縮めるだけでは折り返しは変わらない（入る字数はコンテナの長さ任せに
 * なる）。段そのものを N 文字ぶんの長さに切ってはじめて、1行が N 字で
 * 折り返す。長さは em で返す——em は段自身の文字サイズで解けるので、
 * `fitFontSizePx` がいくつを返しても「ちょうど N 文字」になる。
 *
 * **+1px は端数よけ。** 実測で段が 509.516px、40 文字ぶんが 509.524px と、
 * 0.008px だけ足りないことがあった。測った環境では折り返さなかったが、端数の
 * 転び方しだいで 1 文字早く折り返す——判型そのものが狂って見える。1px では
 * 文字は入らない（字の下限が 9px）ので、余裕を足すだけで害がない。
 *
 * 行が伸びる向きは縦書きでは高さ、横書きでは幅。指定なし（0 字）は今まで
 * どおり 100%。横書きで段を固定したときだけ中央に置く——40 字の段が画面の
 * 左端に貼り付いていると読みにくい。
 *
 * **これは目安であって組版ではない**（このファイルの冒頭と同じ立場）。N 字に
 * なるのは全角が 1em で並ぶときで、半角の英数字が混ざる行にはもっと入る。
 * ルビ（`<rt>`）が親文字より長ければその行だけ早く折り返す。
 */
export function lineExtentStyle(
  format: PageFormat,
  vertical: boolean
): { width?: string; height?: string; margin?: string } {
  const fixed = format.charsPerLine > 0;
  const extent = fixed ? `calc(${lineEm(format)}em + 1px)` : "100%";
  if (vertical) return { height: extent };
  return fixed ? { width: extent, margin: "0 auto" } : { width: extent };
}

/** 編集欄（textarea）の内側の余白。Editor の padding と、上限の計算の両方がこれを見る。 */
export const EDITOR_PADDING = "1.5rem";
/** 編集欄の枠線の太さ（px）。box-sizing: border-box の寸法には枠線も入る。 */
export const EDITOR_BORDER_PX = 1;

/**
 * 編集欄の 1 行の長さの上限。**字は縮めない**（fitFontSizePx と違い、これは上限であって
 * 強制ではない）。窓が上限より広いときだけ効き、狭いときは見た目が変わらない。
 *
 * 上限の字数は判型の 1 行の字数。指定なし（0 字）は 40 字を目安にする
 * （manuscriptStyle の MAX_CHARS_PER_LINE、設計書 6節）。
 *
 * 行が伸びる向きは縦書きでは高さ、横書きでは幅。縦書きはここでは maxHeight だけを返し、
 * 上下の真ん中に置くのは Editor の机の側（固定のときだけ。可変は上端に寄せる）。横書きは中央に置く——40 字の枠が画面の左端に
 * 貼り付いていると読みにくい。横書きの margin: auto は block にしないと効かない
 * （textarea は既定が inline-block）。
 *
 * **寸法の中身。** Editor は box-sizing: border-box で、padding と枠線が寸法に入る。
 * そこで「N em（字） + 両側の padding + 両側の枠線」と書く。em は textarea 自身の
 * 文字サイズで解けるので、Editor が 17px を指定していれば N × 17px になる。
 * +1px は lineExtentStyle と同じ端数よけ。
 *
 * **スクロールバーの太さ（scrollbarPx）を足す。** 1 行が伸びる向きの端に出る
 * スクロールバー（横書きは右、縦書きは下）は、中身の長さを削る。実測で、Windows の
 * 15px のバーが付くと 40 字の枠に 39.18 字ぶんしか残らず、1 字早く折り返した。
 * バーの太さは環境で違う（Mac の重なり型は 0）ので、測った値を渡してもらう。
 * バーが出ていないときは 1 字未満の余りが出るだけで、41 字目は入らない。
 *
 * fixed が false（可変）なら何も足さない＝窓いっぱい。
 */
export function editorLineCapStyle(
  format: PageFormat,
  vertical: boolean,
  fixed: boolean,
  scrollbarPx = 0
): LineCapStyle {
  if (!fixed) return {};
  const chars = format.charsPerLine > 0 ? lineEm(format) : MAX_CHARS_PER_LINE;
  return capStyleForChars(chars, vertical, scrollbarPx);
}

export interface LineCapStyle {
  maxWidth?: string;
  maxHeight?: string;
  margin?: string;
  display?: string;
}

/**
 * 「1 行 N 字」の上限の寸法そのもの。判型で決まる固定の上限（editorLineCapStyle）と、
 * 作者が紙の端をつかんで決めた字数（lib/lineChars.ts）が**同じ式**で寸法を出すための
 * 共通の入口。式を二つ持つと、片方だけ端数よけやバーの足し込みが抜けて 1 字ずれる。
 */
export function capStyleForChars(chars: number, vertical: boolean, scrollbarPx = 0): LineCapStyle {
  const cap = `calc(${chars}em + 2 * ${EDITOR_PADDING} + ${2 * EDITOR_BORDER_PX + 1 + scrollbarPx}px)`;
  if (vertical) return { maxHeight: cap };
  return { maxWidth: cap, margin: "0 auto", display: "block" };
}
