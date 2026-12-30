import type { ManuscriptExt } from "./newEpisode";

/** 新しい話の拡張子の記憶。書き方の好みなので、作品ごとではなく一つだけ覚える。既定は .txt。 */
const KEY = "editor.newFileExt";

export function loadNewFileExt(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): ManuscriptExt {
  try {
    return storage?.getItem(KEY) === ".md" ? ".md" : ".txt";
  } catch {
    return ".txt";
  }
}

export function saveNewFileExt(ext: ManuscriptExt, storage: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  try {
    storage?.setItem(KEY, ext);
  } catch {
    // 記憶できなくても、この回は選んだとおりに作る
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
