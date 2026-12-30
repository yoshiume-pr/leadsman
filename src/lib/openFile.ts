import { episodePath } from "./episodeList";
import type { Vault } from "./vault";

/** いま開いているフォルダと話。file が null なら話は開いていない。 */
export interface OpenFile {
  vault: Vault | null;
  dir: string;
  file: string | null;
}

/**
 * 読み込みを待つ間に、別の話や別のフォルダへ移っていないか。移っていたら、届いた本文を画面に当てない。
 * **パスだけで比べない**——「第1話.txt」はどの作品にもあるので、フォルダも同じでなければ別の話。
 */
export function isStillOpen(now: OpenFile, vault: Vault, path: string): boolean {
  return now.vault === vault && now.file !== null && episodePath(now.dir, now.file) === path;
}
