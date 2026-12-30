/** 設定の「控えを残す」。既定は残す。読めなければ残す（残さない側に倒すと、戻す手を黙って失う）。 */
export const KEEP_BACKUPS_KEY = "editor.backup.keep";

export function loadKeepBackups(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  try {
    return storage?.getItem(KEEP_BACKUPS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveKeepBackups(keep: boolean, storage: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  try {
    storage?.setItem(KEEP_BACKUPS_KEY, keep ? "on" : "off");
  } catch {
    // 覚えられなくても、この窓では選んだとおりに動く
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
