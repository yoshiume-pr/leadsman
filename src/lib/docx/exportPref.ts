import {
  CHARS_MAX,
  CHARS_MIN,
  FONT_PT_MAX,
  FONT_PT_MIN,
  LINES_MAX,
  LINES_MIN,
  PAPERS,
  SUBARU_LAYOUT,
  type DocxLayout,
} from "./layout";
import type { ExportScope } from "./exportManuscript";

/**
 * 書き出しの設定の記憶（筆名・表紙・全角・版面・範囲）。原稿とは別に、この PC の好みとして持つ。
 * 題は作品ごとに違うので覚えない（書き出すたびに、開いているものから決める）。
 *
 * 他の記憶（fontPref.ts など）と同じく、localStorage の読み書きは try/catch に包む。
 * 読めない・壊れている値は既定（すばるの版面）に倒す。
 */

export const DOCX_EXPORT_KEY = "editor.docxExport";

export interface DocxExportPrefs {
  penName: string;
  coverPage: boolean;
  fullWidth: boolean;
  scope: ExportScope;
  layout: DocxLayout;
}

export const DEFAULT_DOCX_EXPORT_PREFS: DocxExportPrefs = {
  penName: "",
  coverPage: true,
  fullWidth: true,
  scope: "current",
  layout: SUBARU_LAYOUT,
};

const intIn = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : d;

export function parseDocxExportPrefs(raw: string | null | undefined): DocxExportPrefs {
  const d = DEFAULT_DOCX_EXPORT_PREFS;
  if (!raw) return { ...d, layout: { ...d.layout } };
  let o: Record<string, unknown>;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return { ...d, layout: { ...d.layout } };
    o = v as Record<string, unknown>;
  } catch {
    return { ...d, layout: { ...d.layout } };
  }
  const l = (typeof o.layout === "object" && o.layout !== null ? o.layout : {}) as Record<string, unknown>;
  const fontPt =
    typeof l.fontPt === "number" && l.fontPt >= FONT_PT_MIN && l.fontPt <= FONT_PT_MAX && Number.isInteger(l.fontPt * 2)
      ? l.fontPt
      : d.layout.fontPt;
  return {
    penName: typeof o.penName === "string" ? o.penName : d.penName,
    coverPage: typeof o.coverPage === "boolean" ? o.coverPage : d.coverPage,
    fullWidth: typeof o.fullWidth === "boolean" ? o.fullWidth : d.fullWidth,
    scope: o.scope === "folder" || o.scope === "current" ? o.scope : d.scope,
    layout: {
      paper: PAPERS.some((p) => p.id === l.paper) ? (l.paper as DocxLayout["paper"]) : d.layout.paper,
      landscape: typeof l.landscape === "boolean" ? l.landscape : d.layout.landscape,
      vertical: typeof l.vertical === "boolean" ? l.vertical : d.layout.vertical,
      chars: intIn(l.chars, CHARS_MIN, CHARS_MAX, d.layout.chars),
      lines: intIn(l.lines, LINES_MIN, LINES_MAX, d.layout.lines),
      fontPt,
    },
  };
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadDocxExportPrefs(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): DocxExportPrefs {
  try {
    return parseDocxExportPrefs(storage?.getItem(DOCX_EXPORT_KEY));
  } catch {
    return parseDocxExportPrefs(null);
  }
}

export function saveDocxExportPrefs(
  prefs: DocxExportPrefs,
  storage: Pick<Storage, "setItem"> | undefined = safeStorage()
): void {
  try {
    storage?.setItem(DOCX_EXPORT_KEY, JSON.stringify(prefs));
  } catch {
    // 記憶できなくても、この画面では選んだとおりに書き出せる
  }
}
