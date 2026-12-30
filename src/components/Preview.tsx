import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { parseIllustrationLine } from "../lib/illustration";
import { HEADING_FONT_SCALE, parseHeadingLine } from "../lib/markdownHeading";
import { LocalImageCache } from "../lib/localImageCache";
import { parseRuby } from "../lib/ruby";
import { fitFontSizePx, formatOf, lineExtentStyle } from "../lib/pageFormat";
import { loadElementFont, measureLinePitch } from "../lib/linePitch";
import {
  PAPER_COLOR,
  horizontalLinesPerPage,
  linesPerPageOf,
  pageIndicator,
  pageSeamStyle,
  type PageInfo,
} from "../lib/pagePaper";
import { previewLinesWithSources } from "../lib/previewLines";
import { applyPreviewAnchor, type ViewAnchor } from "../lib/viewAnchor";
import {
  LINE_HEIGHT,
  fontOptionOf,
  manuscriptStyle,
  type FontId,
  type FontWeightId,
} from "../lib/manuscriptStyle";
import type { Vault } from "../lib/vault";
import IllustrationFigure from "./IllustrationFigure";

const BASE_FONT_PX = 17;

/**
 * 傍点の見た目。強調の意味を残すため要素は <em> にし、斜体だけ消す
 * （和文の斜体は読みにくく、投稿先でも斜体にはならない）。
 * -webkit- 付きしか読まない WebView があるので両方書く。位置（over right）は
 * 既定と同じだが、縦書きで右・横書きで上になることを当てにしているので書いておく。
 */
const EMPHASIS_STYLE: CSSProperties = {
  fontStyle: "normal",
  textEmphasis: "sesame",
  WebkitTextEmphasis: "sesame",
  textEmphasisPosition: "over right",
  WebkitTextEmphasisPosition: "over right",
};

/**
 * 投稿後・印刷後の見た目で読む面（設計書 6節）。**読み取り専用。**
 *
 * ここでだけルビ記法をルビにし、挿絵の行を画像にする。編集面は記法のまま（7.2節）。
 *
 * vault と episodesDir は、ローカルの挿絵（青空文庫の注記）を探すために要る。
 * 画面はブラウザの API を呼ばない決まりなので、読むのは Vault 経由だけ。
 */
export default function Preview({
  text,
  vertical,
  font,
  fontWeight,
  formatId,
  vault,
  episodesDir,
  collapseBlank = false,
  pageBreaks = false,
  onPageInfo,
  scrollerRef,
  initialAnchor,
  basePx = BASE_FONT_PX,
}: {
  text: string;
  vertical: boolean;
  font: FontId;
  fontWeight: FontWeightId;
  formatId: string;
  vault: Vault;
  episodesDir: string;
  /** true で空行を Word 書き出しと同じに詰めて見せる（lib/previewLines.ts）。ファイルは変えない。 */
  /** 本文の字の大きさ（編集面と同じ。設定の「本文の文字の大きさ」）。判型に収まらなければここから縮める。 */
  basePx?: number;
  collapseBlank?: boolean;
  /** true でページの継ぎ目を描き、「3／12ページ」を報告する（編集面と同じ描き方）。 */
  pageBreaks?: boolean;
  onPageInfo?: (info: PageInfo | null) => void;
  /** スクロールする枠そのもの。App が「いま見ている所」を読むのに使う（lib/viewAnchor.ts）。 */
  scrollerRef?: Ref<HTMLDivElement | null>;
  /** 開いたときに読み始めの端に出す所（編集面で見ていた所）。 */
  initialAnchor?: ViewAnchor | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(scrollerRef, () => box.current as HTMLDivElement, []);
  const [fontPx, setFontPx] = useState(BASE_FONT_PX);
  const format = formatOf(formatId, vertical);

  // 画像の読み込み結果はここで持つ。本文が変わって描き直しても同じパスは読み直さない
  // （画像ごとの state に持つと、行がずれて key が変わるたびに読み直す）。
  // 外れる（プレビューを閉じる・フォルダを替える）ときに、作った URL を全部返す。
  const imageCache = useMemo(() => new LocalImageCache(vault, episodesDir), [vault, episodesDir]);
  useEffect(() => () => imageCache.dispose(), [imageCache]);

  // 判型が入る文字サイズにする。1行が伸びる向きは縦書きでは高さ、横書きでは幅
  // ——**横書きで効かなかった**のは、ここで縦書きしか見ていなかったから。
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      // clientWidth / clientHeight は padding を含む。1行が収まるべきは中身の側。
      const cs = getComputedStyle(el);
      const inner = vertical
        ? el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
        : el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setFontPx(fitFontSizePx(format, inner, basePx) ?? basePx);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [format, vertical, basePx]);

  // ページの継ぎ目（2026-12-20）。描き方は編集面（Editor.tsx）と同じ：実際の行の送りを測り、
  // 送り × 1 ページの行数を周期にして背景に描く。字の大きさは判型に合わせて変わるので、
  // fontPx が変わるたびに測り直す。
  const [pitch, setPitch] = useState<number | null>(null);
  const [lineLengthPx, setLineLengthPx] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    let alive = true;
    const measure = () => {
      if (!alive) return;
      const p = measureLinePitch(el);
      setPitch((prev) => (prev === p ? prev : p));
      const block = el.firstElementChild as HTMLElement | null;
      const w = block ? block.getBoundingClientRect().width : 0;
      setLineLengthPx((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    };
    measure();
    loadElementFont(el).then(measure);
    document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      alive = false;
      window.removeEventListener("resize", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [vertical, font, fontWeight, fontPx, format]);
  const linesPerPage =
    vertical || !pitch ? linesPerPageOf(format) : horizontalLinesPerPage(lineLengthPx, pitch);

  // 「3／12ページ」。値が変わったときだけ報告する
  const lastInfo = useRef<PageInfo | null>(null);
  const report = useCallback(() => {
    const el = box.current;
    let next: PageInfo | null = null;
    if (el && pageBreaks && pitch) {
      next = pageIndicator({
        offsetPx: vertical ? Math.abs(el.scrollLeft) : el.scrollTop,
        scrollExtentPx: vertical ? el.scrollWidth : el.scrollHeight,
        clientExtentPx: vertical ? el.clientWidth : el.clientHeight,
        pitchPx: pitch,
        linesPerPage,
        paddingPx: parseFloat(getComputedStyle(el).paddingLeft) || 0,
      });
    }
    const prev = lastInfo.current;
    if (prev?.page === next?.page && prev?.total === next?.total) return;
    lastInfo.current = next;
    onPageInfo?.(next);
  }, [pageBreaks, pitch, vertical, linesPerPage, onPageInfo]);
  useLayoutEffect(() => {
    report();
  }, [report, text, collapseBlank, fontPx]);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [report]);
  // プレビューを閉じたらページ表示も消す
  useEffect(
    () => () => {
      lastInfo.current = null;
      onPageInfo?.(null);
    },
    [onPageInfo]
  );

  const { lines, sources } = useMemo(() => previewLinesWithSources(text, collapseBlank), [text, collapseBlank]);

  // 編集面で見ていた所を出す。字の大きさは開いた直後に判型へ合わせて変わる（上の fit）ので、
  // 変わるたびに合わせ直す。作者が自分で動かしたら（ホイール・クリック・キー）もう合わせない。
  const pendingAnchor = useRef<ViewAnchor | null>(initialAnchor ?? null);
  const stopAnchoring = useCallback(() => {
    pendingAnchor.current = null;
  }, []);
  useEffect(() => {
    const t = window.setTimeout(stopAnchoring, 1500);
    return () => window.clearTimeout(t);
  }, [stopAnchoring]);

  // **行の厚みを 1/64px の倍数にそろえる。** ブラウザは箱の寸法を 1/64px 単位に丸めるが、
  // 段落（<p>）ごとの箱は切り捨て、1 つの段落の中で折り返した行は別の丸め方になる。
  // 16.2381px × 1.9 = 30.8524px だと、段落の箱は 30.84375px、測った送りは 30.859375px と
  // 1 行あたり 0.016px 食い違い、千行で継ぎ目が半行ずれて字にかかった（2026-12-20 実測）。
  // はじめから 1/64px の倍数にしておけば、どちらの丸めでも同じ値になる。
  const linePx = Math.round(fontPx * (format.site?.lineHeight ?? LINE_HEIGHT) * 64) / 64;

  useLayoutEffect(() => {
    const el = box.current;
    const a = pendingAnchor.current;
    if (!el || !a) return;
    applyPreviewAnchor(el, linePx, sources, a);
  }, [linePx, sources]);

  return (
    <div
      ref={box}
      lang="ja"
      onScroll={report}
      onPointerDown={stopAnchoring}
      onKeyDown={stopAnchoring}
      onWheel={(e) => {
        stopAnchoring();
        // 横書きは既定の動きで足りる。ここで足すと二重に動く。
        if (!vertical) return;
        // 縦書きでは行が右から左へ進むので、下に回したら左へ（scrollLeft は負へ）
        e.currentTarget.scrollLeft -= e.deltaY;
      }}
      style={{
        ...manuscriptStyle(vertical, font, fontWeight),
        // **この上書きを外さない。** manuscriptStyle は fontSize を 0.944em で
        // 返すので、消すと段の `Nem` が親の 0.944 倍で解け、黙って N 字より
        // 短い行になる（判型がまた効かなくなる）。順番にも意味がある。
        fontSize: fontPx,
        lineHeight: `${linePx}px`,
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        padding: "1.5rem",
        border: "1px solid #e2e0da",
        borderRadius: 6,
        // 継ぎ目の背景と混ぜるので background の一括指定は使わない（個別指定が上書きされる）
        backgroundColor: PAPER_COLOR,
        ...(pageBreaks && pitch ? pageSeamStyle(vertical, pitch, linesPerPage) : {}),
        overflow: "auto",
      }}
    >
      {/*
        本文の段。外側は巻物（スクロールする枠）で、折り返しを決めるのはこちら
        ——段を N 文字ぶんの長さに切ってはじめて、1行が N 字で折り返る。
      */}
      <div data-testid="manuscript-block" style={lineExtentStyle(format, vertical)}>
        {lines.map((line, i) => {
          // 挿絵は行全体がその記法のときだけ。それ以外の行は今までどおり本文
          const illustration = parseIllustrationLine(line);
          if (illustration) {
            return (
              <IllustrationFigure
                key={i}
                illustration={illustration}
                rawLine={line.trim()}
                cache={imageCache}
                vertical={vertical}
                format={format}
              />
            );
          }
          // .md の原稿の見出し行（`# 見出し`）。# を外し、少し大きく太めにする。
          // 書体と太さの決め所は manuscriptStyle なので、太さは選んだ書体の「太め」を借りる。
          const heading = parseHeadingLine(line);
          return (
            // 空行が消えないよう、1行ぶんの厚みを必ず確保する。縦書きでは
            // 「行の厚み」は高さではなく**幅**（ダッシュボードで実際に潰れた）。
            <p
              key={i}
              data-src={sources[i]}
              style={{
                margin: 0,
                ...(vertical ? { minWidth: `${linePx}px` } : { minHeight: `${linePx}px` }),
                ...(heading
                  ? {
                      fontSize: `${HEADING_FONT_SCALE}em`,
                      fontWeight: fontOptionOf(font).weights.bold,
                    }
                  : {}),
              }}
            >
              {parseRuby(heading ? heading.text : line).map((seg, j) =>
                "ruby" in seg ? (
                  <ruby key={j}>
                    {seg.base}
                    <rt style={{ fontSize: "0.5em" }}>{seg.ruby}</rt>
                  </ruby>
                ) : "emphasis" in seg ? (
                  // 傍点（カクヨムの《《…》》）。ゴマ点は縦書きでは字の右、横書きでは上。
                  // 点の大きさは決めない（既定で字の半分。字の大きさに付いてくる）。
                  <em key={j} style={EMPHASIS_STYLE}>
                    {seg.emphasis}
                  </em>
                ) : (
                  <span key={j}>{seg.text}</span>
                )
              )}
            </p>
          );
        })}
      </div>
    </div>
  );
}
