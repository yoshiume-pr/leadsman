/**
 * 編集面の「空行を詰める」（2026-12-21、著者決定）。**原稿の中身を書き換える**——
 * プレビューの「空行 詰める」（lib/previewLines.ts）と違い、ファイルの空行を実際に消す。
 * 押すのは作者で、Ctrl+Z で戻せる（App が textarea の「元に戻す」に載るように入れ替える）。
 *
 * 詰めたあとの行の並びが、応募用の Word（lib/docx/manuscript.ts）の段落の並びと 1 行ずつ
 * そろうようにする。そうすると編集面の「1 ページ 30 行」の継ぎ目が Word のページとそろう：
 * - 空行（全角空白だけの行も）は消す
 * - `---` の行は残す（Word ではここが空の段落 1 つ。行の数は同じ）
 * - 見出し `# 題` の前に空行 1 つ（先頭の見出しは除く）
 * - 節の番号 `## 一` の前に空行 1 つ（見出しの直後は除く）
 * - `---` の直後の見出し・節は、`---` が空きの代わりなので足さない
 *
 * 書き換えるのは空行だけで、ほかの行の中身は 1 字も変えない（字下げも記法もそのまま）。
 * 末尾の改行は元にあれば 1 つだけ残す。
 */

const SCENE_BREAK = /^\s*-{3,}\s*$/;
const HEADING = /^#\s+/;
const SECTION = /^#{2,}\s+/;

export interface CompactResult {
  text: string;
  /** 消した空行の数から、足した空行の数を引いたもの。0 なら何も変わらない。 */
  removed: number;
  /** 元の行番号 → 詰めたあとの行番号。消えた空行は、次に残る行（なければ最後の行）。 */
  lineMap: number[];
}

const isBlank = (line: string) => line.trim() === "";

export function compactBlankLines(text: string): CompactResult {
  const src = text.split("\n");
  const trailingNewline = text.endsWith("\n");
  // 末尾の改行で split すると最後に "" が 1 つできる。それは行ではないので外して数える
  const lines = trailingNewline ? src.slice(0, -1) : src;

  const out: string[] = [];
  const lineMap: number[] = new Array(lines.length).fill(-1);
  let firstHeading = true;
  let afterHeading = false;
  const lastIsGap = () => {
    const last = out[out.length - 1];
    return last === "" || SCENE_BREAK.test(last);
  };

  lines.forEach((line, i) => {
    if (isBlank(line)) return;
    if (SCENE_BREAK.test(line)) {
      afterHeading = false;
    } else if (SECTION.test(line)) {
      if (out.length > 0 && !afterHeading && !lastIsGap()) out.push("");
      afterHeading = false;
    } else if (HEADING.test(line)) {
      if (!firstHeading && out.length > 0 && !lastIsGap()) out.push("");
      firstHeading = false;
      afterHeading = true;
    } else {
      afterHeading = false;
    }
    lineMap[i] = out.length;
    out.push(line);
  });

  // 消えた空行は次に残る行へ（後ろから埋める）。末尾の空行は最後の行へ
  let next = Math.max(0, out.length - 1);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lineMap[i] === -1) lineMap[i] = next;
    else next = lineMap[i];
  }

  const body = out.join("\n");
  const result = trailingNewline && out.length > 0 ? body + "\n" : body;
  return { text: result, removed: lines.length - out.length, lineMap };
}

/** 文字の位置（textarea の selectionStart）を、行番号と行の中の位置にする。 */
export function lineColOf(text: string, offset: number): { line: number; col: number } {
  const before = text.slice(0, Math.max(0, Math.min(offset, text.length)));
  const line = before.split("\n").length - 1;
  return { line, col: before.length - (before.lastIndexOf("\n") + 1) };
}

/** 行番号と行の中の位置を、文字の位置にする。行の長さを越える位置は行末にそろえる。 */
export function offsetOf(text: string, line: number, col = 0): number {
  const lines = text.split("\n");
  const l = Math.max(0, Math.min(line, lines.length - 1));
  let offset = 0;
  for (let i = 0; i < l; i++) offset += lines[i].length + 1;
  return offset + Math.max(0, Math.min(col, lines[l].length));
}
