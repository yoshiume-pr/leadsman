import { manuscriptToParagraphs } from "./docx/manuscript";

/**
 * プレビューに並べる行。**ファイルの中身は変えない**——表示のためだけに組み直す。
 *
 * 「空行 詰める」（2026-12-20、著者決定）は応募用の Word 書き出し（lib/docx/manuscript.ts）と
 * 同じ決まりで並べる：空行はすべて詰め、`---` は空行 1 つ、`#`・`##` の前に空行 1 つで
 * 頭を全角二字あけ（本文と同じ大きさ）、挿絵の行は出さない。判型「応募原稿（40字×30行）」と
 * 合わせると、ページの切れ目が「いま開いている話」を書き出した Word に近くなる。
 *
 * 決まりを二つ持つと片方だけ直して食い違うので、Word 書き出しの関数をそのまま使う。
 * 「そのまま」は今までどおり、ファイルの 1 行がプレビューの 1 行。
 */
export function previewLines(text: string, collapse: boolean): string[] {
  return previewLinesWithSources(text, collapse).lines;
}

/**
 * プレビューの行と、それぞれの元になった原稿の行番号（0 始まり）。編集面とプレビューを
 * 行き来しても同じ行を出すのに使う（lib/viewAnchor.ts）。
 */
export function previewLinesWithSources(
  text: string,
  collapse: boolean
): { lines: string[]; sources: number[] } {
  if (collapse) {
    const { paras, sources } = manuscriptToParagraphs(text);
    return { lines: paras, sources };
  }
  const lines = text.split(/\r?\n/);
  return { lines, sources: lines.map((_, i) => i) };
}
