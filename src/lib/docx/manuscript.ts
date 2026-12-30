import { parseIllustrationLine } from "../illustration";

/**
 * 原稿（.txt / .md）を応募用の段落の並びにする。
 *
 * 決まり（2026-12-19 確定）：
 * - 空行は詰める（段落の間に空行を入れない。字下げは原稿の全角空白のまま）
 * - `---` の行（場面転換）は空の段落 1 つ
 * - 見出し `# 題` は前に空行 1 つ（最初の見出しを除く）・頭に全角二字あけ
 * - 節の番号 `## 一` は前に空行 1 つ（見出しの直後とすでに空行がある所は足さない）・
 *   後ろは詰める・頭に全角二字あけ
 *
 * 挿絵の行（なろうのタグ・青空文庫の注記）は応募原稿に要らないので落とし、数を知らせる。
 */

/** 空の段落は ""。 */
export type Paragraphs = string[];

export interface ManuscriptStats {
  /** 落とした挿絵の行の数。 */
  droppedIllustrations: number;
}

const INDENT = "　　";
// 半角の - だけ。全角のダッシュ（――）や長音（ーー）だけの行は本文の表現なので場面転換にしない
const SCENE_BREAK = /^\s*-{3,}\s*$/;
const HEADING = /^#\s+(.*)$/;
const SECTION = /^#{2,}\s+(.*)$/;

/** BOM を外し、改行を LF に揃える。 */
export function normalizeText(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

/**
 * `sources[i]` は段落 i の元になった原稿の行番号（0 始まり）。足した空の段落は、それを
 * 足させた行（`---`・見出し）の番号。プレビューと編集面で同じ行を出すのに使う。
 */
export function manuscriptToParagraphs(text: string): {
  paras: Paragraphs;
  sources: number[];
  stats: ManuscriptStats;
} {
  const paras: Paragraphs = [];
  const sources: number[] = [];
  let firstHeading = true;
  let afterHeading = false;
  let droppedIllustrations = 0;
  let src = -1;
  const push = (para: string) => {
    paras.push(para);
    sources.push(src);
  };
  for (const raw of normalizeText(text).split("\n")) {
    src++;
    const line = raw.trimEnd();
    if (line.trim() === "") continue;
    if (SCENE_BREAK.test(line)) {
      // 先頭や空行の直後の --- は空行を重ねない
      if (paras.length > 0 && paras[paras.length - 1] !== "") push("");
      afterHeading = false;
      continue;
    }
    if (parseIllustrationLine(line.trim()) !== null) {
      droppedIllustrations++;
      continue;
    }
    const section = SECTION.exec(line);
    if (section) {
      if (paras.length > 0 && !afterHeading && paras[paras.length - 1] !== "") push("");
      push(INDENT + section[1].trim());
      afterHeading = false;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      if (!firstHeading && paras.length > 0 && paras[paras.length - 1] !== "") push("");
      firstHeading = false;
      push(INDENT + heading[1].trim());
      afterHeading = true;
      continue;
    }
    push(line);
    afterHeading = false;
  }
  // 末尾の空の段落（最後の --- など）は要らない
  while (paras.length > 0 && paras[paras.length - 1] === "") {
    paras.pop();
    sources.pop();
  }
  return { paras, sources, stats: { droppedIllustrations } };
}

/**
 * 何本かの原稿を話の順に 1 本につなぐ。つなぎ目は場面転換（`---`）にする——
 * ただし次の原稿が見出し（`#`）で始まるなら、見出しの前の空行で足りるので何も挟まない。
 */
export function joinManuscripts(texts: string[]): string {
  let out = "";
  for (const t of texts) {
    const body = normalizeText(t).replace(/^\n+|\n+$/g, "");
    if (body.trim() === "") continue;
    if (out !== "") {
      const firstLine = body.split("\n").find((l) => l.trim() !== "") ?? "";
      out += firstLine.trim().startsWith("#") ? "\n" : "\n---\n";
    }
    out += body;
  }
  return out;
}

/**
 * 原稿の先頭行が作品の題そのもの（`題` か `# 題`）なら外す。表紙に題を出すときに、
 * 本文の頭で題が二度出ないようにする。題でなければ何もしない。
 */
export function dropLeadingTitle(text: string, title: string): string {
  const t = title.trim();
  if (t === "") return text;
  const lines = normalizeText(text).split("\n");
  const i = lines.findIndex((l) => l.trim() !== "");
  if (i === -1) return text;
  const first = lines[i].trim().replace(/^#\s+/, "");
  if (first !== t) return text;
  return lines.slice(i + 1).join("\n");
}

/** 半角の英数字・記号（!〜~）。縦組では横に寝る。 */
const HALF_WIDTH = /[\x21-\x7e]/g;

export function countHalfWidth(s: string): number {
  return s.match(HALF_WIDTH)?.length ?? 0;
}

/** 半角の英数字・記号を全角にする（A→Ａ、1→１、!→！）。空白はそのまま。 */
export function toFullWidth(s: string): string {
  return s.replace(HALF_WIDTH, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
}
