import type { Backups } from "./backup";
import { looksUndecodable } from "./encodingGuard";
import { VaultError, type Vault } from "./vault";
import { L } from "./i18n";

const noBom = (s: string) => (s.startsWith("\uFEFF") ? s.slice(1) : s);

/**
 * 書いて、読み戻して、同じだと確かめる。
 *
 * 上書きは「空にしてから書く」ので、途中で止まると（ディスクが一杯・USB が抜けた・同期ソフトの横取り）
 * 原稿が欠けたまま残る。書き込みが「成功」と返っても欠けていることがあるので、読み戻して比べる。
 * 違っていたら失敗として投げる——呼ぶ側は未保存の本文を持ったままにし、「保存済み」と出さない。
 */
export async function writeVerified(vault: Vault, path: string, raw: string): Promise<void> {
  await vault.write(path, raw);
  let back: string;
  try {
    back = await vault.read(path);
  } catch (cause) {
    throw new VaultError(L("保存したファイルを読み戻せません。保存できたか分からないので、未保存のままにしています", "The saved file could not be read back. It is not certain that it was saved, so it is kept as unsaved."), path, { cause });
  }
  // read は BOM を落として返す
  if (noBom(back) !== noBom(raw)) {
    throw new VaultError(L("保存の途中で止まり、ファイルが欠けています。本文は画面に残っています。もう一度保存するか、「別の名前で保存…」で逃がしてください", "Saving stopped partway and the file is incomplete. Your text is still on the screen. Save again, or keep it with “Save under another name…”."), path);
  }
}

/**
 * 元に戻せない削除（ブラウザ版。ごみ箱が無い）の前に、控えが**読める**ことまで確かめる。
 * 消してよければ null、だめなら理由。
 */
export async function guardPermanentDelete(backups: Backups, vault: Vault, path: string): Promise<string | null> {
  let body: string;
  try {
    body = await vault.read(path);
  } catch {
    return L("中身を読めないので、削除しませんでした（控えを残せません）", "Not deleted, because the file could not be read (no backup can be kept)");
  }
  if (body === "") return null;
  // 化けた文字列を控えにしても戻せない
  if (looksUndecodable(body)) return L("文字コードが UTF-8 ではないので、削除しませんでした（控えを残せず、元に戻せなくなります）。エクスプローラーから消してください", "Not deleted, because the file is not UTF-8 text (no backup can be kept, so it could not be restored). Delete it from File Explorer.");
  try {
    await backups.keep(vault, path, body, "削除の前");
    const latest = (await backups.list(vault, path))[0];
    if (!latest || (await backups.read(vault, path, latest.name)) !== body) throw new Error(L("控えを読み戻せません", "The backup could not be read back"));
  } catch {
    return L("控えを残せなかったので、削除しませんでした", "Not deleted, because a backup could not be kept");
  }
  return null;
}
