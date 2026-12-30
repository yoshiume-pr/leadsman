import { isTauri } from "./tauriVault";
import type { Vault } from "./vault";
import { L } from "./i18n";

/**
 * 本文を失わないための控え（2026-12-29）。
 *
 * - **控え**：ファイルを上書きする前に、それまでの本文を一つ残す。毎回ではない（自動保存は
 *   1.5 秒ごとに来る）。いつ残すかは shouldKeep、いつ捨てるかは expired が決める。
 * - **書きかけ**：まだ保存できていない本文。書き込みの途中や手動保存のまま落ちても、
 *   次に開いたとき控えに加わり、「前の版」から戻せる。
 *
 * **原稿のフォルダには何も置かない。** 一覧や OneDrive の同期に紛れ込ませないため。
 * デスクトップ版はアプリの置き場に普通の .txt で置く（アプリが壊れてもエクスプローラーで
 * 読める）。ブラウザ版は IndexedDB。
 *
 * 控えに失敗しても保存は止めない。原稿を書き出せる方が大事。
 */

/** 小さなファイル置き場。フォルダは一段だけ。無いフォルダの list は空、無いファイルの read は null。 */
export interface BackupFiles {
  list(dir: string): Promise<string[]>;
  read(dir: string, name: string): Promise<string | null>;
  write(dir: string, name: string, text: string): Promise<void>;
  remove(dir: string, name: string): Promise<void>;
  /** 置き場にあるフォルダ（話ごと）の名前。 */
  dirs(): Promise<string[]>;
  /** 人に見せる場所の名前（デスクトップ版はフォルダのパス）。 */
  where(): Promise<string>;
}

export interface BackupEntry {
  /** 置き場の中のファイル名 */
  name: string;
  at: Date;
  chars: number;
  /** 残した理由（「上書きの前」など） */
  why: string;
}

/**
 * 残した理由の英語。理由はファイル名に入っていて、言葉を替えても前の控えを読めるように、
 * ディスクには日本語のまま置く。画面に出すときだけ言い換える。
 */
const WHY_EN: Record<string, string> = {
  上書きの前: "Before saving over it",
  欠けたファイル: "Incomplete file",
  上書きした外の版: "Outside version that was overwritten",
  削除の前: "Before deleting",
  外で書き換えられる前: "Before an outside change",
  前の版に戻す前: "Before restoring an earlier version",
  空行を詰める前: "Before removing blank lines",
  すべて置換の前: "Before replacing all",
  フォルダから無くなった話: "Chapter that disappeared from the folder",
  捨てた自分の版: "Your version that was discarded",
  保存されなかった書きかけ: "Unsaved text",
  控え: "Backup",
};
export const whyLabel = (why: string): string => L(why, WHY_EN[why] ?? why);

const DRAFT = "書きかけ.txt";

/** 続けて書いている間に控えを残す間隔。 */
export const KEEP_EVERY_MS = 10 * 60 * 1000;
/** 新しい方から必ず残す数。 */
export const KEEP_LATEST = 20;
/** それより古いものは、一日の最後の一つずつを、この日数だけ残す。 */
export const KEEP_DAYS = 30;

/** 上書きの前に控えを残すか。 */
export function shouldKeep(i: { before: string; after: string; lastKeptAt: number | null; now: number }): boolean {
  if (i.before === "" || i.before === i.after) return false;
  if (i.lastKeptAt === null || i.now - i.lastKeptAt >= KEEP_EVERY_MS) return true;
  // 本文が急に減る：全選択して消してしまった、など
  const lost = i.before.length - i.after.length;
  return lost >= 200 && lost >= i.before.length * 0.2;
}

const two = (n: number) => String(n).padStart(2, "0");

export function entryName(at: Date, chars: number, why: string): string {
  const d = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}`;
  const t = `${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `${d}-${t}-${String(at.getMilliseconds()).padStart(3, "0")}_${chars}字_${why}.txt`;
}

export function parseEntryName(name: string): BackupEntry | null {
  const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(\d{3})_(\d+)字_(.+)\.txt$/.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s, ms] = m.slice(1, 8).map(Number);
  return { name, at: new Date(y, mo - 1, d, h, mi, s, ms), chars: Number(m[8]), why: m[9] };
}

/** 捨ててよいもの。entries は新しい順。 */
export function expired(entries: BackupEntry[], now: Date): BackupEntry[] {
  const limit = now.getTime() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  // 必ず残す新しい分の日は、もう一つ残っている扱い
  const days = new Set(entries.slice(0, KEEP_LATEST).map((e) => e.at.toDateString()));
  return entries.slice(KEEP_LATEST).filter((e) => {
    if (e.at.getTime() < limit) return true;
    const day = e.at.toDateString();
    if (days.has(day)) return true;
    days.add(day);
    return false;
  });
}

/** 話ごとの置き場の名前。人が見て分かる名前に、別の作品の同名の話と混ざらない印を付ける。 */
export function backupDir(vault: Pick<Vault, "name">, path: string): string {
  const root = (vault as { rootPath?: unknown }).rootPath;
  // Windows のパスは大文字小文字を区別しない
  const full = `${typeof root === "string" ? root : vault.name}/${path}`.replace(/\\/g, "/").toLowerCase();
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < full.length; i++) {
    a = Math.imul(a ^ full.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ full.charCodeAt(i), 0x5bd1e995);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").slice(0, 40).replace(/[. ]+$/, "");
  return `${base}_${hex(a)}${hex(b)}`;
}

/** 控えの出し入れ。順番を守る（書きかけの書き込みが、片づけの後に届いて残らないように）。 */
export class Backups {
  private readonly files: BackupFiles;
  private readonly keptAt = new Map<string, number>();
  private tail: Promise<unknown> = Promise.resolve();
  /**
   * false なら何も置かない（設定の「控えを残す」を切ったとき。共用の PC で原稿の写しを残したくない人のため）。
   * 既にあるものは消さない——消すのは clear / clearAll。
   */
  enabled = true;

  constructor(files: BackupFiles) {
    this.files = files;
  }

  private queue<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.tail.then(fn, fn);
    this.tail = p.catch(() => {});
    return p;
  }

  private async entries(dir: string): Promise<BackupEntry[]> {
    return (await this.files.list(dir))
      .map(parseEntryName)
      .filter((e): e is BackupEntry => e !== null)
      .sort((x, y) => (x.name < y.name ? 1 : -1));
  }

  private async put(dir: string, text: string, why: string, now: Date): Promise<void> {
    const all = await this.entries(dir);
    // いちばん新しい控えと同じ中身なら増やさない
    if (all[0] && (await this.files.read(dir, all[0].name)) === text) return;
    const chars = Array.from(text.replace(/\r?\n/g, "")).length;
    const entry = parseEntryName(entryName(now, chars, why))!;
    await this.files.write(dir, entry.name, text);
    for (const old of expired([entry, ...all], now)) await this.files.remove(dir, old.name);
  }

  /** 新しい順。 */
  list(vault: Vault, path: string): Promise<BackupEntry[]> {
    return this.queue(() => this.entries(backupDir(vault, path)));
  }

  read(vault: Vault, path: string, name: string): Promise<string | null> {
    return this.queue(() => this.files.read(backupDir(vault, path), name));
  }

  /** 理由を付けて必ず残す（一括の置換の前など）。 */
  keep(vault: Vault, path: string, text: string, why: string, now = new Date()): Promise<void> {
    return this.queue(async () => {
      if (this.enabled && text !== "") await this.put(backupDir(vault, path), text, why, now);
    });
  }

  /** ファイルを書く直前に呼ぶ。要るなら前の版を残し、これから書く本文を書きかけに置く。 */
  beforeWrite(vault: Vault, path: string, before: string | null, after: string, now = new Date()): Promise<void> {
    return this.queue(async () => {
      if (!this.enabled) return;
      const dir = backupDir(vault, path);
      const lastKeptAt = this.keptAt.get(dir) ?? null;
      if (before !== null && shouldKeep({ before, after, lastKeptAt, now: now.getTime() })) {
        await this.put(dir, before, "上書きの前", now);
        this.keptAt.set(dir, now.getTime());
      }
      await this.files.write(dir, DRAFT, after);
    });
  }

  saveDraft(vault: Vault, path: string, text: string): Promise<void> {
    return this.queue(async () => {
      if (this.enabled) await this.files.write(backupDir(vault, path), DRAFT, text);
    });
  }

  clearDraft(vault: Vault, path: string): Promise<void> {
    return this.queue(() => this.files.remove(backupDir(vault, path), DRAFT));
  }

  /**
   * 話を開いたときに呼ぶ。前回の書きかけがファイルと違っていれば、控えに加えて true。
   * 自動では差し替えない——どちらが正しいかは作者にしか分からない。
   */
  recoverDraft(vault: Vault, path: string, onDisk: string, now = new Date()): Promise<boolean> {
    return this.queue(async () => {
      const dir = backupDir(vault, path);
      const draft = await this.files.read(dir, DRAFT);
      if (draft === null) return false;
      const differs = draft !== "" && draft.replace(/\r\n/g, "\n") !== onDisk.replace(/\r\n/g, "\n");
      if (differs) await this.put(dir, draft, "保存されなかった書きかけ", now);
      await this.files.remove(dir, DRAFT);
      return differs;
    });
  }

  private async wipe(dir: string): Promise<void> {
    for (const name of await this.files.list(dir)) await this.files.remove(dir, name);
    this.keptAt.delete(dir);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  /** この話の控えと書きかけを全部消す。 */
  clear(vault: Vault, path: string): Promise<void> {
    return this.queue(() => this.wipe(backupDir(vault, path)));
  }

  /** すべての話の控えと書きかけを消す。 */
  clearAll(): Promise<void> {
    return this.queue(async () => {
      for (const dir of await this.files.dirs()) await this.wipe(dir);
    });
  }

  /** 控えの置き場（設定に出す）。 */
  where(): Promise<string> {
    return this.files.where();
  }

  /** 話の名前を変えたとき、控えも連れていく。 */
  move(vault: Vault, from: string, to: string): Promise<void> {
    return this.queue(async () => {
      const a = backupDir(vault, from);
      const b = backupDir(vault, to);
      if (a === b) return;
      for (const name of await this.files.list(a)) {
        const text = await this.files.read(a, name);
        if (text !== null) await this.files.write(b, name, text);
        await this.files.remove(a, name);
      }
      const at = this.keptAt.get(a);
      if (at !== undefined) this.keptAt.set(b, at);
    });
  }
}

/** テスト用と、置き場が使えないときの控え（この窓が開いている間だけ残る）。 */
export function memoryFiles(): BackupFiles {
  const m = new Map<string, Map<string, string>>();
  return {
    list: async (d) => [...(m.get(d)?.keys() ?? [])],
    read: async (d, n) => m.get(d)?.get(n) ?? null,
    write: async (d, n, t) => {
      if (!m.has(d)) m.set(d, new Map());
      m.get(d)!.set(n, t);
    },
    remove: async (d, n) => {
      m.get(d)?.delete(n);
      if (m.get(d)?.size === 0) m.delete(d);
    },
    dirs: async () => [...m.keys()],
    where: async () => L("この窓の中（閉じると消えます）", "In this window (lost when you close it)"),
  };
}

/** デスクトップ版：%LOCALAPPDATA%\jp.leadsman.editor\控え\（話）\（日時）….txt */
export async function tauriFiles(): Promise<BackupFiles> {
  const fs = await import("@tauri-apps/plugin-fs");
  const { appLocalDataDir, join } = await import("@tauri-apps/api/path");
  const base = await join(await appLocalDataDir(), "控え");
  return {
    async list(d) {
      const dir = await join(base, d);
      if (!(await fs.exists(dir))) return [];
      return (await fs.readDir(dir)).filter((e) => e.isFile).map((e) => e.name);
    },
    async read(d, n) {
      const p = await join(base, d, n);
      return (await fs.exists(p)) ? fs.readTextFile(p) : null;
    },
    async write(d, n, t) {
      await fs.mkdir(await join(base, d), { recursive: true });
      await fs.writeTextFile(await join(base, d, n), t);
    },
    async remove(d, n) {
      const p = await join(base, d, n);
      if (await fs.exists(p)) await fs.remove(p);
      // 空になった話のフォルダは残さない（話の題がフォルダ名に入っている）
      const dir = await join(base, d);
      if ((await fs.readDir(dir)).length === 0) await fs.remove(dir);
    },
    async dirs() {
      if (!(await fs.exists(base))) return [];
      return (await fs.readDir(base)).filter((e) => e.isDirectory).map((e) => e.name);
    },
    where: async () => base,
  };
}

/** ブラウザ版：IndexedDB。鍵は「話/名前」（どちらにも / は入らない）。 */
export function idbFiles(factory: IDBFactory): BackupFiles {
  const STORE = "files";
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open("editor-backup", 1);
      req.onupgradeneeded = () => void req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error(L("IndexedDB が開けません", "Could not open IndexedDB")));
    });
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    list: async (d) =>
      (await run("readonly", (s) => s.getAllKeys(IDBKeyRange.bound(`${d}/`, `${d}/\uffff`)))).map((k) =>
        String(k).slice(d.length + 1)
      ),
    read: async (d, n) => ((await run("readonly", (s) => s.get(`${d}/${n}`))) as string | undefined) ?? null,
    write: async (d, n, t) => void (await run("readwrite", (s) => s.put(t, `${d}/${n}`))),
    remove: async (d, n) => void (await run("readwrite", (s) => s.delete(`${d}/${n}`))),
    dirs: async () => [...new Set((await run("readonly", (s) => s.getAllKeys())).map((k) => String(k).split("/")[0]))],
    where: async () => L("このブラウザの中（IndexedDB）", "In this browser (IndexedDB)"),
  };
}

/** 画面が使う入口。 */
export function createBackups(): Backups {
  if (isTauri()) {
    const files = tauriFiles();
    // 使うときに投げる。ここで未処理の失敗にしない
    files.catch(() => {});
    return new Backups({
      list: async (d) => (await files).list(d),
      read: async (d, n) => (await files).read(d, n),
      write: async (d, n, t) => (await files).write(d, n, t),
      remove: async (d, n) => (await files).remove(d, n),
      dirs: async () => (await files).dirs(),
      where: async () => (await files).where(),
    });
  }
  return new Backups(typeof indexedDB === "undefined" ? memoryFiles() : idbFiles(indexedDB));
}
