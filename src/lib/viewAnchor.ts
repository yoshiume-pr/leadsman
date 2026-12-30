import { measureLinePitch } from "./linePitch";

/**
 * 編集面とプレビューを行き来しても、同じ行を出す（2026-12-21、著者の頼み）。
 *
 * 「いま見ている所」を、原稿の行番号（`line`、0 始まり）と、その行が折り返したうちの
 * 何行目か（`k`）で持つ。見ている所とは、読み始めの側の端（縦書きは右、横書きは上）に
 * 出ている行。プレビューで空行を詰めていても、行番号は原稿の行番号のまま。
 *
 * 位置は「行の送り × 何行目」で出す。どちらの面も、先頭の行が余白のすぐ内側に来る位置を
 * スクロール 0 とし、v 行目をそこに出すにはスクロールを v × 送り にする。
 */
export interface ViewAnchor {
  line: number;
  k: number;
}

/**
 * 折り返しを数えた行（見た目の行）の番号 v から、原稿の行と折り返しの何行目かを出す。
 * `starts[i]` は原稿の i 行目が始まる見た目の行の番号（小さい順）。
 */
export function anchorFromVisual(starts: number[], v: number): ViewAnchor {
  if (starts.length === 0) return { line: 0, k: 0 };
  let lo = 0;
  let hi = starts.length - 1;
  // starts[line] <= v となる最後の line
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (starts[mid] <= v) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo, k: Math.max(0, v - starts[lo]) };
}

/** anchorFromVisual の逆。k はその行の折り返しの数を越えない（最後の行は越えてよい）。 */
export function visualFromAnchor(starts: number[], a: ViewAnchor): number {
  if (starts.length === 0) return 0;
  const line = Math.max(0, Math.min(a.line, starts.length - 1));
  const span = line + 1 < starts.length ? starts[line + 1] - starts[line] : Infinity;
  return starts[line] + Math.max(0, Math.min(a.k, span - 1));
}

/** 原稿の line 行目を出しているプレビューの段落。消えた行（詰めた空行）なら次の段落。 */
export function paraForLine(sources: number[], line: number): number {
  for (let i = 0; i < sources.length; i++) if (sources[i] >= line) return i;
  return Math.max(0, sources.length - 1);
}

// ---- ここから下は画面（DOM）を測る ----

function isVertical(el: HTMLElement): boolean {
  return getComputedStyle(el).writingMode.startsWith("vertical");
}

/** 読み始めの側の端からのスクロール量（正）。縦書きは Chromium では scrollLeft が 0 から負へ。 */
function scrollOffset(el: HTMLElement, vertical: boolean): number {
  return vertical ? Math.abs(el.scrollLeft) : el.scrollTop;
}

function setScrollOffset(el: HTMLElement, vertical: boolean, px: number): void {
  if (vertical) el.scrollLeft = -Math.max(0, px);
  else el.scrollTop = Math.max(0, px);
}

/** textarea の折り返しを写すために、鏡の要素へ移す書式。 */
const MIRROR_PROPS = [
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontFeatureSettings", "fontKerning",
  "fontVariantEastAsian", "lineHeight", "letterSpacing", "wordSpacing", "textIndent",
  "textTransform", "textOrientation", "writingMode", "direction", "tabSize",
  "wordBreak", "overflowWrap", "lineBreak", "textAutospace", "textSpacingTrim",
] as const;

/** textarea と同じ書式・同じ幅で折り返す、見えない空の鏡。中身を入れて body に足し、測ったら外す。 */
function makeMirror(ta: HTMLTextAreaElement, cs: CSSStyleDeclaration, vertical: boolean): HTMLDivElement {
  const mirror = document.createElement("div");
  for (const p of MIRROR_PROPS) {
    const v = cs[p as keyof CSSStyleDeclaration];
    if (typeof v === "string" && v !== "") mirror.style.setProperty(p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v);
  }
  mirror.style.position = "fixed";
  mirror.style.top = "0";
  mirror.style.left = "0";
  mirror.style.visibility = "hidden";
  mirror.style.pointerEvents = "none";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.boxSizing = "content-box";
  mirror.style.padding = "0";
  mirror.style.border = "0";
  // 1 行が伸びる向きの長さ＝中身の長さ（clientWidth/Height は padding を含みバーを含まない）
  if (vertical) {
    mirror.style.height = `${ta.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)}px`;
    mirror.style.width = "auto";
  } else {
    mirror.style.width = `${ta.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}px`;
    mirror.style.height = "auto";
  }
  return mirror;
}

/** textarea の左上（枠線の内側）から、スクロール 0 のときの位置で表した四角。縦書きでは x が負になる。 */
export interface RangeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 本文の範囲（[始め, 終わり]）が占める四角。折り返しをまたぐ範囲は複数になる。 */
export function rangeRects(ta: HTMLTextAreaElement, ranges: [number, number][]): RangeRect[][] {
  if (ranges.length === 0) return [];
  const cs = getComputedStyle(ta);
  const vertical = cs.writingMode.startsWith("vertical");
  const mirror = makeMirror(ta, cs, vertical);
  const node = document.createTextNode(ta.value);
  mirror.appendChild(node);
  document.body.appendChild(mirror);
  try {
    const box = mirror.getBoundingClientRect();
    const top = parseFloat(cs.paddingTop) - box.top;
    // 縦書きは右端、横書きは左端をそろえる
    const left = vertical
      ? ta.clientWidth - parseFloat(cs.paddingRight) - box.right
      : parseFloat(cs.paddingLeft) - box.left;
    const range = document.createRange();
    return ranges.map(([from, to]) => {
      range.setStart(node, Math.min(from, node.length));
      range.setEnd(node, Math.min(to, node.length));
      return Array.from(range.getClientRects(), (r) => ({ x: r.left + left, y: r.top + top, w: r.width, h: r.height }));
    });
  } finally {
    mirror.remove();
  }
}

/**
 * textarea の各行が始まる見た目の行の番号。textarea は中の行の位置を教えてくれないので、
 * 同じ書式・同じ幅の見えない鏡に、行ごとの目印を入れて並べて測る。
 */
function textareaLineStarts(ta: HTMLTextAreaElement, pitch: number): number[] {
  const cs = getComputedStyle(ta);
  const vertical = cs.writingMode.startsWith("vertical");
  const mirror = makeMirror(ta, cs, vertical);
  const marks: HTMLSpanElement[] = [];
  const lines = ta.value.split("\n");
  lines.forEach((line, i) => {
    const mark = document.createElement("span");
    mark.textContent = "\u200b"; // 幅のない目印。行の頭の位置を測る
    marks.push(mark);
    mirror.appendChild(mark);
    mirror.appendChild(document.createTextNode(i < lines.length - 1 ? `${line}\n` : line));
  });
  document.body.appendChild(mirror);
  try {
    const box = mirror.getBoundingClientRect();
    return marks.map((m) => {
      const r = m.getBoundingClientRect();
      const along = vertical ? box.right - (r.left + r.right) / 2 : (r.top + r.bottom) / 2 - box.top;
      return Math.max(0, Math.floor(along / pitch));
    });
  } finally {
    mirror.remove();
  }
}

/** 編集面でいま見ている所。 */
export function readEditorAnchor(ta: HTMLTextAreaElement): ViewAnchor | null {
  try {
    const pitch = measureLinePitch(ta);
    if (!pitch) return null;
    const vertical = isVertical(ta);
    const v = Math.round(scrollOffset(ta, vertical) / pitch);
    return anchorFromVisual(textareaLineStarts(ta, pitch), v);
  } catch {
    return null;
  }
}

/**
 * 編集面を、その所が読み始めの端に来るようにスクロールする。moveCaret なら
 * カーソルもその行の頭に置く（プレビューから戻ったとき。戻った所からすぐ書けるように）。
 */
export function applyEditorAnchor(ta: HTMLTextAreaElement, a: ViewAnchor, moveCaret = true): void {
  try {
    const pitch = measureLinePitch(ta);
    if (!pitch) return;
    const vertical = isVertical(ta);
    const starts = textareaLineStarts(ta, pitch);
    const lines = ta.value.split("\n");
    const line = Math.max(0, Math.min(a.line, lines.length - 1));
    let offset = 0;
    for (let i = 0; i < line; i++) offset += lines[i].length + 1;
    if (moveCaret) ta.setSelectionRange(offset, offset);
    setScrollOffset(ta, vertical, visualFromAnchor(starts, { line, k: a.k }) * pitch);
  } catch {
    // 合わせられなくても編集はできる
  }
}

/**
 * プレビューの段落（`data-src` に原稿の行番号を持つ要素）から、いま見ている所。
 * `box` はスクロールする枠、`pitch` は段落の行の送り。
 */
export function readPreviewAnchor(box: HTMLElement, pitch: number): ViewAnchor | null {
  try {
    const vertical = isVertical(box);
    const cs = getComputedStyle(box);
    const rect = box.getBoundingClientRect();
    // 先頭の行が来る位置（枠の端から枠線と余白の内側）
    const startEdge = vertical
      ? rect.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight)
      : rect.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop);
    const paras = Array.from(box.querySelectorAll<HTMLElement>("[data-src]"));
    for (const p of paras) {
      const r = p.getBoundingClientRect();
      // 読み始めの端より先まで伸びている最初の段落
      const passed = vertical ? startEdge - r.left : r.bottom - startEdge;
      if (passed <= pitch / 2) continue;
      const into = vertical ? r.right - startEdge : startEdge - r.top;
      return { line: Number(p.dataset.src), k: Math.max(0, Math.round(into / pitch)) };
    }
    const last = paras[paras.length - 1];
    return last ? { line: Number(last.dataset.src), k: 0 } : null;
  } catch {
    return null;
  }
}

/** プレビューを、その所が読み始めの端に来るようにスクロールする。 */
export function applyPreviewAnchor(box: HTMLElement, pitch: number, sources: number[], a: ViewAnchor): void {
  try {
    const vertical = isVertical(box);
    const cs = getComputedStyle(box);
    const paras = Array.from(box.querySelectorAll<HTMLElement>("[data-src]"));
    if (paras.length === 0) return;
    const i = Math.min(paraForLine(sources, a.line), paras.length - 1);
    const p = paras[i];
    // 段落がちょうどその行から始まるときだけ k を使う（詰めて消えた行なら次の段落の頭）
    const k = sources[i] === a.line ? a.k : 0;
    const rect = box.getBoundingClientRect();
    const r = p.getBoundingClientRect();
    const span = Math.max(1, Math.round((vertical ? r.width : r.height) / pitch));
    const kk = Math.min(k, span - 1);
    // 段落の頭の、中身の先頭（余白の内側）からの距離
    const from = vertical
      ? rect.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight) - r.right
      : r.top - (rect.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop));
    setScrollOffset(box, vertical, scrollOffset(box, vertical) + from + kk * pitch);
  } catch {
    // 合わせられなくても読める
  }
}
