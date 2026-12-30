import { FREE_FORMAT_ID, NAROU_FORMAT_ID, formatOf } from "./pageFormat";

/** 書字方向と判型の記憶。閉じたときと同じ見え方で開くため。まだ記憶が無ければ
 * 横書き・小説家になろうの幅（2026-12-29、著者の頼み）。 */
export const VIEW_KEY = "editor.view";

export interface ViewPref {
  vertical: boolean;
  formatId: string;
}

const DEFAULT_VIEW: ViewPref = { vertical: false, formatId: NAROU_FORMAT_ID };

export function loadView(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): ViewPref {
  try {
    const d = JSON.parse(storage?.getItem(VIEW_KEY) ?? "null") as Partial<ViewPref> | null;
    if (typeof d?.vertical !== "boolean") return DEFAULT_VIEW;
    const vertical = d.vertical;
    const formatId = typeof d.formatId === "string" ? d.formatId : FREE_FORMAT_ID;
    // 知らない id・その向きに無い判型は「指定なし」に倒れる
    return { vertical, formatId: formatOf(formatId, vertical).id };
  } catch {
    return DEFAULT_VIEW;
  }
}

export function saveView(view: ViewPref, storage: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  try {
    storage?.setItem(VIEW_KEY, JSON.stringify(view));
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
