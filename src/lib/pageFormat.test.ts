import { describe, expect, it } from "vitest";
import { SUBARU_LAYOUT } from "./docx/layout";
import {
  PAGE_FORMATS,
  SITE_FORMATS,
  editorLineCapStyle,
  formatOf,
  formatsFor,
  fitFontSizePx,
  lineExtentStyle,
  type PageFormat,
} from "./pageFormat";

const bunko = PAGE_FORMATS.find((f) => f.id === "bunko") as PageFormat;
const free = PAGE_FORMATS.find((f) => f.id === "free") as PageFormat;
const submission = PAGE_FORMATS.find((f) => f.id === "submission") as PageFormat;

describe("PAGE_FORMATS", () => {
  it("指定なしと、文庫・新書・四六判と、応募原稿がある", () => {
    expect(PAGE_FORMATS.map((f) => f.id)).toEqual(["free", "bunko", "shinsho", "tankobon", "submission"]);
  });

  it("id は重ならない（選んだ判型を id で探すため）", () => {
    expect(new Set(PAGE_FORMATS.map((f) => f.id)).size).toBe(PAGE_FORMATS.length);
  });

  it("応募原稿は 40字×30行で、一覧に字数と行数を出す", () => {
    expect(submission.charsPerLine).toBe(40);
    expect(submission.linesPerPage).toBe(30);
    expect(submission.label).toBe("応募原稿（40字×30行）");
  });

  it("応募原稿は Word 書き出しの既定（小説すばる新人賞）と同じ字数・行数（ページの切れ目がそろう）", () => {
    expect(SUBARU_LAYOUT.vertical).toBe(true);
    expect(submission.charsPerLine).toBe(SUBARU_LAYOUT.chars);
    expect(submission.linesPerPage).toBe(SUBARU_LAYOUT.lines);
  });

  it("指定なしは字数も行数も 0（判型を課さない印）", () => {
    expect(free.charsPerLine).toBe(0);
    expect(free.linesPerPage).toBe(0);
  });
});

describe("fitFontSizePx", () => {
  it("判型を指定しなければ計算しない", () => {
    expect(fitFontSizePx(free, 800, 16)).toBeNull();
  });

  it("長さが 0 以下なら計算しない（描画前の一瞬に呼ばれる）", () => {
    expect(fitFontSizePx(bunko, 0, 16)).toBeNull();
  });

  it("行の長さに収まる字の大きさを返す（両端の余白 1 文字ぶんを見る）", () => {
    // 文庫は1行40字。余白2字を足した42字が高さに収まる必要がある
    const got = fitFontSizePx(bunko, 420, 16) as number;

    expect(got).toBeCloseTo(10, 5);
    expect(got * (bunko.charsPerLine + 2)).toBeLessThanOrEqual(420);
  });

  it("拡大はしない（収めるための機能であって、大きく見せる機能ではない）", () => {
    expect(fitFontSizePx(bunko, 100000, 16)).toBe(16);
  });

  it("応募原稿も文庫と同じく 1 行 40 字で収める（行数が増えても字の大きさは変わらない）", () => {
    expect(fitFontSizePx(submission, 420, 16)).toBeCloseTo(10, 5);
    expect(fitFontSizePx(submission, 840, 16)).toBe(fitFontSizePx(bunko, 840, 16));
  });

  it("9px より小さくしない（それ以下は判型以前に読めない）", () => {
    expect(fitFontSizePx(bunko, 10, 16)).toBe(9);
  });
});

describe("lineExtentStyle", () => {
  it("縦書きでは高さを字数ぶんに切る（1行は上から下へ伸びる）", () => {
    expect(lineExtentStyle(bunko, true)).toEqual({ height: "calc(40em + 1px)" });
  });

  it("横書きでは幅を字数ぶんに切り、段を中央に置く", () => {
    expect(lineExtentStyle(bunko, false)).toEqual({
      width: "calc(40em + 1px)",
      margin: "0 auto",
    });
  });

  it("端数よけの 1px を足す（0.008px 足りずに 1 文字早く折り返すのを防ぐ）", () => {
    // 1px には文字は入らない（字の下限が 9px）ので、入る字数は変わらない
    expect(lineExtentStyle(bunko, true).height).toContain("+ 1px");
    expect(lineExtentStyle(bunko, false).width).toContain("+ 1px");
  });

  it("指定なしは今までどおり 100%（余白で中央に寄せたりしない）", () => {
    expect(lineExtentStyle(free, true)).toEqual({ height: "100%" });
    expect(lineExtentStyle(free, false)).toEqual({ width: "100%" });
  });

  it("行の長さは em——字が縮んでも伸びても「ちょうど N 文字」になる", () => {
    // em は段自身の文字サイズで解ける。判型の字数がそのまま数字になっていること
    for (const f of PAGE_FORMATS.filter((f) => f.charsPerLine > 0)) {
      expect(lineExtentStyle(f, true).height).toBe(`calc(${f.charsPerLine}em + 1px)`);
      expect(lineExtentStyle(f, false).width).toBe(`calc(${f.charsPerLine}em + 1px)`);
    }
  });
});

describe("editorLineCapStyle", () => {
  // 17px の字 × N に、両側の padding（1.5rem）と枠線（1px × 2）と端数よけ（1px）を足した式
  const cap = (n: number) => `calc(${n}em + 2 * 1.5rem + 3px)`;

  it("可変なら何も足さない（窓いっぱい＝今までどおり）", () => {
    expect(editorLineCapStyle(bunko, true, false)).toEqual({});
    expect(editorLineCapStyle(bunko, false, false)).toEqual({});
  });

  it("縦書きは高さを字数ぶんに抑える（1行は上から下へ。上端に寄せたまま）", () => {
    expect(editorLineCapStyle(bunko, true, true)).toEqual({ maxHeight: cap(40) });
  });

  it("横書きは幅を字数ぶんに抑え、中央に置く（margin: auto のため block）", () => {
    expect(editorLineCapStyle(bunko, false, true)).toEqual({
      maxWidth: cap(40),
      margin: "0 auto",
      display: "block",
    });
  });

  it("上限は判型の字数に従う", () => {
    for (const f of PAGE_FORMATS.filter((f) => f.charsPerLine > 0)) {
      expect(editorLineCapStyle(f, true, true).maxHeight).toBe(cap(f.charsPerLine));
      expect(editorLineCapStyle(f, false, true).maxWidth).toBe(cap(f.charsPerLine));
    }
  });

  it("スクロールバーの太さぶんを足す（バーが中身の長さを削るため）", () => {
    expect(editorLineCapStyle(bunko, true, true, 15).maxHeight).toBe(
      "calc(40em + 2 * 1.5rem + 18px)"
    );
    expect(editorLineCapStyle(bunko, false, true, 15).maxWidth).toBe(
      "calc(40em + 2 * 1.5rem + 18px)"
    );
    // 重なり型のバー（太さ 0）なら足さない
    expect(editorLineCapStyle(bunko, true, true, 0)).toEqual(editorLineCapStyle(bunko, true, true));
  });

  it("応募原稿は 40 字で抑える（縦書きの紙の高さが 40 字ぶん）", () => {
    expect(editorLineCapStyle(submission, true, true)).toEqual({ maxHeight: cap(40) });
  });

  it("指定なしは 40 字", () => {
    expect(editorLineCapStyle(free, true, true).maxHeight).toBe(cap(40));
    expect(editorLineCapStyle(free, false, true).maxWidth).toBe(cap(40));
  });

  it("上限だけを返す——width / height / 文字サイズには触れない", () => {
    for (const vertical of [true, false]) {
      const style = editorLineCapStyle(bunko, vertical, true) as Record<string, unknown>;
      expect(style).not.toHaveProperty("width");
      expect(style).not.toHaveProperty("height");
      expect(style).not.toHaveProperty("fontSize");
    }
  });
});

describe("投稿サイトの幅", () => {
  const cols = (id: string) => {
    const s = formatOf(id, false).site!;
    return Math.floor(s.widthPx / s.fontPx);
  };

  it("横書きのときだけ選べる", () => {
    expect(formatsFor(false).map((f) => f.id)).toEqual([...PAGE_FORMATS, ...SITE_FORMATS].map((f) => f.id));
    expect(formatsFor(true)).toEqual(PAGE_FORMATS);
    expect(formatOf("narou", true).id).toBe("free");
  });

  it("本文欄の px と字の大きさから出る字数が、名前に出す字数と同じ", () => {
    for (const f of SITE_FORMATS) {
      expect(cols(f.id)).toBe(f.charsPerLine);
      expect(f.label).toContain(`${f.charsPerLine}字`);
    }
  });

  it("上限は本文欄の px とぴったり同じ（端数の 0.5 字も残す）", () => {
    expect(editorLineCapStyle(formatOf("narou", false), false, true).maxWidth).toBe("calc(37.5em + 2 * 1.5rem + 3px)");
    expect(lineExtentStyle(formatOf("kakuyomu", false), false).width).toBe("calc(38em + 1px)");
  });
});
