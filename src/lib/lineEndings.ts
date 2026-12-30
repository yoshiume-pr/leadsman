/**
 * 改行の種類を保つ。作者の原稿は全ファイル CRLF（2026-09-20 実測: 116/116、95/95）。
 * textarea は本文を LF に揃えてしまうので、読んだときの種類を覚え、
 * 書くときに戻す。戻さないと初回の保存で全行が変わり、git の差分が
 * ファイル全体になる（設計書 5節「そのまま読み書きする」に反する）。
 */
export type Eol = "\r\n" | "\n";

export function detectEol(text: string): Eol {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

export function applyEol(text: string, eol: Eol): string {
  return eol === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text;
}
