import { SIDEBAR_DEFAULT_PX, clampSidebarWidth } from "./sidebarWidth";

/**
 * 左の欄の幅の記憶。作者ごとの好みで、原稿には関係しない。
 *
 * localStorage は private window・サイトデータの消去・ブロックで例外を投げたり
 * 空で返ったりする。読み書きは必ず try/catch に包み、読めなければ既定の幅で
 * 動く——記憶できないことで画面が使えなくなってはいけない（lineCharsPref.ts と同じ）。
 */

export const SIDEBAR_WIDTH_KEY = "editor.sidebarWidth";

/** 壊れた値（数字以外）は既定に倒す。範囲外の数は範囲に押し込む（上限・下限を後で変えても読める）。 */
export function loadSidebarWidth(
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): number {
  try {
    const raw = storage?.getItem(SIDEBAR_WIDTH_KEY);
    if (raw == null || !/^\d+$/.test(raw)) return SIDEBAR_DEFAULT_PX;
    return clampSidebarWidth(Number(raw));
  } catch {
    return SIDEBAR_DEFAULT_PX;
  }
}

/** 既定の幅に戻したときは記憶を消す（既定を後で変えたとき、戻した人は新しい既定に従う）。 */
export function saveSidebarWidth(
  px: number,
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined = safeStorage()
): void {
  try {
    const w = clampSidebarWidth(px);
    if (w === SIDEBAR_DEFAULT_PX) storage?.removeItem(SIDEBAR_WIDTH_KEY);
    else storage?.setItem(SIDEBAR_WIDTH_KEY, String(w));
  } catch {
    // 記憶できなくても、この画面では選んだとおりに動く
  }
}

/** window.localStorage へのアクセサ自体が投げることがある（ブロック時）。 */
function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
