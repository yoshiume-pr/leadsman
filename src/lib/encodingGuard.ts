/**
 * 文字コードの検査。Blob.text() は常に UTF-8 として読むので、Shift_JIS などの
 * ファイルは置換文字（U+FFFD）を含む文字列になる。それを textarea に載せて
 * 1.5 秒後に自動保存すると、化けた文字を元のファイルに書き戻してしまう——
 * 元のバイト列は git 以外から戻せない。開く前に見つけて、開かない。
 */
export function looksUndecodable(text: string): boolean {
  return text.includes("�");
}
