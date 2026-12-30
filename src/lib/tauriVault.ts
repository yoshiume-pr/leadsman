import { keepBom, startsWithBom } from "./bom";
import { PickerCancelled } from "./fsAccess";
import { VaultError, isHiddenDirName, type FileStat, type Vault } from "./vault";
import { L, nativeText } from "./i18n";

/**
 * Tauri（Windows のデスクトップアプリ）での Vault（設計書 8節・8.1節）。
 *
 * 画面は `openVault()`（lib/openVault.ts）の返り値の Vault だけを見る。
 * ここはブラウザ版の fsAccess.ts と**同じ契約**を、`@tauri-apps/plugin-fs` の上で守る。
 *
 * プラグインそのものは直接 import しない。`TauriFsApi` という小さな形を介して受け取る
 * （テストが偽物を差し込めるように。Tauri の実行環境はテストでは動かない）。
 * 本物は `realFsApi()` が遅れて読み込む——ブラウザ版の束に Tauri の部品を入れないため。
 */

/** このアプリが Tauri の窓の中で動いているか。 */
export function isTauri(): boolean {
  // @tauri-apps/api/core の isTauri() と同じ判定。あちらを読み込まずに済ませる
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** プラグイン fs のうち、使うものだけの形。 */
export interface TauriFsApi {
  readDir(path: string): Promise<
    { name: string; isFile: boolean; isDirectory: boolean; isSymlink: boolean }[]
  >;
  readTextFile(path: string): Promise<string>;
  readFile(path: string): Promise<Uint8Array>;
  writeTextFile(
    path: string,
    data: string,
    options?: { create?: boolean; createNew?: boolean }
  ): Promise<void>;
  exists(path: string): Promise<boolean>;
  /** 一段だけ作る。既にあれば失敗する */
  mkdir(path: string): Promise<void>;
  /** Windows では、行き先があると黙って上書きする。呼ぶ前に確かめること */
  rename(from: string, to: string): Promise<void>;
  /** ごみ箱へ移す（プラグインではなく自前のコマンド。src-tauri/src/trash.rs） */
  trash(path: string): Promise<void>;
  /** mtime は取れない環境では null（Windows では取れる） */
  stat(path: string): Promise<{ mtime: Date | null; size: number }>;
  /**
   * フォルダの変化を、delayMs のあいだにまとめて一度だけ知らせる（debounce 版）。
   * 返す関数で監視をやめる。Rust 側の `watch` 機能（Cargo.toml）が要る。
   */
  watch(
    path: string,
    onChange: () => void,
    options: { delayMs: number; recursive: boolean }
  ): Promise<() => void>;
}

/** 本物のプラグイン。Tauri の窓の中でだけ呼ぶこと。 */
export async function realFsApi(): Promise<TauriFsApi> {
  const fs = await import("@tauri-apps/plugin-fs");
  const { invoke } = await import("@tauri-apps/api/core");
  return {
    readDir: fs.readDir,
    readTextFile: fs.readTextFile,
    readFile: fs.readFile,
    writeTextFile: fs.writeTextFile,
    exists: fs.exists,
    mkdir: (path) => fs.mkdir(path),
    rename: (from, to) => fs.rename(from, to),
    trash: (path) => invoke<void>("move_to_trash", { path }),
    stat: fs.stat,
    watch: fs.watch,
  };
}

/**
 * よくある失敗は、どうすればよいかが分かる言葉にする。プラグインの文面は英語の前置きとフルパスが付き、
 * 肝心の理由が埋もれる。番号は Windows のエラー番号（文面は OS の言語で変わるが、番号は変わらない）。
 */
const OS_REASONS: Record<string, string> = {
  get "5"() { return L("書き込みの許可がありません（読み取り専用か、ほかのソフトが守っているフォルダかもしれません）", "No permission to write (the file may be read-only, or the folder may be protected by another program)"); },
  get "32"() { return L("ほかのアプリがこのファイルを使っています。少し待ってから、もう一度試してください", "Another app is using this file. Wait a moment and try again."); },
  get "33"() { return L("ほかのアプリがこのファイルを使っています。少し待ってから、もう一度試してください", "Another app is using this file. Wait a moment and try again."); },
  get "39"() { return L("ディスクに空きがありません。空きを作ってから、もう一度試してください", "The disk is full. Free some space and try again."); },
  get "112"() { return L("ディスクに空きがありません。空きを作ってから、もう一度試してください", "The disk is full. Free some space and try again."); },
};

/** 失敗の理由を人に見せる形にする。プラグインは文字列（Rust 側のエラー文）で投げてくる。 */
export function reason(cause: unknown): string {
  const text = cause instanceof Error ? cause.message || cause.name : String(cause);
  const code = /\(os error (\d+)\)/.exec(text)?.[1];
  return (code !== undefined && OS_REASONS[code]) || nativeText(text);
}

/** 画像の Blob に付ける種類。付けないと SVG が画像として描かれない（File は拡張子から付く）。 */
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

function mimeOf(name: string): string {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return IMAGE_TYPES[ext] ?? "";
}

// 区切りは「\」と「/」の両方を読む（Windows のダイアログは「\」を返すが、「/」が混ざっても崩れないように）。
// 「\」は \x5c と書く：[\\/] と書くとエスケープの数え違いで片方が落ちやすい（一度やった）
const SEPARATOR = /[\x5c/]/;
const TRAILING_SEPARATORS = /[\x5c/]+$/;
const DRIVE_ROOT = /^[A-Za-z]:[\x5c/]$/;

/** 区切りは選ばれたフォルダのパスに合わせる（Windows なら「\」）。 */
function separatorOf(root: string): string {
  return root.includes("\\") && !root.includes("/") ? "\\" : "/";
}

export class TauriVault implements Vault {
  // 引数プロパティは使えない（tsconfig の erasableSyntaxOnly。fsAccess.ts と同じ）
  private readonly root: string;
  private readonly fs: TauriFsApi;
  private readonly sep: string;

  constructor(root: string, fs: TauriFsApi) {
    this.sep = separatorOf(root);
    // 末尾の区切りは落とす。"C:\" のような根だけは落とすと意味が変わるので残す
    this.root = DRIVE_ROOT.test(root) ? root : root.replace(TRAILING_SEPARATORS, "");
    this.fs = fs;
  }

  /** 前回のフォルダの記憶（lib/lastFolder.ts）が使う。選ばれたフォルダの絶対パス。 */
  get rootPath(): string {
    return this.root;
  }

  get name(): string {
    const parts = this.root.split(SEPARATOR).filter(Boolean);
    // ドライブの根（"C:\"）は名前を持たない。ドライブ名をそのまま見せる
    return parts[parts.length - 1] ?? this.root;
  }

  /**
   * Vault のパス（"episodes/第01話_雨.txt"）を絶対パスにする。
   * **根の外へは出さない。** ".." と、ドライブ指定・区切りを含む部品は断る
   * （画面が組み立てるパスなので普通は起きないが、起きたときに根の外を読み書きしない保険）。
   */
  private abs(path: string): string {
    const parts = path.split("/").filter(Boolean);
    for (const part of parts) {
      if (part === ".." || part === "." || part.includes("\\") || part.includes(":")) {
        throw new VaultError(L("パスが不正です", "The path is not valid"), path);
      }
    }
    if (parts.length === 0) return this.root;
    const base = this.root.endsWith(this.sep) ? this.root : this.root + this.sep;
    return base + parts.join(this.sep);
  }

  /** 存在の確認。確かめられなかった（許可が無い等）ときは投げる——「無い」と読んではいけない。 */
  private async has(abs: string, path: string): Promise<boolean> {
    try {
      return await this.fs.exists(abs);
    } catch (cause) {
      throw new VaultError(L(`ファイルを確かめられません: ${reason(cause)}`, `Could not check the file: ${reason(cause)}`), path, { cause });
    }
  }

  async list(dir: string): Promise<string[]> {
    const abs = this.abs(dir);
    // 無いフォルダだけが「空」。原稿フォルダの作りは人それぞれなので、
    // episodes/ が無いこと自体は異常ではない（設計書 5節）。
    // 許可切れなどは飲み込まない——「話数が 0 件」に見えると、原稿が消えたように見える。
    if (!(await this.has(abs, dir))) return [];
    try {
      const entries = await this.fs.readDir(abs);
      // 直下のファイルだけ。入れ子のフォルダは混ぜない（FakeVault・FsAccessVault と同じ契約）
      return entries.filter((e) => e.isFile).map((e) => e.name);
    } catch (cause) {
      throw new VaultError(L(`フォルダを読めません: ${reason(cause)}`, `Could not read the folder: ${reason(cause)}`), dir, { cause });
    }
  }

  async listDirs(dir: string): Promise<string[]> {
    const abs = this.abs(dir);
    // list と同じ：無いフォルダだけが「空」。許可切れなどは飲み込まない
    if (!(await this.has(abs, dir))) return [];
    try {
      const entries = await this.fs.readDir(abs);
      return entries.filter((e) => e.isDirectory && !isHiddenDirName(e.name)).map((e) => e.name);
    } catch (cause) {
      throw new VaultError(L(`フォルダを読めません: ${reason(cause)}`, `Could not read the folder: ${reason(cause)}`), dir, { cause });
    }
  }

  async read(path: string): Promise<string> {
    const abs = this.abs(path);
    try {
      // 中身をそのまま返す。改行も記法も触らない。
      return await this.fs.readTextFile(abs);
    } catch (cause) {
      throw new VaultError(L(`ファイルを開けません: ${reason(cause)}`, `Could not open the file: ${reason(cause)}`), path, { cause });
    }
  }

  async readBlob(path: string): Promise<Blob> {
    const abs = this.abs(path);
    try {
      const bytes = await this.fs.readFile(abs);
      return new Blob([bytes as BlobPart], { type: mimeOf(path) });
    } catch (cause) {
      throw new VaultError(L(`ファイルを開けません: ${reason(cause)}`, `Could not open the file: ${reason(cause)}`), path, { cause });
    }
  }

  async stat(path: string): Promise<FileStat> {
    const abs = this.abs(path);
    try {
      const info = await this.fs.stat(abs);
      // 更新時刻が取れないまま 0 などで返すと、「変わっていない」と読まれて外の変更を見逃す。断る
      if (info.mtime === null) throw new Error(L("更新時刻が取れません", "The modification time is not available"));
      return { mtimeMs: info.mtime.getTime(), size: info.size };
    } catch (cause) {
      throw new VaultError(L(`ファイルの状態を確かめられません: ${reason(cause)}`, `Could not check the file: ${reason(cause)}`), path, { cause });
    }
  }

  /**
   * フォルダの**直下**の変化を知らせる（入れ子は見ない）。OS の通知を 300 ms でまとめる。
   * 許可は fs のスコープ（ダイアログで選んだフォルダ）と、capabilities の
   * `fs:allow-watch` / `fs:allow-unwatch`。Rust 側は `tauri-plugin-fs` の `watch` 機能が要る。
   */
  async watch(dir: string, onChange: () => void): Promise<() => void> {
    const abs = this.abs(dir);
    try {
      return await this.fs.watch(abs, onChange, { delayMs: 300, recursive: false });
    } catch (cause) {
      throw new VaultError(L(`フォルダの変化を見張れません: ${reason(cause)}`, `Could not watch the folder for changes: ${reason(cause)}`), dir, { cause });
    }
  }

  /** 読めないときは「無い」とする：本文を保存する方が大事なので、BOM のために止めない。 */
  private async hasBom(abs: string): Promise<boolean> {
    try {
      return startsWithBom(await this.fs.readFile(abs));
    } catch {
      return false;
    }
  }

  async locate(ref: unknown): Promise<string | null> {
    if (typeof ref !== "string") return null;
    const slashed = (p: string) => p.replaceAll("\\", "/");
    const base = slashed(this.root).replace(/\/+$/, "") + "/";
    const path = slashed(ref);
    return path.toLowerCase().startsWith(base.toLowerCase()) ? path.slice(base.length) : null;
  }

  async write(path: string, text: string): Promise<void> {
    const abs = this.abs(path);
    // 作らない。先に確かめて、はっきりした理由を返す
    if (!(await this.has(abs, path))) throw new VaultError(L("ファイルがありません", "The file does not exist"), path);
    try {
      // create: false は確認と書き込みの隙間の保険（その間に消えても作らず失敗する）。
      // 既定は create: true なので、この指定を外すと「保存のつもりがファイルを作る」になる。
      await this.fs.writeTextFile(abs, keepBom(text, await this.hasBom(abs)), { create: false });
    } catch (cause) {
      throw new VaultError(L(`保存できません: ${reason(cause)}`, `Could not save: ${reason(cause)}`), path, { cause });
    }
  }

  /**
   * 新しいファイルを作る。既にあるなら断り、**中身には触れない**。
   *
   * 確認と作成のあいだの隙間は、`createNew: true`（「既にあれば失敗」を OS が
   * 一度で判定する）で埋める。原稿は OneDrive 越しに同期されるので、確認の直後に
   * 同名のファイルが届きうる。既定の書き込みは中身を空にしてしまうので、使わない。
   */
  async create(path: string, text: string): Promise<void> {
    const abs = this.abs(path);
    if (await this.has(abs, path)) throw new VaultError(L("同じ名前のファイルがあります", "A file with the same name already exists"), path);
    try {
      await this.fs.writeTextFile(abs, text, { createNew: true });
    } catch (cause) {
      // 隙間に同名が届いたなら、エラー文が OS の言語で来るので文面では判定できない。
      // 失敗の後でもう一度存在を見て、あれば「同じ名前」、無ければ元の理由を返す
      let appeared = false;
      try {
        appeared = await this.fs.exists(abs);
      } catch {
        // 確かめられなければ、元の理由を出す
      }
      if (appeared) throw new VaultError(L("同じ名前のファイルがあります", "A file with the same name already exists"), path, { cause });
      throw new VaultError(L(`作成できません: ${reason(cause)}`, `Could not create the file: ${reason(cause)}`), path, { cause });
    }
  }

  async createDir(path: string): Promise<void> {
    const abs = this.abs(path);
    if (await this.has(abs, path)) throw new VaultError(L("同じ名前のフォルダがあります", "A folder with the same name already exists"), path);
    try {
      await this.fs.mkdir(abs);
    } catch (cause) {
      throw new VaultError(L(`フォルダを作れません: ${reason(cause)}`, `Could not create the folder: ${reason(cause)}`), path, { cause });
    }
  }

  /** 直下に新しいフォルダを作り、それを根とする Vault を返す（新しい作品）。 */
  async createChild(name: string): Promise<TauriVault> {
    await this.createDir(name);
    return new TauriVault(this.abs(name), this.fs);
  }

  async rename(from: string, to: string): Promise<void> {
    const a = this.abs(from);
    const b = this.abs(to);
    if (!(await this.has(a, from))) throw new VaultError(L("ファイルがありません", "The file does not exist"), from);
    // 大文字小文字だけを変えるときは、行き先が「ある」と出るのが自分自身。それは通す
    if (a.toLowerCase() !== b.toLowerCase() && (await this.has(b, to))) {
      throw new VaultError(L("同じ名前のファイルがあります", "A file with the same name already exists"), to);
    }
    try {
      await this.fs.rename(a, b);
    } catch (cause) {
      throw new VaultError(L(`名前を変えられません: ${reason(cause)}`, `Could not rename: ${reason(cause)}`), from, { cause });
    }
  }

  async remove(path: string): Promise<void> {
    try {
      await this.fs.trash(this.abs(path));
    } catch (cause) {
      throw new VaultError(L(`削除できません: ${reason(cause)}`, `Could not delete: ${reason(cause)}`), path, { cause });
    }
  }
}

/**
 * パスと fs の組から Vault を作る（窓を通らない入口）。テストと、前回のフォルダを開く道が使う。
 * 画面は使わない。
 */
export function createTauriVault(root: string, fsApi: TauriFsApi): TauriVault {
  return new TauriVault(root, fsApi);
}

/**
 * 保存してあるパスのフォルダを、窓を出さずに開く。**開けなければ null**（失敗ではない）。
 * 消えた・動かした・許可が切れた、のどれでも、呼ぶ側は開始画面に戻れば足りる。
 */
export async function openVaultTauriAt(
  path: string,
  fsApi?: TauriFsApi
): Promise<TauriVault | null> {
  try {
    const fs = fsApi ?? (await realFsApi());
    // フォルダとして読めることを確かめる（ファイルや消えた場所、許可の無い場所はここで落ちる）
    await fs.readDir(path);
    return new TauriVault(path, fs);
  } catch {
    return null;
  }
}

/**
 * フォルダ選択の窓を出す。**利用者の操作（ボタン）の中から呼ぶ。**
 * 取り消されたら PickerCancelled（失敗ではない）。
 *
 * `recursive: true` が要る。窓で選んだフォルダは fs の許可に自動で加わるが、
 * 既定ではその**直下だけ**で、episodes/ や挿絵のフォルダの中身は禁止のままになる。
 */
export async function openVaultTauri(): Promise<TauriVault> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false, recursive: true });
  if (picked === null) throw new PickerCancelled();
  return new TauriVault(picked, await realFsApi());
}

/**
 * 新しい作品のフォルダを作って開く。置き場所を窓で選ばせ、その直下に name のフォルダを作る。
 * 取り消されたら PickerCancelled。**fs の許可は、選ばれた置き場所ごと加わる**（dialog プラグインの作り）。
 */
export async function createWorkTauri(name: string): Promise<TauriVault> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { documentDir } = await import("@tauri-apps/api/path");
  const picked = await open({
    directory: true,
    multiple: false,
    recursive: true,
    title: L(`「${name}」を置く場所を選んでください`, `Choose where to put “${name}”`),
    // 取れなくても、窓が前回の場所で開くだけ
    defaultPath: await documentDir().catch(() => undefined),
  });
  if (picked === null) throw new PickerCancelled();
  return new TauriVault(picked, await realFsApi()).createChild(name);
}
