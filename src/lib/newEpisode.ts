import { episodePath, type EpisodeList } from "./episodeList";
import { detectEol, type Eol } from "./lineEndings";
import type { Vault } from "./vault";
import { isEnglishNumbered } from "./episodeNo";
import { getLang, L } from "./i18n";

/**
 * 「＋ 新しい話」の部品（画面を持たない関数だけ）。
 *
 * 作るファイルの名前は作者の既存ファイルに合わせる。一覧の並びも話数の読み取りも
 * ファイル名が頼りなので、ここで形を外すと自分で作った話が一覧で迷子になる。
 */

/** 新しい話の拡張子。中身はどちらも同じ、ただの文字のファイル（UTF-8）。 */
export type ManuscriptExt = ".txt" | ".md";

/** 話数の上限。作者の最長の連載でも桁が足りる値。1e21 のような巨大な数や、ファイル名が異様に長くなる入力を断る。 */
export const MAX_EPISODE_NO = 9999;

/** タイトルの上限。ファイル名が長すぎると OneDrive の同期や Windows のパス長で詰まる。 */
export const MAX_TITLE_LENGTH = 60;

// Windows がファイル名に許さない文字と制御文字。macOS / Linux で作れても、
// 原稿は OneDrive 越しに Windows と共有されるので、厳しい方に合わせる。
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f\u007f]/;

/**
 * 作成の結果。失敗のうち**入力欄のそばで直せるもの**（作る直前に分かった重複、
 * 保存中で待ってほしい、など）は reason に入れる——フォームが開いたまま残り、
 * 作者がその場で読める。reason の無い失敗は、理由をステータスバーに出し済み。
 */
export type CreateResult = { ok: true } | { ok: false; reason?: string };

/** 次の話数。**件数ではなく最大の話数**に 1 足す（解説回や欠番があっても番号がずれない）。 */
export function nextEpisodeNo(list: EpisodeList): number {
  let max = 0;
  for (const e of list.numbered) {
    // numbered は話数ありだけだが、型には null が残る
    if (e.episodeNo !== null && e.episodeNo > max) max = e.episodeNo;
  }
  return max + 1;
}

/** 話数つきの名前の形。ja は「第01話_題」、en は「Chapter 01_題」。 */
export type NamingStyle = "ja" | "en";

/**
 * 新しい話の名前の形。フォルダに話数つきの原稿があればその形に合わせ、無ければ画面の言葉に合わせる
 * （一つの作品の中で「第1話」と「Chapter 2」を混ぜない）。
 */
export function namingStyle(list: EpisodeList): NamingStyle {
  for (const e of list.numbered) {
    if (/^第.+話/.test(e.fileName)) return "ja";
    if (isEnglishNumbered(e.fileName)) return "en";
  }
  return getLang();
}

/**
 * 第01話_雨.txt / 第145話_霧.txt。**1〜9 だけ 2 桁に揃え、10 以上は桁を足さない**
 * ——作者の既存ファイルがその形で、揃えると「第010話」のような別物になる。
 */
export function newEpisodeFileName(no: number, title: string, ext: ManuscriptExt = ".txt", style: NamingStyle = "ja"): string {
  const n = no < 10 ? String(no).padStart(2, "0") : String(no);
  const t = title.trim();
  const head = style === "en" ? `Chapter ${n}` : `第${n}話`;
  return t === "" ? `${head}${ext}` : `${head}_${t}${ext}`;
}

/** 作ってよければ null。だめなら、そのまま画面に出せる日本語の理由。 */
export function validateNewEpisode(
  no: number,
  title: string,
  list: EpisodeList
): string | null {
  if (!Number.isInteger(no) || no < 1 || no > MAX_EPISODE_NO) {
    return L(`話数は 1 以上 ${MAX_EPISODE_NO} 以下の整数にしてください`, `The chapter number must be a whole number from 1 to ${MAX_EPISODE_NO}`);
  }

  // 同じ話数を二つ作ると、一覧で両方が並んで作者が取り違える。先に断る。
  const dup = list.numbered.find((e) => e.episodeNo === no);
  if (dup) return L(`第${no}話は既にあります（${dup.fileName}）`, `Chapter ${no} already exists (${dup.fileName})`);

  return titleProblem(title.trim());
}

// Windows が装置の名前として取ってあるもの。拡張子が付いていても使えないことがある
// （Windows 10 では NUL.txt に書いた字がどこにも残らない）
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;

/** 題の形の問題（使えない文字・長さ）。話数つき・話数なしで同じ規則を使う。 */
function titleProblem(t: string): string | null {
  if (FORBIDDEN.test(t)) {
    return L("タイトルに使えない文字があります（\\ / : * ? \" < > | と制御文字）", "The title contains characters that cannot be used (\\ / : * ? \" < > | and control characters)");
  }
  if (t.length > MAX_TITLE_LENGTH) {
    return L(`タイトルは ${MAX_TITLE_LENGTH} 文字までにしてください`, `The title can be up to ${MAX_TITLE_LENGTH} characters`);
  }
  return null;
}

/**
 * 話数なしのファイル名：`メモ.txt`。メモや解説のように、話の並びに入れないファイルを
 * 気軽に作るための形。題がそのままファイル名になる。
 */
export function plainFileName(title: string, ext: ManuscriptExt = ".txt"): string {
  return `${title.trim()}${ext}`;
}

/**
 * 話数なしで作ってよければ null。だめなら、そのまま画面に出せる日本語の理由。
 * 題は必須（空だと `.txt` という名前のファイルになる）。
 *
 * existingNames は**いま開いているフォルダのファイル名**（話数つき・なしの両方）。
 * Windows と macOS の標準は大文字小文字を区別しないので、`Memo.txt` があれば `memo.txt` も断る
 * ——通すと OneDrive 越しの別の端末で、同じファイルへの上書きになりうる。
 */
export function validatePlainFile(
  title: string,
  existingNames: readonly string[],
  ext: ManuscriptExt = ".txt"
): string | null {
  const t = title.trim();
  if (t === "") return L("タイトルを入れてください（ファイル名になります）", "Enter a title (it becomes the file name)");
  const invalid = titleProblem(t);
  if (invalid !== null) return invalid;
  if (RESERVED.test(t)) return L("この名前は Windows が使っているので付けられません", "This name is reserved by Windows");
  if (/^\./.test(t)) return L("名前の始まりにピリオドは使えません", "A name cannot start with a period");

  const lower = plainFileName(t, ext).toLowerCase();
  const dup = existingNames.find((n) => n.toLowerCase() === lower);
  if (dup) return L(`${dup} は既にあります`, `${dup} already exists`);
  return null;
}

/**
 * 新しいフォルダ（作品・章）の名前が使えれば null。だめなら画面に出せる理由。
 * existing は同じ場所にあるフォルダの名前（分からなければ空でよい。作るときにもう一度確かめる）。
 */
export function validateFolderName(name: string, existing: readonly string[] = []): string | null {
  const t = name.trim();
  if (t === "") return L("名前を入れてください", "Enter a name");
  if (FORBIDDEN.test(t)) return L("名前に使えない文字があります（\\ / : * ? \" < > | と制御文字）", "The name contains characters that cannot be used (\\ / : * ? \" < > | and control characters)");
  if (/^\./.test(t)) return L("名前の始まりにピリオドは使えません", "A name cannot start with a period");
  if (/\.$/.test(t)) return L("名前の終わりにピリオドは使えません", "A name cannot end with a period");
  if (RESERVED.test(t) || t.toLowerCase() === "node_modules") return L("この名前は使えません", "This name cannot be used");
  if (t.length > MAX_TITLE_LENGTH) return L(`名前は ${MAX_TITLE_LENGTH} 文字までにしてください`, `The name can be up to ${MAX_TITLE_LENGTH} characters`);
  const dup = existing.find((n) => n.toLowerCase() === t.toLowerCase());
  return dup ? L(`${dup} は既にあります`, `${dup} already exists`) : null;
}

/** 「第01話_霧.txt」を「第01話_霧」と「.txt」に分ける。 */
export function splitExt(fileName: string): [string, string] {
  const dot = fileName.lastIndexOf(".");
  return dot <= 0 ? [fileName, ""] : [fileName.slice(0, dot), fileName.slice(dot)];
}

/** 改名後の名前の上限（拡張子を除く）。「第9999話_」と題の上限を合わせても足りる長さ。 */
export const MAX_STEM_LENGTH = MAX_TITLE_LENGTH + 10;

/**
 * 名前を変えてよければ null。だめなら画面に出せる理由。stem は拡張子を除いた新しい名前、
 * ext は新しい拡張子（省けば元のまま）。
 * existing はいまのフォルダのファイル名（自分も含んでよい）。
 */
export function validateRename(
  oldName: string,
  stem: string,
  existing: readonly string[],
  ext: string = splitExt(oldName)[1]
): string | null {
  const t = stem.trim();
  if (t === "") return L("名前を入れてください", "Enter a name");
  if (FORBIDDEN.test(t)) return L("名前に使えない文字があります（\\ / : * ? \" < > | と制御文字）", "The name contains characters that cannot be used (\\ / : * ? \" < > | and control characters)");
  if (/[. ]$/.test(t)) return L("名前の終わりにピリオドは使えません", "A name cannot end with a period");
  if (RESERVED.test(t)) return L("この名前は Windows が使っているので付けられません", "This name is reserved by Windows");
  if (t.length > MAX_STEM_LENGTH) return L(`名前は ${MAX_STEM_LENGTH} 文字までにしてください`, `The name can be up to ${MAX_STEM_LENGTH} characters`);
  const next = (t + ext).toLowerCase();
  const dup = existing.find((n) => n !== oldName && n.toLowerCase() === next);
  return dup ? L(`${dup} は既にあります`, `${dup} already exists`) : null;
}

/**
 * 新しいファイルの改行。作者の原稿は全ファイル CRLF だが、空のファイルは
 * detectEol("") が LF を返すので、何もしないと最初の保存が LF で書かれて
 * 差分がファイル全体になる。一番新しい話の改行に合わせる。
 *
 * 読めない・改行がまだ無い（空や一行だけ）ときは判定できないので CRLF に倒す。
 * 「LF だと思い込む」より「作者の標準に寄せる」ほうが安い。
 */
export async function eolForNewEpisode(
  vault: Vault,
  dir: string,
  list: EpisodeList
): Promise<Eol> {
  const latest = list.numbered[list.numbered.length - 1];
  if (!latest) return "\r\n";
  try {
    const body = await vault.read(episodePath(dir, latest.fileName));
    return body.includes("\n") ? detectEol(body) : "\r\n";
  } catch {
    return "\r\n";
  }
}
