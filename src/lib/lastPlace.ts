import type { Vault } from "./vault";
import type { ViewAnchor } from "./viewAnchor";

/**
 * 「前回閉じた場所」の記憶（2026-12-29、著者の頼み）。原稿の根（Vault）ごとに、
 * 最後に開いていた話と、話ごとのカーソル・見ていた所を持つ。
 *
 * 見ていた所は px ではなく原稿の行番号で持つ（lib/viewAnchor.ts）。窓の大きさや
 * 文字の大きさを変えて開き直しても、同じ行が出る。
 *
 * 原稿のファイルには何も書かない。localStorage が使えなければ「記憶なし」で動く。
 */
export interface FilePlace extends ViewAnchor {
  caret: number;
}

interface Stored {
  /** 最後にいたフォルダと、開いていた話（開いていなければ null）。 */
  last: { dir: string; file: string | null } | null;
  /** 新しく触った順。[根からのパス, 場所] */
  files: [string, FilePlace][];
}

const PREFIX = "editor.lastPlace:";
/** 話ごとの記憶の上限。古いものから捨てる。 */
export const MAX_PLACES = 300;

/** デスクトップ版は絶対パス、ブラウザ版はフォルダ名（lib/lastDir.ts と同じ割り切り）。 */
export function placeKey(vault: Pick<Vault, "name">): string {
  const root = (vault as { rootPath?: unknown }).rootPath;
  return PREFIX + (typeof root === "string" && root !== "" ? root : vault.name);
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** 保存値を読む。壊れた項目だけ捨てる。 */
export function parsePlaces(raw: string | null | undefined): Stored {
  const empty: Stored = { last: null, files: [] };
  if (!raw) return empty;
  let d: unknown;
  try {
    d = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (typeof d !== "object" || d === null) return empty;
  const { last, files } = d as { last?: unknown; files?: unknown };
  const l = last as { dir?: unknown; file?: unknown } | null | undefined;
  return {
    last:
      l && typeof l === "object" && typeof l.dir === "string"
        ? { dir: l.dir, file: typeof l.file === "string" ? l.file : null }
        : null,
    files: Array.isArray(files)
      ? files.flatMap((e): [string, FilePlace][] => {
          if (!Array.isArray(e) || typeof e[0] !== "string" || typeof e[1] !== "object" || e[1] === null) return [];
          const { caret, line, k } = e[1] as Record<string, unknown>;
          return isCount(caret) && isCount(line) && isCount(k) ? [[e[0], { caret, line, k }]] : [];
        })
      : [],
  };
}

type Store = Pick<Storage, "getItem" | "setItem">;

function load(vault: Vault, storage: Store | undefined): Stored {
  try {
    return parsePlaces(storage?.getItem(placeKey(vault)));
  } catch {
    return { last: null, files: [] };
  }
}

function update(vault: Vault, storage: Store | undefined, fn: (s: Stored) => Stored): void {
  try {
    storage?.setItem(placeKey(vault), JSON.stringify(fn(load(vault, storage))));
  } catch {
    // 記憶できなくても編集はできる
  }
}

export function loadLastOpened(vault: Vault, storage: Store | undefined = safeStorage()): Stored["last"] {
  return load(vault, storage).last;
}

export function saveLastOpened(
  vault: Vault, dir: string, file: string | null, storage: Store | undefined = safeStorage()
): void {
  update(vault, storage, (s) => ({ ...s, last: { dir, file } }));
}

export function loadFilePlace(vault: Vault, path: string, storage: Store | undefined = safeStorage()): FilePlace | null {
  return load(vault, storage).files.find(([p]) => p === path)?.[1] ?? null;
}

export function saveFilePlace(
  vault: Vault, path: string, place: FilePlace, storage: Store | undefined = safeStorage()
): void {
  update(vault, storage, (s) => ({
    ...s,
    files: [[path, place] as [string, FilePlace], ...s.files.filter(([p]) => p !== path)].slice(0, MAX_PLACES),
  }));
}

/** 話の名前を変えたとき、場所の記憶も連れていく。 */
export function moveFilePlace(vault: Vault, from: string, to: string, storage: Store | undefined = safeStorage()): void {
  update(vault, storage, (s) => ({
    ...s,
    files: s.files.filter(([p]) => p !== to).map(([p, v]) => [p === from ? to : p, v]),
  }));
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
