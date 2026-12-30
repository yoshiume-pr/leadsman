import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { loadElementFont, measureLinePitch } from "../lib/linePitch";
import { BASE_BODY_PX } from "../lib/displayPrefs";
import { manuscriptStyle, type FontId, type FontWeightId } from "../lib/manuscriptStyle";
import { scrollbarThickness } from "../lib/scrollbarThickness";
import { lineCharsCapStyle } from "../lib/lineChars";
import { loadLineChars, saveLineChars } from "../lib/lineCharsPref";
import LineWidthHandle from "./LineWidthHandle";
import MatchMarks from "./MatchMarks";
import { EDITOR_PADDING, editorLineCapStyle, type PageFormat } from "../lib/pageFormat";
import {
  DESK_COLOR,
  PAPER_COLOR,
  PAPER_SHADOW,
  horizontalLinesPerPage,
  linesPerPageOf,
  pageIndicator,
  pageSeamStyle,
  type PageInfo,
} from "../lib/pagePaper";
import { L } from "../lib/i18n";

/** 机の幅（紙の外側の余白、px）。 */
const DESK_PADDING_PX = 12;

/**
 * 本文の編集面。**素の `textarea`**（設計書 7.2節）。
 *
 * 「コピー＆貼り付け」「範囲選択」「日本語入力」は OS とブラウザが面倒を見る。
 * 自前で作らない。「元に戻す」だけは一括の置換などもまたげるよう App が持つ
 * （lib/editHistory.ts）。
 *
 * **中身を加工しない。** トリムも改行の正規化もしない——記法が変質した
 * 時点で、なろうに貼れなくなる。
 *
 * **判型は 1 行の長さの上限にだけ使い、文字の大きさは変えない。** 1行40字を
 * 読める大きさに合わせて字を縮めたり広げたりすると枠が画面からはみ出す
 * （lib/pageFormat.ts の注記、2026-08-16 の実績）。字は 17px のまま、1行が
 * N 字（判型の字数。指定なしは 40）より長くならないよう枠を切るだけ。
 * 窓がそれより狭ければ何も変わらない。fixed=false（可変）なら窓いっぱい。
 *
 * **固定の紙は真ん中に置く。** 横書きは左右、縦書きは上下に同じだけ余白が出る
 * （縦書きは 2026-11-03 まで上端に寄せていて、余白が下にだけ溜まっていた）。
 *
 * **可変では紙の端をつかんで幅を決められる**（LineWidthHandle。横書きは右端、縦書きは下端）。
 * 字数で覚え（lib/lineCharsPref.ts、書字方向ごと）、固定と同じ式で上限にする。
 * 「可変」と言いながら窓いっぱいしか選べなかったのを直したもの。
 *
 * **ページの継ぎ目は背景に描く**（pageBreaks。lib/pagePaper.ts）。textarea の中身には
 * ページの隙間を挿せない——IME・元に戻す・範囲選択が textarea 頼みだから。継ぎ目の
 * 周期は行の送りを**実測**して px で与える（lib/linePitch.ts）。つなげる（pageBreaks=false）は
 * 継ぎ目も机の色も出さない従来の見た目。
 *
 * 外側の机の div は**つなげるでも出す**。切り替えで textarea を作り直すと、元に戻す履歴と
 * スクロール位置と入力の途中が消える。
 */
export default function Editor({
  value,
  vertical,
  font,
  fontWeight,
  format,
  lineFixed,
  pageBreaks,
  onPageInfo,
  onChange,
  textareaRef,
  fontPx = BASE_BODY_PX,
  lineHeight,
  search = null,
}: {
  value: string;
  vertical: boolean;
  /** 書体と太さ（lib/manuscriptStyle.ts）。変わると行の送りを測り直す。 */
  font: FontId;
  fontWeight: FontWeightId;
  /** 上限の字数を決める判型。 */
  format: PageFormat;
  /** true で 1 行の長さに上限をかける。false は窓いっぱい。 */
  lineFixed: boolean;
  /** true で紙のページに見せる（継ぎ目と机の色）。false は継ぎ目なしの従来の見た目。 */
  pageBreaks: boolean;
  /** 「3／12ページ」の元。継ぎ目を出さないとき・測れないときは null を渡す。 */
  onPageInfo?: (info: PageInfo | null) => void;
  onChange: (next: string) => void;
  /**
   * 親が編集面そのものを触るための口。外で書き換えられた本文に差し替えるとき、
   * キャレットの位置を覚えて戻すのに使う（App）。それ以外では使わない。
   */
  textareaRef?: Ref<HTMLTextAreaElement | null>;
  /**
   * 本文の文字の大きさ（px。lib/displayPrefs.ts）。字数→長さの換算（行幅の上限・つかみしろ）と
   * textarea の fontSize が同じ値を見る。変わると行の送りを測り直す。
   */
  fontPx?: number;
  /** 行間（文字の大きさに対する倍数）。省けば manuscriptStyle の既定。変わると行の送りを測り直す。 */
  lineHeight?: number;
  /** 検索で見つかった所（始まりの位置）と、いまの一致の番号。検索していなければ null。 */
  search?: { starts: number[]; length: number; current: number } | null;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(textareaRef, () => ref.current as HTMLTextAreaElement, []);
  // 実測した行の送り（px）。測れるまでは null で、継ぎ目は出さない
  const [pitch, setPitch] = useState<number | null>(null);
  // 横書きの紙の幅（＝1 行の長さ、px）。紙を縦長にする行数の元。縦書きでは使わない
  const [lineLengthPx, setLineLengthPx] = useState(0);
  // 可変で作者が決めた 1 行の字数（null は窓いっぱい）。書字方向ごとに別に覚える
  const [storedChars, setStoredChars] = useState(() => ({
    vertical: loadLineChars(true),
    horizontal: loadLineChars(false),
  }));
  // ドラッグ中の仮の字数。undefined はドラッグしていない
  const [liveChars, setLiveChars] = useState<number | null | undefined>(undefined);
  const lineChars = vertical ? storedChars.vertical : storedChars.horizontal;
  const effectiveChars = liveChars !== undefined ? liveChars : lineChars;
  const commitChars = (chars: number | null) => {
    setStoredChars((prev) => ({ ...prev, [vertical ? "vertical" : "horizontal"]: chars }));
    saveLineChars(vertical, chars);
  };
  // 縦書きは判型の行数（文庫の紙はもともと縦長）。横書きは A4 縦置きの比率で決める
  const linesPerPage =
    vertical || !pitch ? linesPerPageOf(format) : horizontalLinesPerPage(lineLengthPx, pitch);

  // 紙の幅を測る。行幅 可変では窓の大きさで、固定では判型で変わる
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || vertical) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      // clientWidth は padding を含みスクロールバーを含まない。文字が並ぶ幅だけにする
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setLineLengthPx((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [vertical, lineFixed, format]);

  // 描画の前に測る（継ぎ目が一瞬ずれた位置に出ない）。書字方向でも、窓の倍率（ブラウザの
  // ズーム）でも、書体でも送りは変わるので、それらの切り替えと窓の大きさの変化で測り直す。
  // 鍵が同じなら linePitch がキャッシュを返すので、窓を引き回しても重くならない。
  //
  // **書体は遅れて届く。** 同梱の書体は字の範囲ごとに取りに行くので、切り替えた直後の
  // 描画の時点では代わりの書体のまま。届くのを待って（fonts.load）測り直し、あとから
  // 別の範囲が届いたときも（loadingdone）測り直す。届く前の値は linePitch が覚えない。
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const measure = () => {
      if (!alive) return;
      const p = measureLinePitch(el);
      setPitch((prev) => (prev === p ? prev : p));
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
  }, [vertical, font, fontWeight, fontPx, lineHeight]);

  // 「3／12ページ」を報告する。値が変わったときだけ（スクロールのたびに App を描き直さない）
  const lastInfo = useRef<PageInfo | null>(null);
  const report = useCallback(() => {
    const el = ref.current;
    let next: PageInfo | null = null;
    if (el && pageBreaks && pitch) {
      next = pageIndicator({
        // 縦書きは先頭が 0、末尾へ向かって負（Chromium）。横書きは scrollTop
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

  // 入力・書字方向・判型・行幅・継ぎ目の切り替えで全長が変わる。描画のあと、表示の前に読む
  useLayoutEffect(() => {
    report();
  }, [report, value, lineFixed]);

  // 窓の大きさの変化（行幅 可変では行が折り返す位置が変わる）
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [report]);

  // 編集面が消えたら（プレビューへ）ページ表示も消す
  useEffect(
    () => () => {
      lastInfo.current = null;
      onPageInfo?.(null);
    },
    [onPageInfo]
  );

  return (
    <div
      style={{
        height: "100%",
        boxSizing: "border-box",
        padding: pageBreaks ? DESK_PADDING_PX : 0,
        background: pageBreaks ? DESK_COLOR : undefined,
        borderRadius: 8,
        // 縦書きの行幅 固定は、紙を上下の真ん中に置く（横書きの margin: auto と同じ見え方）。
        // 可変は上端に寄せたまま——下端のつかみしろが指に付いて動く（LineWidthHandle）
        ...(vertical && lineFixed
          ? { display: "flex", flexDirection: "column" as const, justifyContent: "center" }
          : {}),
      }}
    >
      {/* 上限（max-width/height）はこの外枠にかける。つかみしろを textarea の端に重ねるため。
          em は外枠自身の文字サイズで解けるので、textarea と同じ大きさを持たせる */}
      <div
        style={{
          position: "relative",
          height: "100%",
          fontSize: fontPx,
          ...(lineFixed
            ? editorLineCapStyle(format, vertical, true, scrollbarThickness())
            : lineCharsCapStyle(effectiveChars, vertical, scrollbarThickness())),
        }}
      >
        <textarea
          ref={ref}
          // 原稿は日本語。画面を英語にしても、漢字を日本の字の形で出す
          lang="ja"
          aria-label={L("本文", "Text")}
          value={value}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          onScroll={report}
          onWheel={(e) => {
            // 横書きは既定の動きで足りる。ここで足すと二重に動く。
            if (!vertical) return;
            // 縦書きでは行が右から左へ進むので、下に回したら左へ（scrollLeft は負へ）
            e.currentTarget.scrollLeft -= e.deltaY;
          }}
          style={{
            ...manuscriptStyle(vertical, font, fontWeight),
            // inline-block のままだと、箱の下に文字の下端ぶんの隙間ができて机からはみ出す
            display: "block",
            width: "100%",
            height: "100%",
            boxSizing: "border-box",
            padding: EDITOR_PADDING,
            border: "1px solid #e2e0da",
            borderRadius: 6,
            // 継ぎ目の背景と混ぜるので background の一括指定は使わない（個別指定が上書きされる）
            backgroundColor: PAPER_COLOR,
            boxShadow: pageBreaks ? PAPER_SHADOW : undefined,
            ...(pageBreaks && pitch ? pageSeamStyle(vertical, pitch, linesPerPage) : {}),
            // 投稿サイトの幅は端数（37.5 字ぶん）まで合わせてある。バーの出入りで中身の幅が
            // 変わると 38 字入ってしまうので、出ていないときも場所を空けておく
            ...(format.site ? { scrollbarGutter: "stable" as const } : {}),
            resize: "none",
            outline: "none",
            fontSize: fontPx,
            ...(lineHeight ? { lineHeight } : {}),
          }}
        />
        {search && (
          <MatchMarks
            textareaRef={ref}
            text={value}
            {...search}
            vertical={vertical}
            layoutKey={[font, fontWeight, fontPx, lineHeight].join("|")}
          />
        )}
        {!lineFixed && (
          <LineWidthHandle
            textareaRef={ref}
            vertical={vertical}
            fontPx={fontPx}
            scrollbarPx={scrollbarThickness()}
            chars={liveChars}
            committed={lineChars}
            onLive={setLiveChars}
            onCommit={commitChars}
            onReset={() => commitChars(null)}
          />
        )}
      </div>
    </div>
  );
}
