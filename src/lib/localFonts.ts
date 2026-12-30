import { isTauri } from "./tauriVault";
import { L } from "./i18n";

/**
 * パソコンに入っているフォントの一覧。フォントそのものは読まず、名前だけを使う
 * （配らないので、フォントの使用条件に触れない。別の PC に無ければ明朝に落ちる）。
 *
 * デスクトップ版は Windows に尋ねる自前のコマンド（src-tauri/src/fonts.rs）。日本語の字を
 * 持つものだけが返る。ブラウザ版は Local Font Access API（Chrome / Edge）。押した操作の中で
 * しか呼べず、初回はブラウザが許可を訊く。日本語の字があるかは分からないので、全部出す。
 */
export interface LocalFont {
  /** CSS の font-family に書く名前 */
  family: string;
  /** 画面に出す名前 */
  label: string;
}

type QueryLocalFonts = () => Promise<{ family: string }[]>;
const browserQuery = (): QueryLocalFonts | undefined =>
  (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;

export function canListFonts(): boolean {
  return isTauri() || browserQuery() !== undefined;
}

/** 同じ名前をまとめ、五十音順に並べる。縦書き専用の別名（@ で始まる）は除く。 */
export function tidyFonts(fonts: readonly LocalFont[]): LocalFont[] {
  const byFamily = new Map<string, LocalFont>();
  for (const f of fonts) {
    if (f.family.trim() !== "" && !f.family.startsWith("@") && !byFamily.has(f.family)) byFamily.set(f.family, f);
  }
  return [...byFamily.values()].sort((a, b) => a.label.localeCompare(b.label, "ja"));
}

export async function listFonts(): Promise<LocalFont[]> {
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return tidyFonts(await invoke<LocalFont[]>("list_fonts"));
  }
  const query = browserQuery();
  if (!query) throw new Error(L("このブラウザでは一覧を出せません", "This browser cannot list fonts"));
  const all = tidyFonts((await query.call(globalThis)).map(({ family }) => ({ family, label: family })));
  // 許可を断ると、例外ではなく空で返ることがある
  if (all.length === 0) throw new Error(L("フォントを読む許可がありません", "No permission to read fonts"));
  return all;
}
