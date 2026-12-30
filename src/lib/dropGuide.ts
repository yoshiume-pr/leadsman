/**
 * ファイルやフォルダを窓に落とされたときの案内。いまは開かない（ファイル一つだけを開く口が無い）。
 * 黙っていると壊れたように見えるので、どうすれば開けるかを言う。
 */
export function dropMessage(names: string[]): string {
  if (names.length === 0) return "ここに落としても開けません。「フォルダを選ぶ」で、原稿の入ったフォルダを選んでください";
  const what = names.length === 1 ? `「${names[0]}」` : `「${names[0]}」ほか${names.length - 1}件`;
  return `${what}は、ここに落としても開けません。それが入っているフォルダを選ぶと、左の一覧から開けます`;
}
