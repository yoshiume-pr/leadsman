/**
 * 原稿フォルダへの入口。**これがファイル層の唯一の形**（設計書 8節）。
 *
 * 後から Tauri や Electron に載せるとき、書き直すのはこの形を満たす実装
 * だけで済む。だから画面はここだけを見て、ブラウザの API を直接呼ばない。
 *
 * パスは "episodes/第01話_雨.txt" のような文字列。ブラウザの型
 * （FileSystemDirectoryHandle など）をこの形に出さないこと——出した瞬間、
 * 載せ替えが全画面の書き直しになる。
 */

export class VaultError extends Error {
  /** 失敗したパス。画面が「どのファイルか」を出すために持つ。 */
  readonly path: string;

  constructor(
    message: string,
    path: string,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "VaultError";
    this.path = path;
  }
}

/**
 * 階層に出さないフォルダ名。.git などの隠しフォルダと node_modules は原稿の置き場ではなく、
 * 出すと木が膨らんで本題のフォルダが埋もれる。どの Vault も listDirs でこれを除く（契約の一部）。
 */
export function isHiddenDirName(name: string): boolean {
  return name.startsWith(".") || name === "node_modules";
}

export interface Vault {
  /** 画面に出す名前（フォルダ名）。 */
  readonly name: string;
  /**
   * dir の**直下**のファイル名。入れ子の中身は含めない。無ければ空。
   * 順序は保証しない。並べ替えは呼び出し側で行う。
   */
  list(dir: string): Promise<string[]>;
  /**
   * dir の**直下**のフォルダ名。入れ子の中は含めない。無ければ空。順序は保証しない。
   * isHiddenDirName に当たるもの（.git・node_modules など）は含めない。
   * フォルダの階層を出す画面が、開かれたとき（▸）に一段ずつ読むために使う。
   */
  listDirs(dir: string): Promise<string[]>;
  /** 中身をそのまま返す。無ければ VaultError。 */
  read(path: string): Promise<string>;
  /**
   * 中身をバイト列のまま返す（挿絵などの画像用）。無ければ VaultError。
   * **読むだけ**——read と同じく作らない。
   */
  readBlob(path: string): Promise<Blob>;
  /**
   * 上書き保存。作らない・消さない。いまのファイルが BOM つきなら、付けたまま書く
   * （read は BOM を落として返す。lib/bom.ts）。
   */
  write(path: string, text: string): Promise<void>;
  /**
   * 新しいファイルを作る。**既にあるなら VaultError で断り、中身には触れない**
   * （同名の話を空で上書きすれば、原稿がそのまま消える）。
   * フォルダは作らない——親が無ければ失敗する。
   */
  create(path: string, text: string): Promise<void>;
  /**
   * 空のフォルダを一つ作る。**既にあるなら VaultError で断る**（中身のあるフォルダを
   * 「新しい」ものとして見せない）。親のフォルダは作らない。
   */
  createDir(path: string): Promise<void>;
  /**
   * 保存の窓で選ばれたファイル（SavedFile.ref）が、このフォルダの中にあるなら、そのパス。外なら null。
   */
  locate?(ref: unknown): Promise<string | null>;
  /**
   * 名前を変える。from と to は**同じフォルダ**。to が既にあるなら VaultError で断り、
   * どちらの中身にも触れない。中身は変えない。
   */
  rename(from: string, to: string): Promise<void>;
  /** 消す。デスクトップ版は OS のごみ箱へ移す。ブラウザ版は戻せない。無ければ VaultError。 */
  remove(path: string): Promise<void>;
  /**
   * ファイルの更新時刻（エポックからのミリ秒）と大きさ。無ければ VaultError。
   * **読み込み・保存したときの値と比べて、外で書き換えられたかを知るための目印。**
   * 比べるだけなので、時計の正しさは問わない（同じファイルの前回の値と違うかどうか）。
   */
  stat(path: string): Promise<FileStat>;
  /**
   * dir の**直下**の変化（追加・改名・削除・書き換え）を知らせる。**無い環境もある**
   * （ブラウザ版の File System Access API には変化の通知が無い）ので省略できる——
   * 呼ぶ側は無いときに「窓に戻ったとき」などの契機で自分で見に行く。
   * 返す関数で監視をやめる。通知は**多めに来てよい**（自分の保存でも来る）。
   * 何が変わったかは伝えない。受けた側が list / stat で確かめ直す。
   */
  watch?(dir: string, onChange: () => void): Promise<() => void>;
}

export interface FileStat {
  mtimeMs: number;
  size: number;
}

/**
 * テスト用。**本物と同じ契約を守る**こと——ここがずれると、テストが緑
 * なのに実機で壊れる。
 */
export class FakeVault implements Vault {
  readonly name = "テスト用フォルダ";
  // 文字列は原稿、Uint8Array は画像など。実物（ファイル）はどちらも同じバイト列なので、
  // 偽物も「どちらで読んでも読める」ようにしておく。
  private readonly files: Map<string, string | Uint8Array>;
  // 更新時刻。書く・作る・外から触る、のたびに**必ず進める**（同じ内容で上書きしても変わる——
  // 実物の OS もそう）。実時計は使わない：同じミリ秒に二度書いたテストが「変わっていない」と読まれる。
  private readonly mtimes = new Map<string, number>();
  private clock = 1_000_000;
  private readonly watchers = new Set<{ dir: string; onChange: () => void }>();
  // 中身のないフォルダ。ファイルのパスが暗黙にフォルダを作るので、空のフォルダだけ別に持つ
  private readonly emptyDirs = new Set<string>();

  constructor(files: Record<string, string | Uint8Array> = {}) {
    // バイト列は写しを持つ。呼び出し側の配列があとで変わっても、偽物の中身は動かない
    this.files = new Map(
      Object.entries(files).map(([path, body]) => [path, typeof body === "string" ? body : body.slice()])
    );
    for (const path of this.files.keys()) this.mtimes.set(path, ++this.clock);
  }

  /** パスの親フォルダ（"" は根）。list と同じく区切りは "/"。 */
  private static parentOf(path: string): string {
    const parts = path.split("/").filter(Boolean);
    parts.pop();
    return parts.join("/");
  }

  /** テスト用：中身のないフォルダを足す（実物には空のフォルダがある）。 */
  mkdir(dir: string): void {
    const path = dir.split("/").filter(Boolean).join("/");
    if (path !== "") this.emptyDirs.add(path);
  }

  private changed(path: string): void {
    const parent = FakeVault.parentOf(path);
    for (const w of this.watchers) {
      // watch の dir も list と同じく正規化して比べる（末尾の / や "" を揃える）
      if (w.dir === parent) w.onChange();
    }
  }

  /**
   * テスト用：**外のプロセスがファイルを書いた（無ければ作った）**ことにする。
   * write と違い、無いファイルも作れ、更新時刻が進み、監視へ通知が飛ぶ。
   * アプリの write / create はこの経路を通らない（通ると「自分の保存」と区別できない）。
   * text を省くと**中身はそのままで更新時刻だけ**を進める。
   */
  touch(path: string, text?: string): void {
    // text を省くと中身はそのままで更新時刻だけ進む（OneDrive などが時刻だけ書き換える状況）。
    // 無いファイルは作れない：中身を決められない
    if (text === undefined && !this.files.has(path)) throw new VaultError("ファイルがありません", path);
    if (text !== undefined) this.files.set(path, text);
    this.mtimes.set(path, ++this.clock);
    this.changed(path);
  }

  /** テスト用：外のプロセスがファイルを消した（改名で消えたように見える）ことにする。 */
  externalRemove(path: string): void {
    this.files.delete(path);
    this.mtimes.delete(path);
    this.changed(path);
  }

  async stat(path: string): Promise<FileStat> {
    const body = this.files.get(path);
    if (body === undefined) throw new VaultError("ファイルがありません", path);
    return {
      mtimeMs: this.mtimes.get(path) ?? 0,
      // 実物の size はバイト数。文字列は UTF-8 で数える
      size: typeof body === "string" ? new TextEncoder().encode(body).length : body.length,
    };
  }

  async watch(dir: string, onChange: () => void): Promise<() => void> {
    const entry = { dir: dir.split("/").filter(Boolean).join("/"), onChange };
    this.watchers.add(entry);
    return () => {
      this.watchers.delete(entry);
    };
  }

  async list(dir: string): Promise<string[]> {
    // FsAccessVault と同じ扱い: "" は根、末尾の / は無視する。
    const parts = dir.split("/").filter(Boolean);
    const prefix = parts.length === 0 ? "" : `${parts.join("/")}/`;
    const out: string[] = [];
    for (const path of this.files.keys()) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      // 入れ子のフォルダの中身は直下ではない
      if (rest.includes("/")) continue;
      out.push(rest);
    }
    return out;
  }

  async listDirs(dir: string): Promise<string[]> {
    // list と同じ扱い: "" は根、末尾の / は無視する。
    const parts = dir.split("/").filter(Boolean);
    const prefix = parts.length === 0 ? "" : `${parts.join("/")}/`;
    const out = new Set<string>();
    // ファイルのパスの途中にあるフォルダ名と、空のフォルダの両方から拾う
    for (const path of [...this.files.keys(), ...[...this.emptyDirs].map((d) => `${d}/`)]) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (slash <= 0) continue; // 直下のファイル（スラッシュなし）か、空の名前
      const name = rest.slice(0, slash);
      if (!isHiddenDirName(name)) out.add(name);
    }
    return [...out];
  }

  async read(path: string): Promise<string> {
    const text = this.files.get(path);
    // 無いファイルを空文字で返すと、保存で原稿を空にできてしまう
    if (text === undefined) throw new VaultError("ファイルがありません", path);
    // 画像などを read() したときは、実物の File.text() と同じく UTF-8 として読む
    // （読めないバイトは置換文字になる。投げない）。
    return typeof text === "string" ? text : new TextDecoder().decode(text);
  }

  async readBlob(path: string): Promise<Blob> {
    const body = this.files.get(path);
    if (body === undefined) throw new VaultError("ファイルがありません", path);
    // slice() で写しを渡す。呼び出し側が触っても偽物の中身が変わらないように
    // （実物の getFile() も、その時点の内容の Blob を返す）
    return new Blob([typeof body === "string" ? body : body.slice()]);
  }

  async write(path: string, text: string): Promise<void> {
    // 実物は無いファイルを作らない。偽物も同じ契約でなければ、テストが緑なのに実機で落ちる
    if (!this.files.has(path)) throw new VaultError("ファイルがありません", path);
    this.files.set(path, text);
    this.mtimes.set(path, ++this.clock);
    // 実物の監視は自分の保存でも通知する。偽物も同じにして、受け側が自分の書き込みを外の変更と取り違えないか試せるようにする
    this.changed(path);
  }

  async create(path: string, text: string): Promise<void> {
    // 偽物はフォルダを持たない（ファイルのパスが暗黙にフォルダを作る）ので、
    // 「親が無ければ失敗」の側は再現しない。「既にあれば断る」だけが契約の核。
    if (this.files.has(path)) throw new VaultError("同じ名前のファイルがあります", path);
    this.files.set(path, text);
    this.mtimes.set(path, ++this.clock);
    this.changed(path);
  }

  async createDir(path: string): Promise<void> {
    const taken =
      this.emptyDirs.has(path) || [...this.files.keys()].some((f) => f === path || f.startsWith(`${path}/`));
    if (taken) throw new VaultError("同じ名前のフォルダがあります", path);
    this.mkdir(path);
  }

  async rename(from: string, to: string): Promise<void> {
    const body = this.files.get(from);
    if (body === undefined) throw new VaultError("ファイルがありません", from);
    if (this.files.has(to)) throw new VaultError("同じ名前のファイルがあります", to);
    this.files.set(to, body);
    this.mtimes.set(to, this.mtimes.get(from) ?? 0);
    this.files.delete(from);
    this.mtimes.delete(from);
    this.changed(to);
  }

  async remove(path: string): Promise<void> {
    if (!this.files.has(path)) throw new VaultError("ファイルがありません", path);
    this.externalRemove(path);
  }
}
