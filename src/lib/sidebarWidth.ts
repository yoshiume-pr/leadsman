/**
 * 左の欄（フォルダの階層＋ファイルの一覧）の幅。画面を持たない関数だけ。
 *
 * 一覧には長いファイル名が並び、200px では切れる作者もいれば、狭くして書く面を広く
 * したい作者もいる。そこで境目をつかんで変えられるようにする（LineWidthHandle と同じ作り）。
 */

export const SIDEBAR_DEFAULT_PX = 200;
/** これより狭いと「更新」ボタンやフォルダ名が潰れて読めない。 */
export const SIDEBAR_MIN_PX = 140;
/** これより広いと書く面が窓に収まらなくなる。 */
export const SIDEBAR_MAX_PX = 600;

/** 範囲に押し込んで整数にする。数でない値（NaN・Infinity）は既定に倒す。 */
export function clampSidebarWidth(px: number): number {
  if (!Number.isFinite(px)) return SIDEBAR_DEFAULT_PX;
  return Math.min(SIDEBAR_MAX_PX, Math.max(SIDEBAR_MIN_PX, Math.round(px)));
}

/**
 * ドラッグ中の幅。**つかんだ時点の幅 ＋ 動いた距離**で出す。ポインタの絶対位置から
 * 引くと、窓の余白や帯の中のつかんだ位置の分だけ、つかんだ瞬間に幅が跳ねる。
 */
export function draggedSidebarWidth(startWidth: number, startX: number, x: number): number {
  return clampSidebarWidth(startWidth + (x - startX));
}
