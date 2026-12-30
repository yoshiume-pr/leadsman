/**
 * 「前回開いていたフォルダ」の記憶（フォルダの階層の中のどこか）。Vault（原稿の根）ごと。
 * 作者ごとの好みで、原稿には関係しない。
 *
 * キーは Vault の名前（フォルダ名）。ブラウザ版はハンドルを文字列にできず、根の絶対パスを
 * 持たないので、同名の別フォルダでは前回の場所が混ざりうる。混ざっても**残っているときだけ**
 * 使うので、外れたら既定の開き方に戻るだけで害はない。
 *
 * localStorage は private window・サイトデータの消去・ブロックで例外を投げたり
 * 空で返ったりする。読み書きは必ず try/catch に包み、読めなければ「記憶なし」で動く。
 */
const PREFIX = "editor.lastDir:";

export const lastDirKey = (vaultName: string) => `${PREFIX}${vaultName}`;

/** 記憶した相対パス。"" は根を指す（記憶なしとは別）。記憶なしは null。 */
export function loadLastDir(
  vaultName: string,
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): string | null {
  try {
    return storage?.getItem(lastDirKey(vaultName)) ?? null;
  } catch {
    return null;
  }
}

export function saveLastDir(
  vaultName: string,
  dir: string,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(lastDirKey(vaultName), dir);
  } catch {
    // 記憶できなくても、この画面では開けている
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
