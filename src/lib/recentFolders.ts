/**
 * 最近開いたフォルダ（新しい順）。作者は作品ごとに別のフォルダで書くので、
 * 「フォルダを変える」のたびに窓を出して探し直さなくて済むよう、開いたフォルダを覚えて一押しで戻れるようにする。
 * 好みの記憶であって原稿には関係しない。
 *
 * 置き場所は二通り（画面はどちらも `listRecent` などの同じ入口だけを見る）:
 * - デスクトップ版（Tauri）: 絶対パスの一覧を localStorage に。開き直しは窓なし（`openVaultTauriAt`）。
 *   ダイアログで選んだフォルダの許可は tauri-plugin-persisted-scope が**全部まとめて**覚えているので
 *   （保存するのは「許可したパスすべて」で、最後の一つではない。src-tauri/README.md）、前に選んだフォルダは
 *   ダイアログなしで開ける。
 * - ブラウザ版: ハンドルは文字列にならないので、IndexedDB に FileSystemDirectoryHandle ごと入れる。
 *   開き直しは権限の確かめ直し（queryPermission → requestPermission）。
 *
 * どちらも、記憶が壊れていても読めなくても「一覧が空」で動く（IndexedDB・localStorage は
 * private window やサイトデータの消去・ブロックで投げることがある）。
 */
import { vaultFromHandle } from "./fsAccess";
import { isTauri, openVaultTauriAt } from "./tauriVault";
import type { Vault } from "./vault";
import { L } from "./i18n";

export const RECENT_KEY = "editor.recentFolders";
export const RECENT_DB = "editor-recent";
export const RECENT_STORE = "folders";
export const MAX_RECENT = 10;

/** メニューと開始画面に出す一項目。 */
export interface RecentFolder {
  /** openRecent / forgetRecent に渡す。デスクトップ版はパスそのもの、ブラウザ版は名前＋時刻 */
  id: string;
  /** フォルダ名 */
  label: string;
  /** 親フォルダ名。ブラウザ版は親が分からないので "" */
  detail: string;
  /** 吹き出し（title）に出す全パス。ブラウザ版は "" */
  title: string;
}

/**
 * 記憶から開き直せなかった（フォルダが無い・動かした・許可が切れた）。
 * 呼ぶ側は文面をそのまま見せ、一覧は引いた後なので読み直す。
 */
export class RecentUnavailable extends Error {
  constructor(target: string) {
    super(L(`フォルダが見つかりません（または開く許可が切れました）: ${target}`, `The folder was not found (or permission to open it has expired): ${target}`));
    this.name = "RecentUnavailable";
  }
}

// ---------------------------------------------------------------------------
// 純粋な部分（並び・重複・上限・名前）
// ---------------------------------------------------------------------------

// 区切りは「\」と「/」の両方（tauriVault.ts と同じ。「\」は \x5c と書く）
const SEPARATORS = /[\x5c/]+/;
const SEPARATORS_G = /[\x5c/]+/g;
const TRAILING = /[\x5c/]+$/;

/**
 * 同じフォルダかを見る鍵。Windows のパスは大文字小文字を区別せず、区切りも「\」「/」が混ざりうる。
 * デスクトップ版は Windows だけなので、常に小文字に寄せてよい。
 */
export function pathKey(path: string): string {
  return path.replace(SEPARATORS_G, "\\").replace(TRAILING, "").toLowerCase();
}

function segments(path: string): string[] {
  return path.split(SEPARATORS).filter(Boolean);
}

/** フォルダ名。ドライブの根（"C:\"）は名前を持たないので、ドライブ名をそのまま。 */
export function folderLabel(path: string): string {
  const parts = segments(path);
  return parts[parts.length - 1] ?? path;
}

/** 親フォルダの名前。無ければ ""。 */
export function folderDetail(path: string): string {
  const parts = segments(path);
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}

/** 一項目の見せ方：「本文 — 灯台の町」。親が無ければ名前だけ。 */
export function recentText(item: Pick<RecentFolder, "label" | "detail">): string {
  return item.detail ? `${item.label} — ${item.detail}` : item.label;
}

/**
 * item を先頭に置く。同じもの（isSame が真）は除き、上限を超えた古い方は落とす。
 * ブラウザ版の「同じか」は非同期（isSameEntry）なので、呼ぶ側で先に判定して述語に閉じ込める。
 */
export function promoteRecent<T>(
  list: readonly T[],
  item: T,
  isSame: (existing: T) => boolean,
  max: number = MAX_RECENT
): T[] {
  return [item, ...list.filter((e) => !isSame(e))].slice(0, max);
}

/** 保存してある文字列を、パスの配列に戻す。壊れていても空で返す。 */
export function parseRecentPaths(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of data) {
    if (typeof p !== "string" || p === "") continue;
    const k = pathKey(p);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
    if (out.length >= MAX_RECENT) break;
  }
  return out;
}

export function describePath(path: string): RecentFolder {
  return { id: path, label: folderLabel(path), detail: folderDetail(path), title: path };
}

// ---------------------------------------------------------------------------
// 置き場所ごとの実装
// ---------------------------------------------------------------------------

export interface RecentBackend {
  list(): Promise<RecentFolder[]>;
  /** 開けたフォルダを先頭に置く。覚えた項目の id を返す（覚えられない Vault は null） */
  remember(vault: Vault): Promise<string | null>;
  open(id: string): Promise<Vault>;
  forget(id: string): Promise<void>;
}

/** localStorage の一部。テストが偽物を渡せるように小さくしてある。 */
export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

/** デスクトップ版：絶対パスの一覧を localStorage に持つ。 */
export function createPathBackend(deps: {
  storage: KeyValueStore | undefined;
  openAt: (path: string) => Promise<Vault | null>;
}): RecentBackend {
  const load = (): string[] => {
    try {
      return parseRecentPaths(deps.storage?.getItem(RECENT_KEY));
    } catch {
      return [];
    }
  };
  const save = (paths: string[]) => {
    try {
      deps.storage?.setItem(RECENT_KEY, JSON.stringify(paths));
    } catch {
      // 覚えられなくても、この画面では開けている
    }
  };
  const forget = async (id: string) => {
    const key = pathKey(id);
    save(load().filter((p) => pathKey(p) !== key));
  };
  return {
    async list() {
      return load().map(describePath);
    },
    async remember(vault) {
      const path = (vault as { rootPath?: unknown }).rootPath;
      if (typeof path !== "string" || path === "") return null;
      const key = pathKey(path);
      save(promoteRecent(load(), path, (p) => pathKey(p) === key));
      return path;
    },
    async open(id) {
      const vault = await deps.openAt(id);
      if (vault === null) {
        // 残すと、メニューのたびに開けない項目が並ぶ
        await forget(id);
        throw new RecentUnavailable(id);
      }
      return vault;
    },
    forget,
  };
}

/** IndexedDB に入れる一件。 */
export interface RecentRecord {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  openedAt: number;
}

export interface RecordStore {
  all(): Promise<RecentRecord[]>;
  put(record: RecentRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

const newestFirst = (a: RecentRecord, b: RecentRecord) => b.openedAt - a.openedAt;

/** ブラウザ版：ハンドルを IndexedDB に持つ。 */
export function createHandleBackend(deps: {
  store: RecordStore;
  vaultFrom?: (handle: FileSystemDirectoryHandle) => Vault;
  now?: () => number;
}): RecentBackend {
  const vaultFrom = deps.vaultFrom ?? vaultFromHandle;
  const now = deps.now ?? Date.now;
  return {
    async list() {
      const all = await deps.store.all();
      return all.sort(newestFirst).map((r) => ({ id: r.id, label: r.name, detail: "", title: "" }));
    },
    async remember(vault) {
      const handle = (vault as { rootHandle?: FileSystemDirectoryHandle }).rootHandle;
      if (!handle) return null;
      const all = (await deps.store.all()).sort(newestFirst);
      // 同じフォルダを選び直したら一件にまとめる（名前だけでは別のフォルダを同じに見てしまう）
      const dups = new Set<string>();
      for (const r of all) {
        try {
          if (await r.handle.isSameEntry(handle)) dups.add(r.id);
        } catch {
          // 比べられなければ別のものとして残す
        }
      }
      const record: RecentRecord = { id: `${handle.name}@${now()}`, name: handle.name, handle, openedAt: now() };
      const kept = promoteRecent(all, record, (r) => dups.has(r.id));
      await deps.store.put(record);
      const keptIds = new Set(kept.map((r) => r.id));
      for (const r of all) if (!keptIds.has(r.id)) await deps.store.remove(r.id);
      return record.id;
    },
    async open(id) {
      const record = (await deps.store.all()).find((r) => r.id === id);
      if (!record) throw new RecentUnavailable(id);
      const handle = record.handle;
      try {
        // クリック（利用者の操作）の中から呼ばれているので、requestPermission の窓を出せる
        const opts = { mode: "readwrite" } as const;
        let granted = (await handle.queryPermission(opts)) === "granted";
        if (!granted) granted = (await handle.requestPermission(opts)) === "granted";
        if (!granted) {
          // 項目は残す（押し直せば、もう一度許可を訊ける）
          throw new Error(L(`フォルダを開く許可が得られませんでした: ${record.name}`, `Permission to open the folder was not granted: ${record.name}`));
        }
        // 許可があっても、フォルダが消えていればここで落ちる
        await handle.values().next();
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "NotFoundError") {
          await deps.store.remove(id);
          throw new RecentUnavailable(record.name);
        }
        throw cause instanceof Error ? cause : new Error(String(cause));
      }
      return vaultFrom(handle);
    },
    async forget(id) {
      await deps.store.remove(id);
    },
  };
}

/** IndexedDB の置き場。使えない環境では null。 */
export function createIdbStore(factory: IDBFactory | undefined = safeIndexedDb()): RecordStore | null {
  if (!factory) return null;
  const open = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const req = factory.open(RECENT_DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(RECENT_STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error(L("IndexedDB が開けません", "Could not open IndexedDB")));
    });
  // 一回ごとに開いて閉じる（開きっぱなしにすると、別の窓の版上げを止める）
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(RECENT_STORE, mode);
        const req = fn(tx.objectStore(RECENT_STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    all: () => run("readonly", (s) => s.getAll() as IDBRequest<RecentRecord[]>),
    put: async (r) => void (await run("readwrite", (s) => s.put(r))),
    remove: async (id) => void (await run("readwrite", (s) => s.delete(id))),
  };
}

function safeIndexedDb(): IDBFactory | undefined {
  try {
    return typeof indexedDB === "undefined" ? undefined : indexedDB;
  } catch {
    return undefined;
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// 画面が見る入口
// ---------------------------------------------------------------------------

let backend: RecentBackend | null | undefined;

function getBackend(): RecentBackend | null {
  if (backend !== undefined) return backend;
  if (isTauri()) {
    backend = createPathBackend({ storage: safeStorage(), openAt: (p) => openVaultTauriAt(p) });
  } else {
    const store = createIdbStore();
    backend = store ? createHandleBackend({ store }) : null;
  }
  return backend;
}

/** 新しい順。記憶が使えないときは空（メニューには「別のフォルダを選ぶ…」だけが出る）。 */
export async function listRecent(): Promise<RecentFolder[]> {
  try {
    return (await getBackend()?.list()) ?? [];
  } catch {
    return [];
  }
}

/**
 * 開けたフォルダを先頭に覚える。覚えた項目の id（いま開いているものの目印）を返す。
 * **原稿が見つかって一覧まで読めた後に呼ぶこと**（lastFolder と同じ。間違えて選んだフォルダを残さない）。
 */
export async function rememberRecent(vault: Vault): Promise<string | null> {
  try {
    return (await getBackend()?.remember(vault)) ?? null;
  } catch {
    return null;
  }
}

/**
 * 記憶から開き直す。**利用者の操作（クリック）の中から呼ぶ**（ブラウザ版は許可の窓を出すため）。
 * 開けなければ RecentUnavailable（記憶は引いてある）か、許可が得られなかった旨の Error。
 */
export async function openRecent(id: string): Promise<Vault> {
  const b = getBackend();
  if (!b) throw new RecentUnavailable(id);
  return b.open(id);
}

export async function forgetRecent(id: string): Promise<void> {
  try {
    await getBackend()?.forget(id);
  } catch {
    // 消せなくても、次に開けなければまた断られるだけ
  }
}
