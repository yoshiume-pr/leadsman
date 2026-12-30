import { useRef, useState } from "react";
import { handleKeyAction } from "../lib/handleKeys";
import { SIDEBAR_MAX_PX, SIDEBAR_MIN_PX, clampSidebarWidth, draggedSidebarWidth } from "../lib/sidebarWidth";
import { L } from "../lib/i18n";

/** 動かしたとみなす最小の距離（px）。これ未満はただのクリック（ダブルクリックの前半など）。 */
const DRAG_THRESHOLD_PX = 3;

/**
 * 左の欄と書く面のあいだの仕切り。ドラッグで左の欄の幅を決める。
 * 作りは LineWidthHandle と同じ（細い線＋つまみ、触れると濃くなる、ダブルクリックで元に戻す）。
 *
 * **幅は px で受け渡す。** ドラッグ中は動くたびに onChange（画面に出すだけ）、終わったとき一度だけ
 * onCommit（記憶する）。動かさずに離したときは何も記憶しない。
 *
 * **textarea のフォーカスを奪わない。** 仕切りは button ではなく div で、pointerdown と mousedown
 * の既定動作（フォーカス移動・文字選択）を止める。ドラッグ前に編集面にいたなら、終わったあと戻す。
 */
export default function SidebarSplitter({
  width,
  onChange,
  onCommit,
  onReset,
  restoreFocusRef,
}: {
  /** いまの左の欄の幅（px）。 */
  width: number;
  /** ドラッグ中の幅。 */
  onChange: (px: number) => void;
  /** ドラッグが終わったときの幅。 */
  onCommit: (px: number) => void;
  /** ダブルクリック：既定の幅に戻す。 */
  onReset: () => void;
  /** ドラッグ前に編集面にいたら、終わったあとここへ焦点を戻す。 */
  restoreFocusRef: { current: HTMLElement | null };
}) {
  const [hover, setHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [focused, setFocused] = useState(false);
  const drag = useRef<{
    startX: number;
    startWidth: number;
    wasFocused: boolean;
    moved: boolean;
    last: number;
  } | null>(null);
  const active = hover || dragging || focused;

  // キーボード：Tab で来て ←→ で 16px（Shift で 64px）、Home で元の幅（lib/handleKeys.ts）
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const action = handleKeyAction(e, "horizontal", 16, 64);
    if (!action) return;
    e.preventDefault();
    if (action.kind === "reset") {
      onReset();
      return;
    }
    const next = clampSidebarWidth(width + action.delta);
    onChange(next);
    onCommit(next);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // フォーカスを textarea から奪わない（mousedown 側の既定動作も下で止める）
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      startX: e.clientX,
      startWidth: width,
      wasFocused: document.activeElement === restoreFocusRef.current,
      moved: false,
      last: width,
    };
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.startX) < DRAG_THRESHOLD_PX) return;
    d.moved = true;
    d.last = draggedSidebarWidth(d.startWidth, d.startX, e.clientX);
    onChange(d.last);
  };

  const finish = (commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    setDragging(false);
    if (d.moved) {
      // 取り消し（pointercancel など）は、つかむ前の幅へ戻す
      if (commit) onCommit(d.last);
      else onChange(d.startWidth);
    }
    if (d.wasFocused) restoreFocusRef.current?.focus({ preventScroll: true });
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_MIN_PX}
      aria-valuemax={SIDEBAR_MAX_PX}
      aria-valuetext={L(`${width}ピクセル`, `${width} pixels`)}
      aria-label={L("左の欄の幅（ドラッグか矢印キーで変える。ダブルクリックか Home で元の幅）", "Width of the left column (drag or use the arrow keys; double-click or Home resets)")}
      title={L("ドラッグか矢印キーで左の欄の幅を変える（ダブルクリックか Home で元の幅）", "Drag or use the arrow keys to change the width of the left column (double-click or Home resets)")}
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
        position: "relative",
        cursor: "col-resize",
        touchAction: "none",
        userSelect: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: active ? "rgba(226, 224, 218, .55)" : "transparent",
        transition: "background .12s",
      }}
    >
      {/* 中央を走る細い線と、真ん中のつまみ */}
      <div
        aria-hidden
        style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: 1, background: "#e2e0da" }}
      />
      <div
        aria-hidden
        style={{
          position: "relative", width: 3, height: 28, borderRadius: 2,
          background: active ? "#8d8a82" : "#c4c1b8",
        }}
      />
    </div>
  );
}
