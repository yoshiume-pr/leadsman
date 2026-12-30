/**
 * プレビューだけで見出しにする行（作者の別作品は .md で、1 ファイルに `# 見出し` が 1 行ある）。
 *
 * **行全体が `# 本文` / `## 本文` のときだけ。** 行頭の ASCII の # と半角空白が要る。
 * 行の途中の # や、空白のない `#タグ` は本文のまま——小説の地の文に # が出ても巻き込まない。
 * 編集面は触らない（生のまま）。ここは見た目を決める純粋関数だけ。
 */
export interface HeadingLine {
  level: 1 | 2;
  /** # と空白を除いた見出しの文字。ルビ記法はこの後でプレビューが解く。 */
  text: string;
}

const HEADING = /^(#{1,2}) (.*)$/;

export function parseHeadingLine(line: string): HeadingLine | null {
  const m = HEADING.exec(line);
  if (!m) return null;
  const text = m[2].trim();
  // 「# 」だけの行を空の見出しにしない。
  if (text === "") return null;
  return { level: m[1].length === 1 ? 1 : 2, text };
}

/** 見出し行の文字の大きさ（本文に対する倍率）。 */
export const HEADING_FONT_SCALE = 1.15;
