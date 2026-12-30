/**
 * 編集面の「ページ 区切る／つなげる」の記憶。作者ごとの好みで、原稿には関係しない。
 *
 * **書字方向ごとに別に覚える。** 既定は縦書きが区切る、横書きがつなげる（2026-11-01、
 * 作者決定）。白い帯が横に続いて読みにくいのは縦書きの話で、横書きの帯は困っていない。
 * 「メモ帳の気軽さ」で入ってきた人が最初に見る横書きは、机も継ぎ目も無い素の紙にする。
 *
 * lineWidthPref.ts と同じ作り。localStorage は private window・サイトデータの消去・
 * ブロックで例外を投げたり空で返ったりする。読み書きは必ず try/catch に包み、読めなければ
 * 既定で動く——記憶できないことで編集面が使えなくなってはいけない。
 */

/** 書字方向ごとの鍵。 */
export const PAGE_BREAKS_KEY_VERTICAL = "editor.pageBreaks.vertical";
export const PAGE_BREAKS_KEY_HORIZONTAL = "editor.pageBreaks.horizontal";
/** 方向を分ける前の鍵（2026-10-14〜10-31）。縦書きの記憶として読み替える。 */
export const PAGE_BREAKS_KEY_LEGACY = "editor.pageBreaks";

export function pageBreaksKey(vertical: boolean): string {
  return vertical ? PAGE_BREAKS_KEY_VERTICAL : PAGE_BREAKS_KEY_HORIZONTAL;
}

/** 既定。縦書きは区切る、横書きはつなげる。 */
export function defaultPageBreaks(vertical: boolean): boolean {
  return vertical;
}

function parse(value: string | null): boolean | null {
  if (value === "break") return true;
  if (value === "joined") return false;
  return null;
}

/**
 * その書字方向の記憶。保存値が無い・壊れているときは既定に倒す。
 * 縦書きだけは、方向を分ける前の鍵も見る（それまでの作者の選択を失わないため）。
 */
export function loadPageBreaks(
  vertical: boolean,
  storage: Pick<Storage, "getItem"> | undefined = safeStorage()
): boolean {
  try {
    const own = parse(storage?.getItem(pageBreaksKey(vertical)) ?? null);
    if (own !== null) return own;
    if (vertical) {
      const legacy = parse(storage?.getItem(PAGE_BREAKS_KEY_LEGACY) ?? null);
      if (legacy !== null) return legacy;
    }
    return defaultPageBreaks(vertical);
  } catch {
    return defaultPageBreaks(vertical);
  }
}

export function savePageBreaks(
  vertical: boolean,
  breaks: boolean,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(pageBreaksKey(vertical), breaks ? "break" : "joined");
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
