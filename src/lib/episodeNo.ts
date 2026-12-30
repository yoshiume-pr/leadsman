/**
 * ファイル名から話数とタイトルを取る（設計書 5.1節）。
 *
 * **読めない並びは null にする。推測しない。** 話数は一覧の並び順を決め、
 * 将来は公開範囲の判定にも使う。黙って間違えるより「話数なし」に倒すほうが安い。
 *
 * **「掲載部分の数」は話数ではない。** 解説回が 1 本あると 1 話ずれる。
 * 件数を話数として使ってはならない。
 */

const DIGITS: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};
const UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

// 〇 は**検出のために**文字クラスに入れるが、DIGITS には入れない。
// 入れると 一〇〇 を 100 と読み、位取りの 百 と衝突して話数が黙って狂う。
const KANJI_CHARS = "一二三四五六七八九十百千〇零";
const TOKEN = new RegExp(`第([0-9０-９${KANJI_CHARS}]+)話`);

function toHalfWidth(s: string): string {
  return s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

/** 位取り（二十九 = 29、百 = 100）。読めなければ null。 */
function parsePositional(s: string): number | null {
  let total = 0;
  let current = 0;
  for (const ch of s) {
    if (DIGITS[ch] !== undefined) {
      current = DIGITS[ch];
    } else if (UNITS[ch] !== undefined) {
      // 「十」単独は 1 が省かれている
      total += (current === 0 ? 1 : current) * UNITS[ch];
      current = 0;
    } else {
      return null;
    }
  }
  return total + current;
}

/** 桁の連ね（八五 = 85）。一〜九だけで出来ている並びにしか使わない。 */
function parseConcatenated(s: string): number | null {
  let out = "";
  for (const ch of s) {
    const d = DIGITS[ch];
    if (d === undefined) return null;
    out += String(d);
  }
  return out === "" ? null : Number(out);
}

/**
 * 話数の語を持たない原稿の呼び方（`序章.md`・`パート1.md` ……）。
 * **ファイル名の先頭**にあり、直後が終わりか `_` のときだけ読む。第N話の規則は緩めない
 * ——ここは「作者の別作品の命名」を名前で明示的に認めるだけで、推測は足さない。
 *
 * - `パートN`（N は半角／全角の算用数字）は N 話として並べる。
 *   `パート6_素材_旧パート5.md` の 2 つめの `パート5` はタイトルの一部で、並びには効かない
 *   ——先頭の 1 つしか見ないので、後ろの語が勝手に話数を上書きしない。
 * - `序章`・`プロローグ` は 0（どの第N話より前）。
 */
const PART_PREFIX = /^パート([0-9０-９]+)(?:_|\.[^.]*$|$)/;
const PROLOGUE_PREFIX = /^(?:序章|プロローグ)(?:_|\.[^.]*$|$)/;

function parseUnnumberedPrefix(fileName: string): number | null {
  if (PROLOGUE_PREFIX.test(fileName)) return 0;
  const m = PART_PREFIX.exec(fileName);
  if (!m) return null;
  const n = Number(toHalfWidth(m[1]));
  // パート0 や桁あふれは読まない（第N話と同じく、読めないものは推測しない）
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/**
 * 英語の話数つきの名前（`Chapter 01_Storm.txt`・`Ep. 3 - Harbor.md`）。先頭にあるときだけ読む。
 * 「1.5」「1-2」のように数字が続くものは読まない（どちらの番号か決められない）。
 */
const ENGLISH_PREFIX = /^(?:chapter|episode|ch\.?|ep\.?)[\s_]*([0-9]{1,4})(?=$|[_\s]|[.:\-–—](?![0-9]))[\s_.:\-–—]*/i;
const ENGLISH_PROLOGUE = /^prologue(?=$|[_\s.:\-–—])/i;
const stemOf = (fileName: string) => fileName.replace(/\.[^.]+$/, "");

function parseEnglishPrefix(fileName: string): number | null {
  const stem = stemOf(fileName);
  if (ENGLISH_PROLOGUE.test(stem)) return 0;
  const n = Number(ENGLISH_PREFIX.exec(stem)?.[1] ?? 0);
  return n >= 1 ? n : null;
}

export const isEnglishNumbered = (fileName: string): boolean => (parseEnglishPrefix(fileName) ?? 0) > 0;

export function parseEpisodeNo(fileName: string): number | null {
  // 先頭の「パートN」「序章」は明示的な呼び名なので、本文中の第N話より先に見る。
  const prefixed = parseUnnumberedPrefix(fileName);
  if (prefixed !== null) return prefixed;

  const m = TOKEN.exec(fileName);
  return m ? readNumber(m[1]) : parseEnglishPrefix(fileName);
}

/**
 * 「第N話」と書いていない原稿の番号：先頭の「第N章・回・部・節」と、先頭の 1〜3 桁の数字
 * （`01_雨.txt`・`10.txt`）。**第N話の原稿と混ざるフォルダでは使わない**（buildEpisodeList）。
 * 4 桁以上（年・日付）、「1.5」「12-29」のように数字が続くもの、「100年後」は読まない。
 */
const CHAPTER = new RegExp(`^第([0-9０-９${KANJI_CHARS}]+)[章回部節]`);
const LEADING_DIGITS = /^([0-9０-９]{1,3})(?:$|[_\s　、．.-](?![0-9０-９]))/;

export function parseLooseNo(fileName: string): number | null {
  const stem = fileName.replace(/\.[^.]+$/, "");
  const chapter = CHAPTER.exec(stem);
  if (chapter) return readNumber(chapter[1]);
  const digits = LEADING_DIGITS.exec(stem);
  return digits ? Number(toHalfWidth(digits[1])) : null;
}

/** 算用数字・漢数字の並びを読む。読めなければ null。 */
function readNumber(raw: string): number | null {
  const body = toHalfWidth(raw);

  // 〇 と 零 を含む並びは読まない。位取りとの区別が人間にも付かない。
  if (body.includes("〇") || body.includes("零")) return null;

  let value: number | null;
  if (/^[0-9]+$/.test(body)) {
    value = Number(body);
  } else if (/[十百千]/.test(body)) {
    value = parsePositional(body);
  } else {
    value = parseConcatenated(body);
  }

  if (value === null || !Number.isFinite(value) || value < 1) return null;
  return value;
}

export interface EpisodeFile {
  fileName: string;
  episodeNo: number | null;
  title: string;
}

/**
 * 一覧に出す名前。「第N話」でない番号（第N章・先頭の数字）は、作者の付けた名前をそのまま出す。
 * 序章（話数 0）は「第0話」ではなくファイル名の幹（拡張子なし）をそのまま出す。
 * 話数なしは parseEpisodeFileName が幹を title に入れているので、そのまま。
 */
export function episodeLabel(e: EpisodeFile): string {
  if (e.episodeNo === null) return e.title;
  if (e.episodeNo === 0 || parseEpisodeNo(e.fileName) === null) return e.fileName.replace(/\.[^.]+$/, "");
  // 英語の名前は、作者の書き方のまま（区切りの _ だけ空白に）出す
  if (!TOKEN.test(e.fileName) && isEnglishNumbered(e.fileName)) return stemOf(e.fileName).replace("_", " ");
  return `第${e.episodeNo}話 ${e.title}`;
}

export function parseEpisodeFileName(fileName: string): EpisodeFile {
  const stem = fileName.replace(/\.[^.]+$/, "");
  const episodeNo = parseEpisodeNo(fileName);

  // 話数が読めないファイルのファイル名は切らない。切ると何のファイルか
  // 分からなくなる（解説回のタイトルは「解説_…」の形がそのまま名前）。
  if (episodeNo === null) return { fileName, episodeNo: null, title: stem };

  if (!TOKEN.test(fileName) && isEnglishNumbered(fileName)) return { fileName, episodeNo, title: stem.replace(ENGLISH_PREFIX, "") };

  const sep = stem.indexOf("_");
  return { fileName, episodeNo, title: sep === -1 ? "" : stem.slice(sep + 1) };
}
