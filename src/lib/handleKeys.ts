/**
 * つかみしろ（左の欄の幅・行の長さ）をキーボードで動かすときのキーの読み方。
 * マウスでつかめない人も同じことができるように（2026-11-03 作者：障害のある人にも使いやすく）。
 *
 * 矢印キーで一段、Shift を足すと大きく一段、Home で元に戻す（ダブルクリックと同じ）。
 * 縦書きの行の長さは上下に伸びるので、↓で長く・↑で短く。横に伸びるものは →で長く・←で短く。
 */
export type HandleKeyAction = { kind: "step"; delta: number } | { kind: "reset" } | null;

export function handleKeyAction(
  e: { key: string; shiftKey: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean },
  axis: "horizontal" | "vertical",
  step: number,
  bigStep: number
): HandleKeyAction {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.key === "Home") return { kind: "reset" };
  const grow = axis === "horizontal" ? "ArrowRight" : "ArrowDown";
  const shrink = axis === "horizontal" ? "ArrowLeft" : "ArrowUp";
  const size = e.shiftKey ? bigStep : step;
  if (e.key === grow) return { kind: "step", delta: size };
  if (e.key === shrink) return { kind: "step", delta: -size };
  return null;
}
