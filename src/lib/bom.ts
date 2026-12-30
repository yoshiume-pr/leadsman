/**
 * 先頭の BOM（EF BB BF）を保つ。読むときは文字の復号で落ちるので、画面の本文には現れない。
 * 書くときに、いまディスクにあるファイルが BOM つきなら付け直す——付けないと、古いソフトが
 * 文字コードを取り違えるようになり、直していない行まで「変わった」ことになる。
 */
const BOM = "\uFEFF";

export function startsWithBom(head: Uint8Array): boolean {
  return head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
}

export function keepBom(text: string, hadBom: boolean): string {
  return hadBom && !text.startsWith(BOM) ? BOM + text : text;
}
