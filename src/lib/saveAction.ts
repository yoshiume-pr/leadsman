import { L } from "./i18n";

/**
 * 「保存」ボタンまわりの純粋な判断。画面（App）は React なのでここでは試せない。
 * 試せる形で切り出しておく。
 */

/**
 * conflict: 開いている話が外で書き換えられ、こちらにも未保存の手入れがある。
 * 未保存の本文は残したまま、書き込みを止めている（lib/externalChange.ts）。
 */
export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

/**
 * 保存ボタンを押せるか。
 *
 * - 何も開いていなければ保存する先が無い。
 * - saved は押しても書くものが無い。saving は二重に書き始めない。
 * - dirty と error は押せる。error は未保存分を ref に残してあるので、
 *   押せば再試行になる（自動保存の再試行はタイマー任せで、いつ来るか分からない）。
 * - conflict も押せる：押しても書かない（save が止める）が、「保存を止めています」の理由を
 *   もう一度見せる。無反応にすると、押したのに何も起きない壊れ方に見える。
 */
export function canSaveNow(state: SaveState, current: string | null): boolean {
  if (current === null) return false;
  return state === "dirty" || state === "error" || state === "conflict";
}

/**
 * 手で保存できたときに状態欄へ出す一言。自動保存では出さない
 * （打鍵のたびに文言が動くと気が散る）。押した人にだけ「書けた」と返す。
 * 時刻は端末のローカル時刻の HH:MM。
 */
export function savedNote(at: Date): string {
  const hh = String(at.getHours()).padStart(2, "0");
  const mm = String(at.getMinutes()).padStart(2, "0");
  return L(`保存しました（${hh}:${mm}）`, `Saved (${hh}:${mm})`);
}

/**
 * 保存の進め方。auto は手が止まって 1.5 秒で自動で書く（既定）。
 * manual は作者が 保存 / Ctrl+S を押したときだけ書く。
 * どちらでも、話・フォルダを替える前と窓を閉じる前の保存・引き止めは変わらない
 * （モードで原稿を捨てる道を作らない）。
 */
export type SaveMode = "auto" | "manual";

/**
 * 自動保存のタイマーを張ってよいか。
 * 手動保存では張らない：未保存のまま待つのが作者の選んだ動作で、勝手に書くと選択に反する。
 * dirty 以外（saving・error・conflict）で張らないのは従来どおり。
 * conflict で張ると、止めている保存を 1.5 秒ごとに試し続ける。
 */
export function shouldArmAutosave(state: SaveState, mode: SaveMode): boolean {
  return mode === "auto" && state === "dirty";
}

const STATE_LABEL: Record<SaveState, string> = {
  get saved() { return L("保存済み", "Saved"); },
  get dirty() { return L("未保存", "Unsaved"); },
  get saving() { return L("保存中", "Saving"); },
  get error() { return L("保存できませんでした", "Could not save"); },
  get conflict() { return L("外で変更あり（保存停止中）", "Changed outside (saving on hold)"); },
};

/**
 * 状態欄の文言。手動保存で未保存のときだけ「Ctrl+S」を添える：
 * 何もしなくても書かれる自動保存と違い、押さない限り書かれないと分かるようにする。
 */
export function saveStateLabel(state: SaveState, mode: SaveMode): string {
  if (state === "dirty" && mode === "manual") return L("未保存（Ctrl+S で保存）", "Unsaved (Ctrl+S to save)");
  return STATE_LABEL[state];
}
