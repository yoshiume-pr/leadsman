import { describe, expect, it } from "vitest";
import { vaultFromHandle } from "./fsAccess";
import { VaultError } from "./vault";

/**
 * File System Access API の手書きの模型。ブラウザの実物ではないが、
 * この変更が守りたい振る舞いだけを実物どおりにしてある:
 *  - getFileHandle(name) は無ければ NotFoundError、{create:true} は既存でもそのハンドルを返す
 *  - createWritable() は keepExistingData が無ければ**開いた時点で**中身を空にする
 *    （実物は close まで反映しないが、「開いた＝既存が危ない」ことを検出できれば足りる）
 */
class MockFile {
  content: string;
  /** getFile().lastModified。テストが手で動かす（実物は書き込みで進む） */
  lastModified = 1_700_000_000_000;
  constructor(content: string) {
    this.content = content;
  }
  /** createWritable を何回開いたか。空のファイルを作るだけなら 0 のはず。 */
  writableOpened = 0;
}

class MockFileHandle {
  readonly kind = "file";
  private readonly file: MockFile;
  constructor(file: MockFile) {
    this.file = file;
  }
  async getFile() {
    const content = this.file.content;
    return Object.assign(new Blob([content]), { lastModified: this.file.lastModified });
  }
  async createWritable(options?: { keepExistingData?: boolean }) {
    this.file.writableOpened++;
    if (!options?.keepExistingData) this.file.content = "";
    let buf = this.file.content;
    return {
      write: async (data: string) => { buf += data; },
      close: async () => { this.file.content = buf; },
    };
  }
}

interface DirOptions {
  /** 最初の存在確認（create なし）にだけ NotFound と答える——確認と作成の隙間を再現する。 */
  hideFromFirstProbe?: boolean;
  /** create なしの getFileHandle が投げる例外（NotFound 以外）。 */
  probeError?: DOMException;
}

class MockDirectory {
  readonly kind = "directory";
  readonly name = "root";
  readonly files = new Map<string, MockFile>();
  private probed = false;
  private readonly options: DirOptions;
  constructor(options: DirOptions = {}) {
    this.options = options;
  }

  async getDirectoryHandle(): Promise<never> {
    throw new DOMException("none", "NotFoundError");
  }

  async getFileHandle(name: string, opts?: { create?: boolean }) {
    if (opts?.create) {
      let f = this.files.get(name);
      if (!f) { f = new MockFile(""); this.files.set(name, f); }
      return new MockFileHandle(f);
    }
    if (this.options.probeError) throw this.options.probeError;
    const hidden = this.options.hideFromFirstProbe && !this.probed;
    this.probed = true;
    const f = this.files.get(name);
    if (!f || hidden) throw new DOMException("none", "NotFoundError");
    return new MockFileHandle(f);
  }
}

const vaultOf = (dir: MockDirectory) => vaultFromHandle(dir as unknown as FileSystemDirectoryHandle);

describe("FsAccessVault.create", () => {
  it("無いファイルは空で作る（writable は開かない）", async () => {
    const dir = new MockDirectory();
    await vaultOf(dir).create("第01話_雨.txt", "");
    const f = dir.files.get("第01話_雨.txt");
    expect(f?.content).toBe("");
    expect(f?.writableOpened).toBe(0);
  });

  it("中身つきで作れる", async () => {
    const dir = new MockDirectory();
    await vaultOf(dir).create("第01話_雨.txt", "本文");
    expect(dir.files.get("第01話_雨.txt")?.content).toBe("本文");
  });

  it("既にあれば断り、中身には触らない", async () => {
    const dir = new MockDirectory();
    dir.files.set("第01話_雨.txt", new MockFile("原稿"));
    await expect(vaultOf(dir).create("第01話_雨.txt", "")).rejects.toThrow("同じ名前のファイルがあります");
    await expect(vaultOf(dir).create("第01話_雨.txt", "別")).rejects.toThrow(VaultError);
    expect(dir.files.get("第01話_雨.txt")?.content).toBe("原稿");
    expect(dir.files.get("第01話_雨.txt")?.writableOpened).toBe(0);
  });

  it("NotFound 以外の例外を「無い」と読まない（作らずに断る）", async () => {
    const dir = new MockDirectory({ probeError: new DOMException("denied", "NotAllowedError") });
    await expect(vaultOf(dir).create("第01話_雨.txt", "")).rejects.toThrow("ファイルを確かめられません");
    expect(dir.files.size).toBe(0);
  });

  it("確認のあとで同名のファイルが届いても（空で作る場合）原稿は無傷", async () => {
    const dir = new MockDirectory({ hideFromFirstProbe: true });
    dir.files.set("第01話_雨.txt", new MockFile("同期で届いた原稿"));
    await expect(vaultOf(dir).create("第01話_雨.txt", "")).rejects.toThrow("同じ名前のファイルがあります");
    expect(dir.files.get("第01話_雨.txt")?.content).toBe("同期で届いた原稿");
    expect(dir.files.get("第01話_雨.txt")?.writableOpened).toBe(0);
  });

  it("確認のあとで同名のファイルが届いても（中身つきで作る場合）原稿は無傷", async () => {
    const dir = new MockDirectory({ hideFromFirstProbe: true });
    dir.files.set("第01話_雨.txt", new MockFile("同期で届いた原稿"));
    await expect(vaultOf(dir).create("第01話_雨.txt", "新")).rejects.toThrow("同じ名前のファイルがあります");
    expect(dir.files.get("第01話_雨.txt")?.content).toBe("同期で届いた原稿");
    expect(dir.files.get("第01話_雨.txt")?.writableOpened).toBe(0);
  });
});

describe("FsAccessVault.stat", () => {
  it("更新時刻と大きさ（バイト数）を返す", async () => {
    const dir = new MockDirectory();
    const f = new MockFile("原稿");
    f.lastModified = 1_700_000_123_456;
    dir.files.set("第01話_雨.txt", f);
    expect(await vaultOf(dir).stat("第01話_雨.txt")).toEqual({ mtimeMs: 1_700_000_123_456, size: 6 });
  });

  it("無いファイルは作らずに VaultError", async () => {
    const dir = new MockDirectory();
    await expect(vaultOf(dir).stat("無い.txt")).rejects.toBeInstanceOf(VaultError);
    expect(dir.files.size).toBe(0);
  });

  it("watch は持たない（呼ぶ側は窓に戻ったときに見に行く）", () => {
    expect(vaultOf(new MockDirectory()).watch).toBeUndefined();
  });
});

/** listDirs 用の模型。entries() と getDirectoryHandle だけを実物どおりにする。 */
class TreeDir {
  readonly kind = "directory";
  readonly name: string;
  readonly children: Record<string, TreeDir | "file">;
  private readonly failWith?: DOMException;
  constructor(name: string, children: Record<string, TreeDir | "file"> = {}, failWith?: DOMException) {
    this.name = name;
    this.children = children;
    this.failWith = failWith;
  }
  async getDirectoryHandle(name: string) {
    if (this.failWith) throw this.failWith;
    const c = this.children[name];
    if (!c || c === "file") throw new DOMException("none", "NotFoundError");
    return c;
  }
  async *entries(): AsyncGenerator<[string, { kind: string }]> {
    for (const [name, c] of Object.entries(this.children)) {
      yield [name, c === "file" ? { kind: "file" } : c];
    }
  }
}

describe("FsAccessVault.listDirs", () => {
  const root = () =>
    new TreeDir("root", {
      "メモ.txt": "file",
      episodes: new TreeDir("episodes", { "第01話_雨.txt": "file", old: new TreeDir("old") }),
      ".git": new TreeDir(".git"),
      node_modules: new TreeDir("node_modules"),
      本文: new TreeDir("本文"),
    });
  const v = (d: TreeDir) => vaultFromHandle(d as unknown as FileSystemDirectoryHandle);

  it("直下のフォルダ名だけ（ファイルは含めない）。隠しフォルダと node_modules は除く", async () => {
    expect((await v(root()).listDirs("")).sort()).toEqual(["episodes", "本文"]);
    expect(await v(root()).listDirs("episodes")).toEqual(["old"]);
  });

  it("list は直下のファイルだけ（フォルダは含めない）", async () => {
    expect(await v(root()).list("episodes")).toEqual(["第01話_雨.txt"]);
  });

  it("無いフォルダは空。許可切れなどは VaultError（空にしない）", async () => {
    expect(await v(root()).listDirs("無い/深い")).toEqual([]);
    const denied = new TreeDir("root", {}, new DOMException("denied", "NotAllowedError"));
    await expect(v(denied).listDirs("a")).rejects.toBeInstanceOf(VaultError);
  });
});

describe("FsAccessVault.rename / remove", () => {
  /** 中身をバイトで持つ、改名と削除のための小さな模型。 */
  const byteDir = (init: Record<string, number[]>, spoil = false) => {
    const files = new Map(Object.entries(init).map(([k, v]) => [k, new Uint8Array(v)]));
    const none = () => new DOMException("none", "NotFoundError");
    const dir = {
      kind: "directory", name: "root",
      async getFileHandle(name: string, o?: { create?: boolean }) {
        if (!files.has(name)) {
          if (!o?.create) throw none();
          files.set(name, new Uint8Array());
        }
        return {
          getFile: async () => new Blob([files.get(name)!]),
          createWritable: async () => ({
            write: async (b: Blob) => {
              const got = new Uint8Array(await b.arrayBuffer());
              files.set(name, spoil ? got.slice(1) : got);
            },
            close: async () => {},
          }),
        };
      },
      async removeEntry(name: string) {
        if (!files.delete(name)) throw none();
      },
    };
    return { files, vault: vaultFromHandle(dir as unknown as FileSystemDirectoryHandle) };
  };
  // BOM と、UTF-8 として読めない Shift_JIS の「霧」
  const BYTES = [0xef, 0xbb, 0xbf, 0x96, 0xb6];

  it("BOM も UTF-8 でない中身も、バイトのまま移る", async () => {
    const { files, vault } = byteDir({ "a.txt": BYTES });
    await vault.rename("a.txt", "b.txt");
    expect([...files.keys()]).toEqual(["b.txt"]);
    expect([...files.get("b.txt")!]).toEqual(BYTES);
  });

  it("行き先が既にあれば断り、どちらも残す", async () => {
    const { files, vault } = byteDir({ "a.txt": BYTES, "b.txt": [1] });
    await expect(vault.rename("a.txt", "b.txt")).rejects.toThrow("同じ名前");
    expect([...files.get("a.txt")!]).toEqual(BYTES);
    expect([...files.get("b.txt")!]).toEqual([1]);
  });

  it("写しが元と違えば、元を消さない", async () => {
    const { files, vault } = byteDir({ "a.txt": BYTES }, true);
    await expect(vault.rename("a.txt", "b.txt")).rejects.toThrow("元のファイルは残しました");
    expect([...files.get("a.txt")!]).toEqual(BYTES);
  });

  it("消す。無ければ VaultError", async () => {
    const { files, vault } = byteDir({ "a.txt": BYTES });
    await vault.remove("a.txt");
    expect(files.size).toBe(0);
    await expect(vault.remove("a.txt")).rejects.toBeInstanceOf(VaultError);
  });
});

describe("FsAccessVault.write と BOM", () => {
  it("BOM つきのファイルには付けたまま書き、無いものには付けない", async () => {
    const dir = new MockDirectory();
    dir.files.set("a.txt", new MockFile("\uFEFF古い"));
    dir.files.set("b.txt", new MockFile("古い"));
    const v = vaultOf(dir);
    expect(await v.read("a.txt")).toBe("古い");
    await v.write("a.txt", "新しい");
    await v.write("b.txt", "新しい");
    expect(dir.files.get("a.txt")?.content).toBe("\uFEFF新しい");
    expect(dir.files.get("b.txt")?.content).toBe("新しい");
  });
});
