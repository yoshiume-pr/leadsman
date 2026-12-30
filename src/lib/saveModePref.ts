/**
 * 「自動保存／手動保存」の記憶。作者ごとの好みで、原稿には関係しない。
 *
 * localStorage は private window・サイトデータの消去・ブロックで例外を投げたり
 * 空で返ったりする。読み書きは必ず try/catch に包み、読めなければ既定（自動保存）で
 * 動く。壊れた値も自動保存に倒す：迷ったら書く側に倒すほうが原稿を失いにくい。
 */
import type { SaveMode } from "./saveAction";

export const SAVE_MODE_KEY = "editor.saveMode";

export function loadSaveMode(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): SaveMode {
  try {
    return storage?.getItem(SAVE_MODE_KEY) === "manual" ? "manual" : "auto";
  } catch {
    return "auto";
  }
}

export function saveSaveMode(
  mode: SaveMode,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(SAVE_MODE_KEY, mode);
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
