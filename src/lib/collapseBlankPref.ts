/**
 * プレビューの「空行 詰める／そのまま」の記憶。作者の好みで、原稿には関係しない
 * （ファイルの空行は変えない。lib/previewLines.ts）。
 *
 * 既定は「そのまま」——今までのプレビューの見え方を、断りなく変えないため。
 * 読み書きは pageBreaksPref.ts と同じく try/catch に包み、読めなければ既定で動く。
 */
export const COLLAPSE_BLANK_KEY = "editor.preview.blankLines";

export function loadCollapseBlank(
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): boolean {
  try {
    return storage?.getItem(COLLAPSE_BLANK_KEY) === "collapse";
  } catch {
    return false;
  }
}

export function saveCollapseBlank(
  collapse: boolean,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(COLLAPSE_BLANK_KEY, collapse ? "collapse" : "keep");
  } catch {
    // 記憶できなくても、この画面では選んだとおりに動く
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
