import { looksUndecodable } from "../encodingGuard";
import type { EpisodeList } from "../episodeList";
import { episodePath } from "../episodeList";
import type { Vault } from "../vault";
import { buildDocx, type DocxMeta, type DocxStats } from "./build";
import { validateLayout, type DocxLayout } from "./layout";
import { dropLeadingTitle, joinManuscripts, manuscriptToParagraphs } from "./manuscript";
import { L, count } from "../i18n";

/**
 * 書き出しの段取り：原稿を集める → つなぐ → 段落にする → .docx にする。
 * 保存（どこに書くか）は save.ts。ここはファイルに触れない純粋な部分と、読むだけの部分。
 */

/** 何を 1 本の書き出しにするか。 */
export type ExportScope = "current" | "folder";

export interface ExportResult {
  bytes: Uint8Array;
  stats: DocxStats;
  /** 書き出せたが知らせておくこと（半角英数字・挿絵の行など）。 */
  notes: string[];
}

export function exportManuscript(
  texts: string[],
  meta: DocxMeta,
  layout: DocxLayout,
  now: Date = new Date()
): ExportResult {
  const invalid = validateLayout(layout);
  if (invalid !== null) throw new Error(invalid);
  let text = joinManuscripts(texts);
  // 表紙に題を出すなら、原稿の頭の題は二度出さない
  if (meta.coverPage) text = dropLeadingTitle(text, meta.title);
  const { paras, stats: ms } = manuscriptToParagraphs(text);
  if (paras.length === 0) throw new Error(L("書き出す本文がありません", "There is no text to export"));
  const { bytes, stats } = buildDocx(paras, meta, layout, now);
  const notes: string[] = [];
  if (stats.halfWidth > 0) {
    notes.push(
      meta.fullWidth
        ? L(`半角の英数字・記号 ${stats.halfWidth} 字を全角に直しました`, `Converted ${count(stats.halfWidth, "half-width letter, digit or symbol", "half-width letters, digits and symbols")} to full-width`)
        : L(`半角の英数字・記号が ${stats.halfWidth} 字あります（縦組では横に寝ます）`, `There are ${count(stats.halfWidth, "half-width letter, digit or symbol", "half-width letters, digits and symbols")} (they lie on their side in vertical text)`)
    );
  }
  if (ms.droppedIllustrations > 0) notes.push(L(`挿絵の行 ${ms.droppedIllustrations} 行は入れていません`, `${count(ms.droppedIllustrations, "illustration line")} left out`));
  if (meta.penName.trim() === "") notes.push(L("筆名が空です（文書のプロパティの作成者も空になります）", "The pen name is empty (the author in the document properties will be empty too)"));
  return { bytes, stats, notes };
}

/**
 * このフォルダの話数つきの原稿を、話数の順に読む。いま開いている話は**画面の本文**を使う
 * （保存前の打ち込みも入れる）。話数なしのファイル（解説・覚書など）は入れない。
 */
export async function readFolderTexts(
  vault: Vault,
  dir: string,
  list: EpisodeList,
  open: { fileName: string; text: string } | null
): Promise<{ texts: string[]; files: string[] }> {
  const files = list.numbered.map((e) => e.fileName);
  const texts: string[] = [];
  for (const f of files) {
    const text = open && open.fileName === f ? open.text : await vault.read(episodePath(dir, f));
    // 文字化けしたまま応募用の原稿に入れない
    if (looksUndecodable(text)) throw new Error(L(`${f} は文字コードが UTF-8 ではないので、書き出せません。開いて UTF-8 の写しを作り、元のファイルは別のフォルダへ移してください`, `${f} is not UTF-8 text, so it cannot be exported. Open it, make a UTF-8 copy, and move the original to another folder.`));
    texts.push(text);
  }
  return { texts, files };
}

/** ファイル名に使えない字を全角に替える。空なら「原稿」。 */
export function docxFileName(title: string): string {
  const safe = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0))
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f]/g, "")
    .replace(/[. ]+$/, "");
  return L(`${safe || "原稿"}.docx`, `${safe || "manuscript"}.docx`);
}

/**
 * 題の初めの案。原稿の先頭行が短く、字下げも括弧も無ければ、それを題とみる
 * （応募用にまとめた原稿は先頭行が題のことが多い）。見出し（# 題）なら # を外す。
 * それ以外は fallback（ファイル名やフォルダ名）。作者が画面で直せる。
 */
export function guessTitle(text: string, fallback: string): string {
  const first = text.replace(/^\uFEFF/, "").split(/\r?\n/).find((l) => l.trim() !== "");
  if (first !== undefined) {
    const t = first.trim().replace(/^#\s+/, "");
    if (!/^[\s　「『（(]/.test(first) && !first.startsWith("##") && t.length > 0 && [...t].length <= 30) return t;
  }
  return fallback;
}
