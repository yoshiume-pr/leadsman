/**
 * この環境のスクロールバーの太さ（px）。Windows の通常のバーは 15〜17px、
 * Mac の重なり型のバーは 0。編集面の 1 行の長さの上限に足す
 * （lib/pageFormat.ts の editorLineCapStyle の注記）。
 *
 * 環境ごとに変わらないので、測るのは最初の 1 回だけ。DOM が無い・測れないときは 0
 * ——バーぶんを足さないだけで、編集は使える（1 字早く折り返すことがある程度）。
 */
let cached: number | undefined;

export function scrollbarThickness(): number {
  if (cached !== undefined) return cached;
  try {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:absolute;visibility:hidden;width:100px;height:100px;overflow:scroll;top:-9999px";
    document.body.appendChild(probe);
    cached = probe.offsetWidth - probe.clientWidth;
    probe.remove();
  } catch {
    cached = 0;
  }
  return cached;
}
