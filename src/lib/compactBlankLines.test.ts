import { describe, expect, it } from "vitest";
import { compactBlankLines, lineColOf, offsetOf } from "./compactBlankLines";
import { manuscriptToParagraphs } from "./docx/manuscript";
import { previewLinesWithSources } from "./previewLines";
import { anchorFromVisual, paraForLine, visualFromAnchor } from "./viewAnchor";

// テストの文は自作（実在の原稿は使わない）
const SAMPLE = [
  "# 第一話　雨の駅", // 0
  "", // 1
  "　雨が降っていた。", // 2
  "", // 3
  "　傘はなかった。", // 4
  "　", // 5 全角空白だけの行も空行
  "", // 6
  "---", // 7
  "", // 8
  "## 二", // 9
  "", // 10
  "　|駅舎《えきしゃ》は古い。", // 11
  "", // 末尾の改行
].join("\n");

describe("compactBlankLines：編集面の「空行を詰める」", () => {
  it("空行を消し、--- は残し、## の前に空行 1 つ（--- の直後は足さない）", () => {
    const r = compactBlankLines(SAMPLE);
    expect(r.text).toBe(
      ["# 第一話　雨の駅", "　雨が降っていた。", "　傘はなかった。", "---", "## 二", "　|駅舎《えきしゃ》は古い。", ""].join("\n")
    );
    expect(r.removed).toBe(6);
  });

  it("詰めたあとの行の数が Word 書き出しの段落の数と同じ（ページの切れ目がそろう）", () => {
    for (const text of [
      SAMPLE,
      "# 一\n\n本文。\n## 二\n本文。\n\n\n# 次の話\n\n本文。",
      "本文。\n\n---\n\n# 題\n## 一\n本文。\n\n## 二\n\n本文。",
    ]) {
      const r = compactBlankLines(text);
      const lines = r.text.replace(/\n$/, "").split("\n");
      expect(lines.length).toBe(manuscriptToParagraphs(text).paras.length);
    }
  });

  it("見出しの前に空行が無ければ 1 つ足す（先頭の見出しと、見出し直後の節は除く）", () => {
    expect(compactBlankLines("# 一\n## 一\n本文。\n# 二\n本文。").text).toBe("# 一\n## 一\n本文。\n\n# 二\n本文。");
    expect(compactBlankLines("本文。\n## 二").text).toBe("本文。\n\n## 二");
  });

  it("空行以外の行は 1 字も変えない（字下げ・記法・行末の空白もそのまま）", () => {
    const text = "　字下げ　\n\n|漢字《かんじ》\n\n［＃挿絵（a.png）入る］";
    const kept = compactBlankLines(text).text.split("\n").filter((l) => l !== "");
    expect(kept).toEqual(["　字下げ　", "|漢字《かんじ》", "［＃挿絵（a.png）入る］"]);
  });

  it("末尾の改行は元にあれば 1 つだけ残す", () => {
    expect(compactBlankLines("あ\n\n\n").text).toBe("あ\n");
    expect(compactBlankLines("あ\n\nい").text).toBe("あ\nい");
  });

  it("二度押しても変わらない（もう詰める空行が無い）", () => {
    const once = compactBlankLines(SAMPLE).text;
    expect(compactBlankLines(once).text).toBe(once);
  });

  it("行の対応：残った行は新しい番号、消えた空行は次に残る行", () => {
    const r = compactBlankLines(SAMPLE);
    expect(r.lineMap[0]).toBe(0);
    expect(r.lineMap[2]).toBe(1);
    expect(r.lineMap[3]).toBe(2); // 空行 → 次の「傘は」
    expect(r.lineMap[11]).toBe(5);
    expect(r.lineMap[10]).toBe(5); // 空行 → 次の「駅舎」
    expect(r.lineMap.length).toBe(12); // 末尾の改行は行に数えない
  });

  it("空の本文でも止まらない", () => {
    expect(compactBlankLines("").text).toBe("");
    expect(compactBlankLines("\n\n").text).toBe("");
  });
});

describe("lineColOf / offsetOf", () => {
  it("文字の位置と行・行の中の位置を行き来する", () => {
    const t = "あい\nうえお\n";
    expect(lineColOf(t, 4)).toEqual({ line: 1, col: 1 });
    expect(offsetOf(t, 1, 1)).toBe(4);
    expect(offsetOf(t, 1, 99)).toBe(6); // 行末にそろえる
    expect(offsetOf(t, 99, 0)).toBe(7); // 最後の行
  });
});

describe("見ている所（viewAnchor）", () => {
  // 行 0 は 1 行、行 1 は 3 行に折り返す、行 2 は 1 行
  const starts = [0, 1, 4];

  it("見た目の行から、原稿の行と折り返しの何行目か", () => {
    expect(anchorFromVisual(starts, 0)).toEqual({ line: 0, k: 0 });
    expect(anchorFromVisual(starts, 2)).toEqual({ line: 1, k: 1 });
    expect(anchorFromVisual(starts, 9)).toEqual({ line: 2, k: 5 });
  });

  it("逆向き。折り返しの数を越える k はその行の最後にそろえる", () => {
    expect(visualFromAnchor(starts, { line: 1, k: 1 })).toBe(2);
    expect(visualFromAnchor(starts, { line: 1, k: 9 })).toBe(3);
    expect(visualFromAnchor(starts, { line: 9, k: 0 })).toBe(4);
  });

  it("詰めて消えた行は、次の段落に出す", () => {
    const { sources } = previewLinesWithSources(SAMPLE, true);
    expect(sources).toEqual(manuscriptToParagraphs(SAMPLE).sources);
    expect(paraForLine(sources, 2)).toBe(1); // 「雨が」
    expect(paraForLine(sources, 3)).toBe(2); // 空行 → 「傘は」
    expect(paraForLine(sources, 99)).toBe(sources.length - 1);
  });

  it("段落の元の行番号：足した空の段落は、足させた行（--- や見出し）", () => {
    const { paras, sources } = manuscriptToParagraphs(SAMPLE);
    expect(paras[3]).toBe("");
    expect(sources[3]).toBe(7); // ---
    expect(sources[4]).toBe(9); // ## 二
  });

  it("そのままのときは行番号がそのまま", () => {
    expect(previewLinesWithSources("あ\n\nい", false).sources).toEqual([0, 1, 2]);
  });
});
