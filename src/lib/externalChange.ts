import { L } from "./i18n";

/**
 * 開いている話が**アプリの外で書き換えられた**ときの判断（Claude Code が書いた・OneDrive が
 * 別の PC の版を持ってきた、など）。画面（App）は React なので、試せる部分をここに切り出す。
 *
 * 守りたいのは一つ：**外の版を、気づかないまま自分の版で上書きしない。**
 * 自動保存は人の知らないところで書くので、書く直前に必ず確かめる。
 */

/** 読み込み・保存したときのファイルの目印。更新時刻と大きさ。 */
export interface FileMark {
  mtimeMs: number;
  size: number;
}

/**
 * - none: 変わっていない（何もしない）
 * - reload: 変わっていて、こちらに未保存の手入れが無い → 読み直してよい
 * - conflict: 変わっていて、こちらにも未保存の手入れがある → どちらも黙って捨てない
 */
export type ExternalChange = "none" | "reload" | "conflict";

/**
 * 外で変わったか、変わったらどうするか。
 *
 * - 更新時刻は**厳密な不一致**で見る（許容幅を設けない）。OneDrive も NTFS もミリ秒まで保つので、
 *   幅を取ると、すぐ後に書かれた外の変更を見逃す。
 * - 更新時刻が違えば、大きさが同じでも変わったとみなす（同じ長さの別の中身はありうる）。
 *   逆に更新時刻が同じで大きさだけ違う場合も変わったとみなす（時刻の粒度が粗い環境の保険）。
 * - 読み込んだ時の目印が無い（取れなかった）ときは判断できない。none にして、書き込みを止めない。
 *   止めると、stat が使えない環境で一切保存できなくなる。
 */
export function decideExternalChange(input: {
  loaded: FileMark | null;
  disk: FileMark;
  hasUnsavedEdits: boolean;
}): ExternalChange {
  const { loaded, disk, hasUnsavedEdits } = input;
  if (loaded === null) return "none";
  const changed = loaded.mtimeMs !== disk.mtimeMs || loaded.size !== disk.size;
  if (!changed) return "none";
  return hasUnsavedEdits ? "conflict" : "reload";
}

/**
 * 更新時刻や大きさが変わっていたとき、**中身（バイト）まで本当に変わったか**で振り分ける。
 *
 * OneDrive などの同期ツールは、中身を変えずに更新時刻だけ書き換えることがある。
 * 時刻の不一致だけで衝突にすると、手入れの最中の作者に「外で変更あり（保存停止中）」が
 * 誤って出て、保存まで止まる。そこで、最後に読んだ・書いた本文（lastDiskText）と
 * ディスクの本文が一字も違わなければ「変わっていない」とみなす。
 *
 * - 比べるのは**生の本文どうし**（読んだままの、または書いたとおりの改行）。LF に揃えた
 *   画面の本文と CRLF のディスクを比べると、CRLF の原稿が毎回「変わった」になる。
 * - lastDiskText が無い（覚えていない）ときは、同じとは言えないので変わったとみなす。
 *   誤って「変わっていない」とすると、外の版を黙って上書きしうる。誤って「変わった」なら
 *   確認が一つ増えるだけで済む。
 */
export function classifyDiskText(input: {
  diskText: string;
  lastDiskText: string | null;
  hasUnsavedEdits: boolean;
}): ExternalChange {
  const { diskText, lastDiskText, hasUnsavedEdits } = input;
  if (lastDiskText !== null && diskText === lastDiskText) return "none";
  return hasUnsavedEdits ? "conflict" : "reload";
}

/** 衝突したときに状態欄へ出す文。保存を止めていることを言う。 */
export const CONFLICT_MESSAGE = () => L("このファイルは外で変更されました。保存を止めています", "This file was changed outside the app. Saving is on hold.");

/** 衝突したまま窓を閉じようとしたときの確認の文（閉じる側が「保存せずに閉じる」）。 */
export const CONFLICT_CLOSE_MESSAGE =
  () => L("外で変更されたファイルに未保存の本文があります。保存せずに閉じますか？", "There is unsaved text in a file that was changed outside the app. Close without saving?");

/** 開いている話が一覧から消えたときの文。本文は画面に残してある。 */
const VANISHED: [string, string] = [
  "開いている話がフォルダから無くなりました（改名か削除）。本文は画面に残しています",
  "The open chapter is no longer in the folder (renamed or deleted). Its text is still on the screen.",
];
export const VANISHED_MESSAGE = () => L(...VANISHED);
/** 出したあとで画面の言葉を替えていても、この文だと分かるように両方と比べる。 */
export const isVanishedMessage = (m: string | undefined) => m !== undefined && VANISHED.includes(m);

function hhmm(at: Date): string {
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

/** 手入れが無いので自動で読み直したときの一言。 */
export function externalReloadNote(at: Date): string {
  return L(`外で更新されたので読み直しました（${hhmm(at)}）`, `Changed outside the app, so it was reloaded (${hhmm(at)})`);
}

/** 衝突で「外の版を読み直す」を選んだあとの一言。 */
export function externalTakenNote(at: Date): string {
  return L(`外の版を読み直しました（${hhmm(at)}）`, `Loaded the outside version (${hhmm(at)})`);
}

/** 読み直しで本文が差し替わったあと、キャレットを元の位置に近いところへ戻す（新しい本文の長さに収める）。 */
export function clampCaret(pos: number, length: number): number {
  if (!Number.isFinite(pos) || pos < 0) return 0;
  return Math.min(Math.floor(pos), length);
}
