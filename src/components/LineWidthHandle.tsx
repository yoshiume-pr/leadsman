import { useRef, useState, type RefObject } from "react";
import { handleKeyAction } from "../lib/handleKeys";
import { clampChars, pxToChars } from "../lib/lineChars";
import { L } from "../lib/i18n";

/** 動かしたとみなす最小の距離（px）。これ未満はただのクリック（ダブルクリックの前半など）。 */
const DRAG_THRESHOLD_PX = 3;
/** つかむ帯の太さ（px）。 */
const HANDLE_PX = 8;

/**
 * 行幅 可変のとき、紙の「行が終わる側の端」に出るつかみしろ。ドラッグで 1 行の字数を決める。
 * 横書きは右端（縦の帯）、縦書きは下端（横の帯）。
 *
 * **字数で受け渡す。** px ではなく `pxToChars` で字数にして親へ返す。親が上限の寸法
 * （lineCharsCapStyle）にして textarea に効かせるので、字の大きさを変えても同じ字数が保たれる。
 *
 * **長さは「ドラッグ開始時の本文の長さ ＋ 動いた距離 × 係数」で出す。** 横書きの紙は
 * 机の中央に置かれていて、右端を 1px 動かすと紙の幅は 2px 変わる（左端も反対へ動く）。
 * なので係数は横書き 2・縦書き 1（縦書きは上端に寄せたままで、下端が 1:1 で動く）。
 * 紙の位置に頼って「ポインタの位置 − 左端」で測ると、紙が動くたびに値がずれて指に付いてこない。
 *
 * **窓いっぱいを超えたら窓いっぱい（null）にする。** 窓より長い字数を覚えても見た目は
 * 変わらず、あとで窓を広げたときに急に幅が出て驚く。
 *
 * **textarea のフォーカスを奪わない。** 帯は button ではなく div で、pointerdown と mousedown
 * の既定動作（フォーカス移動）を止める。ドラッグ前に編集面にいたなら、終わったあと戻す。
 * ふつうのクリックでも同じ。
 */
export default function LineWidthHandle({
  textareaRef,
  vertical,
  fontPx,
  scrollbarPx,
  chars,
  committed,
  onLive,
  onCommit,
  onReset,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  vertical: boolean;
  fontPx: number;
  scrollbarPx: number;
  /** ドラッグ中に出す字数（null は窓いっぱい）。ドラッグしていなければ undefined。 */
  chars: number | null | undefined;
  /** いま決まっている字数（null は窓いっぱい）。キーボードで動かすときの起点。 */
  committed: number | null;
  /** ドラッグ中の仮の字数。undefined で仮の指定をやめる（ドラッグの終わり・取り消し）。 */
  onLive: (chars: number | null | undefined) => void;
  /** ドラッグが終わったときの字数。null は窓いっぱい。 */
  onCommit: (chars: number | null) => void;
  /** ダブルクリック：窓いっぱいに戻す。 */
  onReset: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const drag = useRef<{
    start: number;
    textLen: number;
    capacityChars: number;
    wasFocused: boolean;
    moved: boolean;
    last: number | null;
  } | null>(null);
  const dragging = chars !== undefined;
  const active = hover || dragging || focused;

  const lengthOf = (el: HTMLElement, padA: string, padB: string, client: number) => {
    const cs = getComputedStyle(el);
    return client - parseFloat(cs.getPropertyValue(padA)) - parseFloat(cs.getPropertyValue(padB));
  };

  /** 窓いっぱいのときの字数。これ以上は「窓いっぱい」と同じ見え方 */
  const capacityOf = (ta: HTMLTextAreaElement) => {
    const desk = ta.parentElement?.parentElement;
    if (!desk) return Infinity;
    const deskLen = vertical
      ? lengthOf(desk, "padding-top", "padding-bottom", desk.clientHeight)
      : lengthOf(desk, "padding-left", "padding-right", desk.clientWidth);
    const cs = getComputedStyle(ta);
    const pad = vertical
      ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
      : parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    // 枠線（2px）と端数よけ（1px）はキャップの式と同じ見積り
    return Math.floor((deskLen - pad - 3 - scrollbarPx) / fontPx);
  };

  // キーボード：Tab で来て矢印キーで 1 字（Shift で 5 字）、Home で窓いっぱい（lib/handleKeys.ts）
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const action = handleKeyAction(e, vertical ? "vertical" : "horizontal", 1, 5);
    if (!action) return;
    e.preventDefault();
    if (action.kind === "reset") {
      onReset();
      return;
    }
    const ta = textareaRef.current;
    if (!ta) return;
    const capacity = capacityOf(ta);
    const from = committed ?? (Number.isFinite(capacity) ? capacity : pxToChars(ta.clientWidth, fontPx));
    const n = clampChars(from + action.delta);
    onCommit(n >= capacity ? null : n);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const ta = textareaRef.current;
    if (!ta) return;
    // フォーカスを textarea から奪わない（mousedown 側の既定動作も下で止める）
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const textLen = vertical
      ? lengthOf(ta, "padding-top", "padding-bottom", ta.clientHeight)
      : lengthOf(ta, "padding-left", "padding-right", ta.clientWidth);
    const capacityChars = capacityOf(ta);
    drag.current = {
      start: vertical ? e.clientY : e.clientX,
      textLen,
      capacityChars,
      wasFocused: document.activeElement === ta,
      moved: false,
      last: null,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = (vertical ? e.clientY : e.clientX) - d.start;
    if (!d.moved && Math.abs(delta) < DRAG_THRESHOLD_PX) return;
    d.moved = true;
    const factor = vertical ? 1 : 2;
    const n = clampChars(pxToChars(d.textLen + factor * delta, fontPx));
    const next = n >= d.capacityChars ? null : n;
    d.last = next;
    onLive(next);
  };

  const finish = (commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    onLive(undefined);
    if (commit && d.moved) onCommit(d.last);
    if (d.wasFocused) textareaRef.current?.focus({ preventScroll: true });
  };

  // ドラッグ中は仮の字数、キーボードで選んでいる間は決まっている字数を出す
  const shown = chars !== undefined ? chars : focused ? committed : undefined;
  const label = shown === undefined ? null : shown === null ? L("窓いっぱい", "Full width") : L(`${shown}字`, `${shown} chars`);

  return (
    <>
      <div
        role="separator"
        aria-orientation={vertical ? "horizontal" : "vertical"}
        aria-label={L("行の長さ（ドラッグか矢印キーで変える。ダブルクリックか Home で窓いっぱい）", "Line length (drag or use the arrow keys; double-click or Home for full width)")}
        aria-valuetext={committed === null ? L("窓いっぱい", "Full width") : L(`1行${committed}字`, `${committed} characters per line`)}
        {...(committed === null ? {} : { "aria-valuenow": committed })}
        title={L("ドラッグか矢印キーで行の長さを変える（ダブルクリックか Home で窓いっぱい）", "Drag or use the arrow keys to change the line length (double-click or Home for full width)")}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => finish(true)}
        onPointerCancel={() => finish(false)}
        onLostPointerCapture={() => finish(false)}
        onMouseDown={(e) => e.preventDefault()}
        onDoubleClick={onReset}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        style={{
          position: "absolute",
          zIndex: 2,
          // 縦のスクロールバー（横書き）／横のスクロールバー（縦書き）に重ならないよう、そのぶん内側へ
          ...(vertical
            ? { left: 0, right: 0, bottom: scrollbarPx + 1, height: HANDLE_PX }
            : { top: 0, bottom: 0, right: scrollbarPx + 1, width: HANDLE_PX }),
          cursor: vertical ? "ns-resize" : "ew-resize",
          touchAction: "none",
          userSelect: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: active ? "rgba(226, 224, 218, .55)" : "transparent",
          transition: "background .12s",
        }}
      >
        {/* 帯の中央を走る細い線と、真ん中のつまみ */}
        <div
          aria-hidden
          style={{
            position: "absolute",
            background: "#e2e0da",
            ...(vertical
              ? { left: 0, right: 0, top: "50%", height: 1 }
              : { top: 0, bottom: 0, left: "50%", width: 1 }),
          }}
        />
        <div
          aria-hidden
          style={{
            position: "relative",
            borderRadius: 2,
            background: active ? "#8d8a82" : "#c4c1b8",
            ...(vertical ? { width: 28, height: 3 } : { width: 3, height: 28 }),
          }}
        />
      </div>
      {label && (
        <div
          aria-live="polite"
          style={{
            position: "absolute",
            zIndex: 3,
            pointerEvents: "none",
            ...(vertical
              ? { left: "50%", bottom: scrollbarPx + HANDLE_PX + 8, transform: "translateX(-50%)" }
              : { top: "50%", right: scrollbarPx + HANDLE_PX + 8, transform: "translateY(-50%)" }),
            padding: "2px 8px",
            font: "0.75rem system-ui, sans-serif",
            color: "#43423e",
            background: "#faf9f7",
            border: "1px solid #e2e0da",
            borderRadius: 4,
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </div>
      )}
    </>
  );
}
