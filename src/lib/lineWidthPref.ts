/**
 * 編集面の「行幅 固定／可変」の記憶。作者ごとの好みで、原稿には関係しない。
 *
 * localStorage は private window・サイトデータの消去・ブロックで例外を投げたり
 * 空で返ったりする。読み書きは必ず try/catch に包み、読めなければ既定（固定）で
 * 動く——記憶できないことで編集面が使えなくなってはいけない。
 */

export const LINE_WIDTH_KEY = "editor.lineWidth";

/** true が固定（既定）。保存値が壊れていても固定に倒す。 */
export function loadLineFixed(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  try {
    return storage?.getItem(LINE_WIDTH_KEY) !== "variable";
  } catch {
    return true;
  }
}

export function saveLineFixed(
  fixed: boolean,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(LINE_WIDTH_KEY, fixed ? "fixed" : "variable");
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
