import { describe, expect, it } from "vitest";
import { PAGE_FORMATS } from "./pageFormat";
import {
  horizontalLinesPerPage,
  linesPerPageOf,
  pageIndicator,
  pageIndicatorLabel,
  pageSeamStyle,
} from "./pagePaper";

const PITCH = 32.296875; // 17px × 行高 1.9 を 1/64px に丸めた実測値
const PAD = 24;
const L = 16;
/** n 行ぶんの中身のスクロール全長（余白は両側） */
const extentOf = (n: number) => n * PITCH + 2 * PAD;

const at = (offsetPx: number, lines: number, clientLines = 3) =>
  pageIndicator({
    offsetPx,
    scrollExtentPx: extentOf(lines),
    clientExtentPx: clientLines * PITCH,
    pitchPx: PITCH,
    linesPerPage: L,
    paddingPx: PAD,
  });

describe("1 ページの行数", () => {
  it("判型の行数を使い、指定なしは文庫判の 16 行", () => {
    const by = (id: string) => PAGE_FORMATS.find((f) => f.id === id)!;
    expect(linesPerPageOf(by("free"))).toBe(16);
    expect(linesPerPageOf(by("bunko"))).toBe(16);
    expect(linesPerPageOf(by("shinsho"))).toBe(17);
    expect(linesPerPageOf(by("tankobon"))).toBe(18);
    expect(linesPerPageOf(by("submission"))).toBe(30);
  });

  it("応募原稿は継ぎ目が 30 行ごと（応募原稿の 1 ページ）", () => {
    const submission = PAGE_FORMATS.find((f) => f.id === "submission")!;
    const s = pageSeamStyle(true, PITCH, linesPerPageOf(submission));
    expect(s.backgroundImage).toContain(`${(PITCH * 30).toFixed(4)}px`);
    // 70 行なら 3 ページ（30 + 30 + 10）。2 ページ目の先頭は 31 行目
    const extent = 70 * PITCH + 2 * PAD;
    const page = (line: number) =>
      pageIndicator({ offsetPx: PAD + line * PITCH, scrollExtentPx: extent, clientExtentPx: 3 * PITCH, pitchPx: PITCH, linesPerPage: 30, paddingPx: PAD });
    expect(page(29)).toEqual({ page: 1, total: 3 });
    expect(page(30)).toEqual({ page: 2, total: 3 });
  });

  it("横書きは紙を縦長（A4 縦置きの比率）にする：40 字の行なら 30 行", () => {
    const lines = horizontalLinesPerPage(40 * 17, PITCH);
    expect(lines).toBe(30);
    // 紙の高さ ÷ 幅が √2 に近い（正方形にならない）
    expect((lines * PITCH) / (40 * 17)).toBeGreaterThan(1.38);
    expect((lines * PITCH) / (40 * 17)).toBeLessThan(1.45);
  });

  it("横書きで行幅が広がれば行数も増える（行幅 可変）", () => {
    expect(horizontalLinesPerPage(1200, PITCH)).toBe(53);
  });

  it("測れていないときは文庫判の行数に倒す", () => {
    expect(horizontalLinesPerPage(0, PITCH)).toBe(16);
    expect(horizontalLinesPerPage(680, 0)).toBe(16);
  });
});

describe("継ぎ目の背景", () => {
  it("縦書きは右から左（to left）、横書きは上から下（to bottom）", () => {
    expect(pageSeamStyle(true, PITCH, L).backgroundImage).toContain("to left");
    expect(pageSeamStyle(false, PITCH, L).backgroundImage).toContain("to bottom");
  });

  it("周期は測った送り × 行数を px で持ち、スクロールに付いてくる", () => {
    const s = pageSeamStyle(true, PITCH, L);
    expect(s.backgroundImage).toContain(`${(PITCH * L).toFixed(4)}px`); // 516.7500px
    expect(s.backgroundAttachment).toBe("local");
  });

  it("送りや行数が不正なら何も描かない", () => {
    expect(pageSeamStyle(true, 0, L)).toEqual({});
    expect(pageSeamStyle(true, NaN, L)).toEqual({});
    expect(pageSeamStyle(true, PITCH, 0)).toEqual({});
  });
});

describe("ページの表示", () => {
  it("先頭は 1 ページ目。余白の中でも 1 ページ目", () => {
    expect(at(0, 40)).toEqual({ page: 1, total: 3 });
    expect(at(PAD - 1, 40)).toEqual({ page: 1, total: 3 });
  });

  it("全ページ数は行数を行数/ページで切り上げる（17 行なら 2 ページ、32 行なら 2 ページ）", () => {
    expect(at(0, 16)?.total).toBe(1);
    expect(at(0, 17)?.total).toBe(2);
    expect(at(0, 32)?.total).toBe(2);
    expect(at(0, 33)?.total).toBe(3);
  });

  it("端の行が 17 行目になったら 2 ページ目", () => {
    expect(at(PAD + 15 * PITCH, 100)?.page).toBe(1);
    expect(at(PAD + 16 * PITCH, 100)?.page).toBe(2);
    expect(at(PAD + 16 * PITCH - 1, 100)?.page).toBe(1);
  });

  it("最後までスクロールしたら最終ページ（窓が 2 ページぶん見えていても）", () => {
    const lines = 100; // 7 ページ（6.25）
    const clientLines = 30;
    const max = extentOf(lines) - clientLines * PITCH;
    expect(at(max, lines, clientLines)).toEqual({ page: 7, total: 7 });
    // 端の行だけを見ると、最後の 1 行手前でも 71 行目（5 ページ目）にいる
    expect(at(max - PITCH, lines, clientLines)?.page).toBe(5);
  });

  it("字が少なく窓に収まるなら 1／窓の長さまでの紙のページ数", () => {
    // 5 行しかないが窓は 30 行ぶんの幅。紙は 30 行ぶん（= 2 ページ）描かれる
    const info = pageIndicator({
      offsetPx: 0, scrollExtentPx: 30 * PITCH, clientExtentPx: 30 * PITCH,
      pitchPx: PITCH, linesPerPage: L, paddingPx: PAD,
    });
    expect(info).toEqual({ page: 1, total: 2 });
  });

  it("scrollWidth の丸め（±0.5px）で全ページ数が揺れない", () => {
    for (const d of [-0.5, 0, 0.5]) {
      const info = pageIndicator({
        offsetPx: 0, scrollExtentPx: extentOf(32) + d, clientExtentPx: 100,
        pitchPx: PITCH, linesPerPage: L, paddingPx: PAD,
      });
      expect(info?.total).toBe(2);
    }
  });

  it("スクロール位置が範囲外でも最終ページを超えない", () => {
    expect(at(1e9, 40)?.page).toBe(3);
  });

  it("測れていなければ null", () => {
    expect(pageIndicator({
      offsetPx: 0, scrollExtentPx: 100, clientExtentPx: 100,
      pitchPx: 0, linesPerPage: L, paddingPx: PAD,
    })).toBeNull();
  });

  it("文言", () => {
    expect(pageIndicatorLabel({ page: 3, total: 12 })).toBe("3／12ページ");
  });
});
