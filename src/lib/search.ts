/** 本文の検索。打ったとおりの字を探す（全角と半角、大文字と小文字は別の字。原稿の記法を変えないため）。 */

/** 見つかった所の先頭。重ならないように左から拾う。 */
export function findAll(text: string, query: string): number[] {
  if (query === "") return [];
  const out: number[] = [];
  for (let i = text.indexOf(query); i !== -1; i = text.indexOf(query, i + query.length)) out.push(i);
  return out;
}

/** 位置 pos か、それより後ろの最初の一致の番号。後ろに無ければ先頭へ戻る。一致が無ければ -1。 */
export function matchFrom(matches: number[], pos: number): number {
  if (matches.length === 0) return -1;
  const i = matches.findIndex((m) => m >= pos);
  return i === -1 ? 0 : i;
}

/** 次（+1）・前（-1）の一致の番号。端では反対側へ回る。 */
export function stepMatch(count: number, current: number, step: 1 | -1): number {
  return count === 0 ? -1 : (current + step + count) % count;
}

/** すべて置き換える。置き換える字に「$&」などが入っていても、そのままの字として扱う。 */
export function replaceAll(text: string, query: string, to: string): string {
  return query === "" ? text : text.split(query).join(to);
}
