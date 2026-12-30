import { parseEpisodeFileName, parseLooseNo, type EpisodeFile } from "./episodeNo";
import type { Vault } from "./vault";

/**
 * 一覧の組み立て（設計書 5節・6節）。
 *
 * **話数のないファイルを捨てない。** 解説回は作者が書いた正規のファイルで、
 * 一覧から消すと「開けないファイル」が生まれる。別枠に分けて必ず出す。
 */

export interface EpisodeList {
  /** 話数の順。 */
  numbered: EpisodeFile[];
  /** 話数が読めなかったもの。ファイル名の順。 */
  unnumbered: EpisodeFile[];
}

/** 既定のフォルダ。無ければ空の一覧になる。 */
export const EPISODES_DIR = "episodes";

/** 原稿として開く拡張子（.txt と .md、大文字小文字は問わない）。新しい話をどちらで作るかは作者が選ぶ（lib/newFileExt.ts）。 */
const MANUSCRIPT_EXT = /\.(?:txt|md)$/i;

export function isManuscriptFile(name: string): boolean {
  return MANUSCRIPT_EXT.test(name);
}

/** 数字は数として比べる（1、2、10）。 */
const byName = (a: EpisodeFile, b: EpisodeFile) => a.fileName.localeCompare(b.fileName, "ja", { numeric: true });

export function buildEpisodeList(fileNames: string[]): EpisodeList {
  const files = fileNames
    .filter(isManuscriptFile)
    .map(parseEpisodeFileName);
  // 「第N話」「パートN」が一つも無いフォルダだけ、第N章・先頭の数字を並びの番号として読む。
  // 混ぜると、「01_設定.txt」のような覚書が話の列と Word の「全部」に黙って入る
  const loose = !files.some((f) => f.episodeNo !== null && f.episodeNo > 0);
  const entries = loose
    ? files.map((f) => (f.episodeNo === null ? { ...f, episodeNo: parseLooseNo(f.fileName) } : f))
    : files;

  const numbered = entries
    .filter((f): f is EpisodeFile & { episodeNo: number } => f.episodeNo !== null)
    // 同じ話数が2つあっても落とさない。作者が気づけるように両方出す。
    .sort((a, b) => a.episodeNo - b.episodeNo || byName(a, b));

  const unnumbered = entries
    .filter((f) => f.episodeNo === null)
    .sort(byName);

  return { numbered, unnumbered };
}

/**
 * どのフォルダを話数のフォルダとして使うか。作者は原稿の根（episodes/ を
 * 含む階層）を選ぶこともあれば、.txt / .md が並ぶフォルダ自身を選ぶこともある。
 * **どちらでも開ける。** 見つからなければ null（呼ぶ側が画面に出す）。
 */
export async function resolveEpisodesDir(vault: Vault): Promise<string | null> {
  // 順番に意味がある。episodes/ と根の両方に原稿があるなら episodes/ が本命で、
  // 根の原稿は覚書などの紛れ込み。
  for (const dir of [EPISODES_DIR, ""]) {
    const names = await vault.list(dir);
    if (names.some(isManuscriptFile)) return dir;
  }
  return null;
}

/** 話数フォルダの中のパス。dir が "" なら（選ばれたフォルダ自身なら）ファイル名だけ。 */
export function episodePath(dir: string, fileName: string): string {
  return dir ? `${dir}/${fileName}` : fileName;
}

export async function loadEpisodeList(
  vault: Vault,
  dir: string = EPISODES_DIR
): Promise<EpisodeList> {
  return buildEpisodeList(await vault.list(dir));
}
