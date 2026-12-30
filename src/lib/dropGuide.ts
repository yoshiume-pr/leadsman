import { L } from "./i18n";

/**
 * ファイルやフォルダを窓に落とされたときの案内。いまは開かない（ファイル一つだけを開く口が無い）。
 * 黙っていると壊れたように見えるので、どうすれば開けるかを言う。
 */
export function dropMessage(names: string[]): string {
  if (names.length === 0) return L("ここに落としても開けません。「フォルダを選ぶ」で、原稿の入ったフォルダを選んでください", "Files cannot be opened by dropping them here. Use “Choose a folder” and select the folder that holds your manuscript.");
  const what = names.length === 1 ? L(`「${names[0]}」`, `“${names[0]}”`) : L(`「${names[0]}」ほか${names.length - 1}件`, `“${names[0]}” and ${names.length - 1} more`);
  return L(`${what}は、ここに落としても開けません。それが入っているフォルダを選ぶと、左の一覧から開けます`, `${what} cannot be opened by dropping here. Choose the folder that contains it, then open it from the list on the left.`);
}
