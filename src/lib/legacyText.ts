/**
 * UTF-8 でない古い原稿を読む。**元のファイルは変えない**——読めた本文で UTF-8 の写しを作る材料にする。
 *
 * 文字コードはファイルのどこにも書かれていないので、当て推量になる。だから
 * - 一字でも読めない並びがあれば、その文字コードではないとみなす（fatal）
 * - 呼ぶ側は冒頭を見せて、作者が確かめてから写しを作る
 */
export interface LegacyText {
  text: string;
  encoding: "Shift_JIS" | "UTF-16" | "EUC-JP";
}

function decode(bytes: Uint8Array, label: string): string | null {
  try {
    const text = new TextDecoder(label, { fatal: true }).decode(bytes);
    // 本文に NUL は無い。あれば画像などか、文字コードの取り違え
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
}

export function decodeLegacy(bytes: Uint8Array): LegacyText | null {
  const utf16 =
    bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : null;
  if (utf16) {
    const text = decode(bytes, utf16);
    return text === null ? null : { text, encoding: "UTF-16" };
  }
  const sjis = decode(bytes, "shift_jis");
  const euc = decode(bytes, "euc-jp");
  // EUC-JP の本文は、Shift_JIS としても「半角カナの羅列」に読めてしまうことがある。半角カナの少ない方を採る
  const kana = (s: string) => (s.match(/[\uFF61-\uFF9F]/g) ?? []).length;
  if (euc !== null && (sjis === null || kana(euc) < kana(sjis))) return { text: euc, encoding: "EUC-JP" };
  return sjis === null ? null : { text: sjis, encoding: "Shift_JIS" };
}

/** 写しの名前。「第03話_波.txt」→「第03話_波_UTF-8.txt」。既にあれば 2、3 と続ける。 */
export function utf8CopyName(fileName: string, existing: string[]): string {
  const dot = fileName.lastIndexOf(".");
  const stem = fileName.slice(0, dot);
  const ext = fileName.slice(dot);
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = `${stem}_UTF-8${i === 1 ? "" : `_${i}`}${ext}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}
