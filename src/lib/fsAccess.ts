import { keepBom, startsWithBom } from "./bom";
import { VaultError, isHiddenDirName, type FileStat, type Vault } from "./vault";
import { L } from "./i18n";

/**
 * File System Access API での Vault（設計書 8節）。
 *
 * **後から Tauri や Electron に載せ替えるとき、書き直すのはこのファイルだけ。**
 * 画面はここを直接見ない——`openVault()` の返り値（Vault）だけを見る。
 */

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

/** 失敗の理由を人に見せる形にする。DOMException の name が原因の手がかり。 */
function reason(cause: unknown): string {
  if (cause instanceof DOMException) {
    if (cause.name === "NotAllowedError") return L("書き込みの許可がありません。フォルダを選び直して「編集を許可」してください", "No permission to write. Choose the folder again and allow editing.");
    if (cause.name === "NoModificationAllowedError") return L("他のアプリがこのファイルを掴んでいます", "Another app is holding this file");
    if (cause.name === "NotFoundError") return L("ファイルが見つかりません", "The file was not found");
    if (cause.name === "QuotaExceededError") return L("ディスクに空きがありません。空きを作ってから、もう一度試してください", "The disk is full. Free some space and try again.");
    return cause.name;
  }
  // message が空の Error は珍しくない。空の括弧を見せるくらいなら name を出す。
  return cause instanceof Error ? cause.message || cause.name : String(cause);
}

/** 利用者が選択の窓を閉じた（失敗ではない）。 */
export class PickerCancelled extends Error {
  constructor() {
    super(L("フォルダの選択が取り消されました", "Folder selection was cancelled"));
    this.name = "PickerCancelled";
  }
}

class FsAccessVault implements Vault {
  // 引数プロパティ（constructor(private readonly root: ...)）は使えない。
  // tsconfig の erasableSyntaxOnly が禁じている（Task 3 で判明）。
  private readonly root: FileSystemDirectoryHandle;

  constructor(root: FileSystemDirectoryHandle) {
    this.root = root;
  }

  get name(): string {
    return this.root.name;
  }

  /**
   * 選ばれたフォルダのハンドル。最近開いたフォルダ（lib/recentFolders.ts）が IndexedDB に入れて、
   * 次に開くときの入口にする。デスクトップ版の `rootPath` に当たる。
   */
  get rootHandle(): FileSystemDirectoryHandle {
    return this.root;
  }

  /** "episodes/第01話_雨.txt" を辿って、親フォルダと末尾の名前に分ける。 */
  private async resolve(
    path: string
  ): Promise<{ dir: FileSystemDirectoryHandle; name: string }> {
    const parts = path.split("/").filter(Boolean);
    const name = parts.pop();
    if (!name) throw new VaultError(L("パスが空です", "The path is empty"), path);

    let dir = this.root;
    for (const part of parts) {
      try {
        // options を渡さない＝既定の create: false。「作らない」を引数ではなく
        // 構造で守る——create を渡せる形にしておくと、いつか true が渡される。
        dir = await dir.getDirectoryHandle(part);
      } catch (cause) {
        // 理由を必ず添える。ここは read / write の両方が通る道なので、
        // 「見つかりません」と言い切ると、権限が切れただけのときに作者を
        // ファイルの在処探しへ向かわせてしまう（list() の同じ箇所と揃える）。
        throw new VaultError(L(`フォルダ「${part}」を開けません: ${reason(cause)}`, `Could not open the folder “${part}”: ${reason(cause)}`), path, { cause });
      }
    }
    return { dir, name };
  }

  /**
   * dir のハンドルを辿る。**無いフォルダだけが null**（list / listDirs はそれを「空」と読む）。
   * 原稿フォルダの作りは人それぞれなので、episodes/ が無いこと自体は異常ではない（設計書 5節）。
   * 権限切れや型違いは飲み込まない——「話数が 0 件」に見えると、作者には原稿が消えたように見える。
   */
  private async openDir(dir: string): Promise<FileSystemDirectoryHandle | null> {
    const parts = dir.split("/").filter(Boolean);
    let handle = this.root;
    for (const part of parts) {
      try {
        handle = await handle.getDirectoryHandle(part);
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "NotFoundError") return null;
        throw new VaultError(L(`フォルダ「${part}」を開けません: ${reason(cause)}`, `Could not open the folder “${part}”: ${reason(cause)}`), dir, { cause });
      }
    }
    return handle;
  }

  async list(dir: string): Promise<string[]> {
    const handle = await this.openDir(dir);
    if (handle === null) return [];

    const out: string[] = [];
    try {
      for await (const [name, entry] of handle.entries()) {
        // 直下のファイルだけ。入れ子の中身は混ぜない（FakeVault と同じ契約）
        if (entry.kind === "file") out.push(name);
      }
    } catch (cause) {
      throw new VaultError(L(`フォルダを読めません: ${reason(cause)}`, `Could not read the folder: ${reason(cause)}`), dir, { cause });
    }
    return out;
  }

  async listDirs(dir: string): Promise<string[]> {
    const handle = await this.openDir(dir);
    if (handle === null) return [];

    const out: string[] = [];
    try {
      for await (const [name, entry] of handle.entries()) {
        if (entry.kind === "directory" && !isHiddenDirName(name)) out.push(name);
      }
    } catch (cause) {
      throw new VaultError(L(`フォルダを読めません: ${reason(cause)}`, `Could not read the folder: ${reason(cause)}`), dir, { cause });
    }
    return out;
  }

  async read(path: string): Promise<string> {
    const { dir, name } = await this.resolve(path);
    let file: File;
    try {
      const handle = await dir.getFileHandle(name);
      file = await handle.getFile();
    } catch (cause) {
      throw new VaultError(L(`ファイルを開けません: ${reason(cause)}`, `Could not open the file: ${reason(cause)}`), path, { cause });
    }
    try {
      // 中身をそのまま返す。改行も記法も触らない。
      return await file.text();
    } catch (cause) {
      throw new VaultError(L(`ファイルを読めません: ${reason(cause)}`, `Could not read the file: ${reason(cause)}`), path, { cause });
    }
  }

  async readBlob(path: string): Promise<Blob> {
    const { dir, name } = await this.resolve(path);
    try {
      // options を渡さない（作らない）。getFile() の File はそのまま Blob
      const handle = await dir.getFileHandle(name);
      return await handle.getFile();
    } catch (cause) {
      throw new VaultError(L(`ファイルを開けません: ${reason(cause)}`, `Could not open the file: ${reason(cause)}`), path, { cause });
    }
  }

  async stat(path: string): Promise<FileStat> {
    const { dir, name } = await this.resolve(path);
    try {
      // options を渡さない（作らない）。lastModified はミリ秒の整数
      const file = await (await dir.getFileHandle(name)).getFile();
      return { mtimeMs: file.lastModified, size: file.size };
    } catch (cause) {
      throw new VaultError(L(`ファイルの状態を確かめられません: ${reason(cause)}`, `Could not check the file: ${reason(cause)}`), path, { cause });
    }
  }

  // watch は実装しない（File System Access API には変化の通知が無い）。
  // 画面は watch が無いとき、窓に戻ったときなどに list / stat で見に行く。

  async write(path: string, text: string): Promise<void> {
    const { dir, name } = await this.resolve(path);
    try {
      const handle = await dir.getFileHandle(name);
      const head = await (await handle.getFile()).slice(0, 3).arrayBuffer();
      // 書き切ってから閉じる。閉じる前に落ちれば元のファイルは無傷。
      const writable = await handle.createWritable();
      await writable.write(keepBom(text, startsWithBom(new Uint8Array(head))));
      await writable.close();
    } catch (cause) {
      throw new VaultError(L(`保存できません: ${reason(cause)}`, `Could not save: ${reason(cause)}`), path, { cause });
    }
  }

  /**
   * 新しいファイルを作る。**ファイルを `create: true` で開くのはここだけ**（フォルダは createDir）。
   * write() と resolve() に create を渡せる形を持たせると、いつか「保存のつもりが
   * ファイルを作る」「読むつもりがフォルダを作る」が起きる。作る道を一本に絞り、
   * しかも先に存在を確かめて、あるなら断る（getFileHandle の create: true は
   * 既存でもそのハンドルを返すので、素通しにすると同名の話を空で上書きしてしまう）。
   *
   * **存在の確認と作成のあいだには隙間がある。** 原稿は OneDrive 越しに同期されるので、
   * 確認の直後に同名のファイルが届くことがありうる。そこへ createWritable() を
   * 素直に開くと、既定の（keepExistingData: false）では開いた時点で中身が空にされ、
   * 届いた原稿が失われる。だから隙間に落ちても壊れない形にしてある。
   *  - 空のファイルを作るだけなら writable を**開かない**。create: true の
   *    getFileHandle だけで空のファイルができ、既存のファイルには触らない。
   *  - 中身を書くときは、作ったハンドルが本当に空（size 0）だと確かめてから、
   *    keepExistingData: true で開く。空でなければ、隙間に他人が作ったものなので断る。
   */
  create(path: string, text: string): Promise<void> {
    return this.createWith(path, text);
  }

  private async createWith(path: string, body: string | Blob): Promise<void> {
    const { dir, name } = await this.resolve(path);

    let exists = true;
    try {
      await dir.getFileHandle(name);
    } catch (cause) {
      // 無いことだけが「作ってよい」。権限切れなどを「無い」と読んではいけない
      if (cause instanceof DOMException && cause.name === "NotFoundError") {
        exists = false;
      } else {
        throw new VaultError(L(`ファイルを確かめられません: ${reason(cause)}`, `Could not check the file: ${reason(cause)}`), path, { cause });
      }
    }
    if (exists) throw new VaultError(L("同じ名前のファイルがあります", "A file with the same name already exists"), path);

    try {
      const handle = await dir.getFileHandle(name, { create: true });
      // 隙間に届いた既存ファイルなら中身がある。空のファイルを作るだけの場合も、
      // 呼んだ側は「新しく作った」つもりで開くので、既存と取り違えたまま返さない。
      if ((await handle.getFile()).size > 0) {
        throw new VaultError(L("同じ名前のファイルがあります", "A file with the same name already exists"), path);
      }
      if (typeof body === "string" ? body !== "" : body.size > 0) {
        const writable = await handle.createWritable({ keepExistingData: true });
        await writable.write(body);
        await writable.close();
      }
    } catch (cause) {
      if (cause instanceof VaultError) throw cause;
      throw new VaultError(L(`作成できません: ${reason(cause)}`, `Could not create the file: ${reason(cause)}`), path, { cause });
    }
  }

  async locate(ref: unknown): Promise<string | null> {
    if (typeof ref !== "object" || ref === null) return null;
    return (await this.root.resolve(ref as FileSystemHandle))?.join("/") ?? null;
  }

  async createDir(path: string): Promise<void> {
    await this.makeDir(path);
  }

  private async makeDir(path: string): Promise<FileSystemDirectoryHandle> {
    const { dir, name } = await this.resolve(path);
    try {
      await dir.getDirectoryHandle(name);
    } catch (cause) {
      const kind = cause instanceof DOMException ? cause.name : "";
      // 同じ名前の**ファイル**があるときは TypeMismatchError
      if (kind === "TypeMismatchError") throw new VaultError(L("同じ名前のファイルがあります", "A file with the same name already exists"), path, { cause });
      // 無いことだけが「作ってよい」（createWith と同じ）
      if (kind !== "NotFoundError") throw new VaultError(L(`フォルダを確かめられません: ${reason(cause)}`, `Could not check the folder: ${reason(cause)}`), path, { cause });
      try {
        return await dir.getDirectoryHandle(name, { create: true });
      } catch (e) {
        throw new VaultError(L(`フォルダを作れません: ${reason(e)}`, `Could not create the folder: ${reason(e)}`), path, { cause: e });
      }
    }
    throw new VaultError(L("同じ名前のフォルダがあります", "A folder with the same name already exists"), path);
  }

  /** 直下に新しいフォルダを作り、それを根とする Vault を返す（新しい作品）。 */
  async createChild(name: string): Promise<Vault> {
    return new FsAccessVault(await this.makeDir(name));
  }

  /**
   * File System Access API には、手元のフォルダのファイルの改名が無い（move は環境による）。
   * 新しい名前で写し、**中身が同じだと確かめてから**元を消す。途中で失敗しても元は残る。
   * 文字として読むと、UTF-8 でないファイルや先頭の BOM が変わってしまう。バイトのまま写して比べる。
   */
  async rename(from: string, to: string): Promise<void> {
    const body = await (await this.readBlob(from)).arrayBuffer();
    await this.createWith(to, new Blob([body]));
    const a = new Uint8Array(body);
    const b = new Uint8Array(await (await this.readBlob(to)).arrayBuffer());
    if (a.length !== b.length || a.some((x, i) => x !== b[i])) throw new VaultError(L("写した中身が元と違います。元のファイルは残しました", "The copy does not match the original. The original file was kept."), to);
    await this.remove(from);
  }

  async remove(path: string): Promise<void> {
    const { dir, name } = await this.resolve(path);
    try {
      await dir.removeEntry(name);
    } catch (cause) {
      throw new VaultError(L(`削除できません: ${reason(cause)}`, `Could not delete: ${reason(cause)}`), path, { cause });
    }
  }
}

/**
 * ハンドルから Vault を作る。openVault の窓（ユーザー操作が要る）を通らずに
 * 組み立てられる入口で、テストが手書きのハンドルを渡すためにある。画面は使わない。
 */
export function vaultFromHandle(root: FileSystemDirectoryHandle): Vault {
  return new FsAccessVault(root);
}

/**
 * フォルダ選択の窓を出す。**利用者の操作（ボタン）の中からしか呼べない。**
 * 取り消されたら PickerCancelled を投げる——これは失敗ではないので、
 * 呼ぶ側は赤を出さずに黙って戻ること。
 */
export async function openVault(): Promise<Vault> {
  return new FsAccessVault(await pickDirectory());
}

/** 新しい作品のフォルダを作って開く。置き場所を窓で選ばせ、その直下に作る。取り消しは PickerCancelled。 */
export async function createWork(name: string): Promise<Vault> {
  return new FsAccessVault(await pickDirectory()).createChild(name);
}

async function pickDirectory(): Promise<FileSystemDirectoryHandle> {
  if (!isFileSystemAccessSupported()) {
    throw new Error(
      L("このブラウザはフォルダを開けません。Edge か Chrome で開いてください", "This browser cannot open folders. Please use Edge or Chrome.")
    );
  }
  try {
    return await window.showDirectoryPicker({ mode: "readwrite" });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") {
      throw new PickerCancelled();
    }
    throw cause;
  }
}
