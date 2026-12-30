import { useSyncExternalStore } from "react";

/**
 * 画面の言葉（日本語・英語）。
 *
 * 文は使う場所に L("日本語", "English") と並べて書く。別の表に分けると、片方だけ直して食い違う。
 * 日本語を裸で書くと英語の画面に日本語が残るので、i18n.test.ts がソースを調べて止める。
 *
 * L() は呼んだときの言葉を返す。モジュールの一番上の定数に入れると切り替わらないので、
 * 関数か getter の中で呼ぶ。
 *
 * 訳すのは画面の文だけ。控えのファイル名などディスクに残る言葉は、言葉を替えても読めるように変えない。
 */
export type Lang = "ja" | "en";

export const LANG_KEY = "editor.lang";
export const LANGS: readonly { id: Lang; label: string }[] = [
  { id: "ja", label: "日本語" },
  { id: "en", label: "English" },
];

/** 選んだ言葉があればそれ。無ければ OS（ブラウザ）の言葉が日本語なら日本語、ほかは英語。 */
export function pickLang(saved: string | null, system: string | undefined): Lang {
  if (saved === "ja" || saved === "en") return saved;
  return system === undefined || /^ja\b/i.test(system) ? "ja" : "en";
}

function initial(): Lang {
  if (typeof window === "undefined") return "ja";
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(LANG_KEY);
  } catch {
    // 記憶が読めなくても、OS の言葉で動く
  }
  return pickLang(saved, window.navigator.language);
}

let current: Lang = initial();
const listeners = new Set<() => void>();

export const getLang = (): Lang => current;

/** いまの言葉の文を返す。 */
export function L(ja: string, en: string): string {
  return current === "en" ? en : ja;
}

/** 英語の数え方。count(1, "file") → "1 file"、count(2, "file") → "2 files"。 */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

export function setLang(lang: Lang): void {
  current = lang;
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // 記憶できなくても、この画面では選んだとおりに動く
  }
  applyLang();
  for (const f of listeners) f();
}

/** 読み上げソフトが正しい声で読むように、画面の言葉を根に書く。本文の欄は別に lang="ja" を持つ。 */
export function applyLang(): void {
  if (typeof document !== "undefined") document.documentElement.lang = current;
}

/** 言葉が替わったら描き直す。一番上の部品（App）が呼べば、下の部品もそろって替わる。 */
export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getLang,
  );
}

/** Rust 側（src-tauri/src）が返す文。中の番号などは残して言い換える。 */
const NATIVE: readonly [RegExp, string][] = [
  [/^フォントの一覧を読めませんでした（(.*)）$/s, "Could not read the font list ($1)"],
  [/^フォントの一覧が空です$/, "The font list is empty"],
  [/^この環境ではまだ一覧を出せません$/, "Listing fonts is not supported on this system"],
  [/^このファイルを消す許可がありません$/, "No permission to delete this file"],
  [/^ファイルがありません$/, "The file does not exist"],
  [/^ごみ箱に移せませんでした（(.*)）$/s, "Could not move to the Recycle Bin ($1)"],
  [/^取り消されました$/, "Cancelled"],
  [/^この環境ではまだ消せません$/, "Deleting is not supported on this system"],
];

export function nativeText(text: string): string {
  if (current === "ja") return text;
  for (const [from, to] of NATIVE) if (from.test(text)) return text.replace(from, to);
  return text;
}
