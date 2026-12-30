import type { CSSProperties } from "react";
import { L } from "./i18n";

/**
 * 原稿の見え方。ダッシュボードの lib/manuscript.ts から写した
 * （2026-09-19。写しであって共有ではない——ここで自由に変える）。
 *
 * 行間 1.9 と字の縮小 0.944 は、作者の原稿で実際に読んで決めた値。
 * 根拠のある数字なので、触るなら実物を見てから触ること。
 */
export const LINE_HEIGHT = 1.9;
export const MANUSCRIPT_FONT_SCALE = 0.944;

/** 1行の字数の上限。判型を指定しないときの目安（設計書 6節）。 */
export const MAX_CHARS_PER_LINE = 40;

/**
 * 選べる書体。**書体と太さの決め所はここだけ**（編集面もプレビューも manuscriptStyle 経由）。
 *
 * 游明朝（Windows 同梱）は画面ではかすれて薄く見える、という作者の指摘から、同梱の書体を
 * 足した（2026-10-14）。同梱の 2 つは Fontsource 経由で、main.tsx が CSS を読み込む。
 * woff2 は字の範囲（unicode-range）ごとに切ってあり、画面に出る字の分しか取りに行かない。
 * 取り先は自分の配信元だけで、Google Fonts は使わない（オフラインでも動く）。
 *
 * ライセンス：しっぽり明朝（Shippori Mincho）も BIZ UD明朝（BIZ UDMincho）も
 * SIL Open Font License 1.1。同梱・再配布してよい。ライセンス文は public/licenses/ に置いた。
 *
 * 「太め」の太さ：しっぽり明朝は 600、BIZ UD明朝は 700（同梱は 400 と 700 のみ）。
 * 游明朝は Windows に Demibold（600）があるので 600。無い環境では 400 / 700 に寄せられる。
 */
export type FontId = "yu" | "shippori" | "bizud" | LocalFontId;
/** パソコンに入っているフォント（lib/localFonts.ts）。`local:` のあとに font-family の名前。 */
export type LocalFontId = `local:${string}`;
export type FontWeightId = "normal" | "bold";

export interface FontOption {
  id: FontId;
  label: string;
  /** CSS の font-family。同梱の書体にも、字が無いときのために明朝系の控えを続ける。 */
  family: string;
  /** 標準と太めの font-weight。 */
  weights: Record<FontWeightId, number>;
}

// 游明朝を先に。無い環境でも明朝系に落ちるように serif で締める。
// 同梱の書体に無い字（外字・記号）も、ここに落ちる。
const SYSTEM_MINCHO = '"Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "Noto Serif JP", serif';

export const FONT_OPTIONS: readonly FontOption[] = [
  { id: "yu", get label() { return L("游明朝", "Yu Mincho"); }, family: SYSTEM_MINCHO, weights: { normal: 400, bold: 600 } },
  {
    id: "shippori",
    get label() { return L("しっぽり明朝", "Shippori Mincho"); },
    family: `"Shippori Mincho", ${SYSTEM_MINCHO}`,
    weights: { normal: 400, bold: 600 },
  },
  {
    id: "bizud",
    get label() { return L("BIZ UD明朝", "BIZ UDMincho"); },
    family: `"BIZ UDMincho", ${SYSTEM_MINCHO}`,
    weights: { normal: 400, bold: 700 },
  },
];

export const WEIGHT_OPTIONS: readonly { id: FontWeightId; label: string }[] = [
  { id: "normal", get label() { return L("標準", "Regular"); } },
  { id: "bold", get label() { return L("太め", "Bold"); } },
];

export const DEFAULT_FONT: FontId = "shippori";
export const DEFAULT_FONT_WEIGHT: FontWeightId = "normal";

const LOCAL = "local:";
export const localFontId = (family: string): LocalFontId => `${LOCAL}${family}`;
/** パソコンのフォントなら font-family の名前。付属の書体なら null。 */
export const localFamilyOf = (id: string): string | null =>
  id.startsWith(LOCAL) && id.length > LOCAL.length ? id.slice(LOCAL.length) : null;

export function fontOptionOf(id: FontId): FontOption {
  const local = localFamilyOf(id);
  if (local !== null) {
    // 名前は CSS の文字列として渡す。引用符・逆斜線・改行で文字列の外へ出さない
    // eslint-disable-next-line no-control-regex
    const quoted = local.replace(/["\\]/g, "\\$&").replace(/[\u0000-\u001f\u007f]/g, " ");
    return { id, label: local, family: `"${quoted}", ${SYSTEM_MINCHO}`, weights: { normal: 400, bold: 700 } };
  }
  return FONT_OPTIONS.find((f) => f.id === id) ?? FONT_OPTIONS[0];
}

export function manuscriptStyle(
  vertical: boolean,
  font: FontId = DEFAULT_FONT,
  weight: FontWeightId = DEFAULT_FONT_WEIGHT
): CSSProperties {
  const option = fontOptionOf(font);
  return {
    fontFamily: option.family,
    fontWeight: option.weights[weight],
    writingMode: vertical ? "vertical-rl" : "horizontal-tb",
    lineHeight: LINE_HEIGHT,
    fontSize: `${MANUSCRIPT_FONT_SCALE}em`,
  };
}
