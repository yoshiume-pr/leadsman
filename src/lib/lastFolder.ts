/**
 * 「前回開いたフォルダ」の記憶（デスクトップ版だけ）。作者ごとの好みで、原稿には関係しない。
 *
 * localStorage は private window・サイトデータの消去・ブロックで例外を投げたり
 * 空で返ったりする。読み書きは必ず try/catch に包み、読めなければ「記憶なし」
 * （＝開始画面から選ぶ）で動く。
 */
import type { Vault } from "./vault";

export const LAST_FOLDER_KEY = "editor.lastFolder";

export function loadLastFolder(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): string | null {
  try {
    const v = storage?.getItem(LAST_FOLDER_KEY);
    return v ? v : null;
  } catch {
    return null;
  }
}

export function saveLastFolder(
  path: string,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(LAST_FOLDER_KEY, path);
  } catch {
    // 記憶できなくても、この画面では開けている
  }
}

export function forgetLastFolder(storage: Pick<Storage, "removeItem"> | undefined = safeStorage()): void {
  try {
    storage?.removeItem(LAST_FOLDER_KEY);
  } catch {
    // 消せなくても、次の起動で開けなければ開始画面に戻るだけ
  }
}

/**
 * 開いた Vault が絶対パスを持つもの（デスクトップ版）なら覚える。ブラウザ版の Vault は
 * 持たない（ハンドルは文字列にならない）ので、何もしない。
 * **原稿が見つかって一覧まで読めた後に呼ぶこと**——間違えて選んだフォルダを覚えると、
 * 次の起動から毎回そこが開く。
 */
export function rememberVault(
  vault: Vault,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  const path = (vault as { rootPath?: unknown }).rootPath;
  if (typeof path === "string" && path !== "") saveLastFolder(path, storage);
}

/** window.localStorage へのアクセサ自体が投げることがある（ブロック時）。 */
function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
