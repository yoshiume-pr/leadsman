import { describe, expect, it } from "vitest";
import { createTauriVault, openVaultTauriAt, reason, type TauriFsApi } from "./tauriVault";
import { VaultError } from "./vault";

/**
 * プラグイン fs の手書きの模型。実物ではないが、守りたい振る舞いだけを実物どおりにしてある:
 *  - writeTextFile は既定で create: true（無ければ作る）。create: false なら無いと失敗。
 *  - createNew: true は既にあれば失敗し、中身に触れない。
 *  - 書き込みは既定で中身を置き換える（既存の中身が消える）ので、触ったら検出できる。
 *  - 親フォルダが無ければ失敗する（フォルダは作らない）。
 */
class FakeFs implements TauriFsApi {
  readonly files = new Map<string, string | Uint8Array>();
  readonly dirs = new Set<string>();
  /** writeTextFile を受けたパス（作ってはいけない所に届いていないか見る） */
  readonly writes: string[] = [];
  /** 更新時刻。writeTextFile のたびに進める（手で入れ替えてもよい）。null は「取れない環境」 */
  readonly mtimes = new Map<string, Date | null>();
  /** watch の呼び出しの記録と、まだ生きている監視 */
  readonly watched: { path: string; options: { delayMs: number; recursive: boolean }; onChange: () => void }[] = [];
  unwatched = 0;
  private clock = 1_000_000;
  private readonly sep: string;

  constructor(sep: string) {
    this.sep = sep;
  }

  private parentOf(path: string): string {
    return path.slice(0, path.lastIndexOf(this.sep));
  }

  async readDir(path: string) {
    if (!this.dirs.has(path)) throw new Error(`os error 3: ${path}`);
    const prefix = path + this.sep;
    const out: { name: string; isFile: boolean; isDirectory: boolean; isSymlink: boolean }[] = [];
    for (const f of this.files.keys()) {
      if (f.startsWith(prefix) && !f.slice(prefix.length).includes(this.sep)) {
        out.push({ name: f.slice(prefix.length), isFile: true, isDirectory: false, isSymlink: false });
      }
    }
    for (const d of this.dirs) {
      if (d.startsWith(prefix) && !d.slice(prefix.length).includes(this.sep)) {
        out.push({ name: d.slice(prefix.length), isFile: false, isDirectory: true, isSymlink: false });
      }
    }
    return out;
  }

  async readTextFile(path: string) {
    const body = this.files.get(path);
    if (body === undefined) throw new Error(`os error 2: ${path}`);
    return typeof body === "string" ? body : new TextDecoder().decode(body);
  }

  async readFile(path: string) {
    const body = this.files.get(path);
    if (body === undefined) throw new Error(`os error 2: ${path}`);
    return typeof body === "string" ? new TextEncoder().encode(body) : body;
  }

  async writeTextFile(path: string, data: string, options?: { create?: boolean; createNew?: boolean }) {
    this.writes.push(path);
    if (!this.dirs.has(this.parentOf(path))) throw new Error(`os error 3: ${path}`);
    const exists = this.files.has(path);
    if (options?.createNew) {
      if (exists) throw new Error("os error 80 (file exists)");
    } else if (!exists && options?.create === false) {
      throw new Error("os error 2: no such file");
    }
    this.files.set(path, data);
    this.mtimes.set(path, new Date(++this.clock));
  }

  async rename(from: string, to: string) {
    // 実物と同じく、行き先があっても黙って上書きする
    const body = this.files.get(from);
    if (body === undefined) throw new Error("os error 2");
    this.files.delete(from);
    this.files.set(to, body);
  }

  async trash(path: string) {
    if (!this.files.delete(path)) throw "ファイルがありません";
  }

  async mkdir(path: string) {
    if (!this.dirs.has(this.parentOf(path))) throw new Error(`os error 3: ${path}`);
    if (this.dirs.has(path) || this.files.has(path)) throw new Error("os error 183 (already exists)");
    this.dirs.add(path);
  }

  async exists(path: string) {
    return this.files.has(path) || this.dirs.has(path);
  }

  async stat(path: string) {
    const body = this.files.get(path);
    if (body === undefined) throw new Error(`os error 2: ${path}`);
    const size = typeof body === "string" ? new TextEncoder().encode(body).length : body.length;
    return { mtime: this.mtimes.has(path) ? this.mtimes.get(path)! : new Date(1_000_000), size };
  }

  async watch(path: string, onChange: () => void, options: { delayMs: number; recursive: boolean }) {
    if (!this.dirs.has(path)) throw new Error(`forbidden path: ${path}`);
    this.watched.push({ path, options, onChange });
    return () => {
      this.unwatched++;
    };
  }
}

const WIN_ROOT = "C:\\Users\\作者\\ドキュメント\\灯台の町";

function windowsFs() {
  const fs = new FakeFs("\\");
  fs.dirs.add("C:\\Users\\作者\\ドキュメント");
  fs.dirs.add(WIN_ROOT);
  fs.dirs.add(`${WIN_ROOT}\\episodes`);
  fs.dirs.add(`${WIN_ROOT}\\episodes\\挿絵`);
  fs.files.set(`${WIN_ROOT}\\episodes\\第01話_雨.txt`, "雨の朝だった。\r\n");
  fs.files.set(`${WIN_ROOT}\\episodes\\第02話_霧.md`, "霧");
  fs.files.set(`${WIN_ROOT}\\episodes\\挿絵\\第01話.png`, new Uint8Array([137, 80, 78, 71]));
  fs.files.set(`${WIN_ROOT}\\メモ.txt`, "根のメモ");
  return fs;
}

describe("TauriVault（Windows のパス）", () => {
  it("name は選んだフォルダの名前（日本語のまま）", () => {
    expect(createTauriVault(WIN_ROOT, windowsFs()).name).toBe("灯台の町");
  });

  it("name は末尾の区切りがあっても同じ", () => {
    expect(createTauriVault(`${WIN_ROOT}\\`, windowsFs()).name).toBe("灯台の町");
  });

  it("list は直下のファイルだけ（入れ子のフォルダと中身は含めない）", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    expect((await v.list("episodes")).sort()).toEqual(["第01話_雨.txt", "第02話_霧.md"]);
  });

  it("list は根（空文字）の直下を返す", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    expect(await v.list("")).toEqual(["メモ.txt"]);
  });

  it("list は無いフォルダなら空", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    expect(await v.list("無い")).toEqual([]);
    expect(await v.list("無い/入れ子")).toEqual([]);
  });

  it("list は許可切れなどの失敗を「空」にしない", async () => {
    const fs = windowsFs();
    fs.exists = async () => {
      throw new Error("forbidden path");
    };
    await expect(createTauriVault(WIN_ROOT, fs).list("episodes")).rejects.toBeInstanceOf(VaultError);
  });

  it("list は readDir の失敗を VaultError にする", async () => {
    const fs = windowsFs();
    fs.readDir = async () => {
      throw new Error("os error 5: access denied");
    };
    await expect(createTauriVault(WIN_ROOT, fs).list("episodes")).rejects.toThrow(/フォルダを読めません/);
  });

  it("read は中身をそのまま返す（改行も触らない）", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    expect(await v.read("episodes/第01話_雨.txt")).toBe("雨の朝だった。\r\n");
  });

  it("read は無いファイルを VaultError にし、パスを持つ", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    const err = await v.read("episodes/無い.txt").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VaultError);
    expect((err as VaultError).path).toBe("episodes/無い.txt");
  });

  it("readBlob はバイト列をそのまま返し、画像の種類を付ける", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    const blob = await v.readBlob("episodes/挿絵/第01話.png");
    expect(blob.type).toBe("image/png");
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it("readBlob は無いファイルを VaultError にする", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    await expect(v.readBlob("episodes/挿絵/無い.png")).rejects.toBeInstanceOf(VaultError);
  });

  it("write は既存のファイルを上書きする", async () => {
    const fs = windowsFs();
    await createTauriVault(WIN_ROOT, fs).write("episodes/第02話_霧.md", "霧の中");
    expect(fs.files.get(`${WIN_ROOT}\\episodes\\第02話_霧.md`)).toBe("霧の中");
  });

  it("write は無いファイルを作らない（書き込みにも届かない）", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    await expect(v.write("episodes/第99話_無い.txt", "x")).rejects.toThrow(/ファイルがありません/);
    expect(fs.files.has(`${WIN_ROOT}\\episodes\\第99話_無い.txt`)).toBe(false);
    expect(fs.writes).toEqual([]);
  });

  it("write は確認の後でファイルが消えても作らない（create: false）", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    // 確認では「ある」と答え、書く時点では消えている、という隙間
    fs.exists = async () => true;
    await expect(v.write("episodes/第99話_無い.txt", "x")).rejects.toBeInstanceOf(VaultError);
    expect(fs.files.has(`${WIN_ROOT}\\episodes\\第99話_無い.txt`)).toBe(false);
  });

  it("create は新しいファイルを作る", async () => {
    const fs = windowsFs();
    await createTauriVault(WIN_ROOT, fs).create("episodes/第03話_新.txt", "");
    expect(fs.files.get(`${WIN_ROOT}\\episodes\\第03話_新.txt`)).toBe("");
  });

  it("create は既にあるなら断り、中身に触れない", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    await expect(v.create("episodes/第01話_雨.txt", "")).rejects.toThrow(/同じ名前/);
    expect(fs.files.get(`${WIN_ROOT}\\episodes\\第01話_雨.txt`)).toBe("雨の朝だった。\r\n");
    expect(fs.writes).toEqual([]);
  });

  it("create は確認の後に同名が届いても断り、中身に触れない（createNew）", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    const path = `${WIN_ROOT}\\episodes\\第03話_新.txt`;
    // 確認のときは無く、作る直前に OneDrive から届いた、という隙間
    let first = true;
    const realExists = fs.exists.bind(fs);
    fs.exists = async (p) => {
      if (p === path && first) {
        first = false;
        fs.files.set(path, "届いた原稿");
        return false;
      }
      return realExists(p);
    };
    await expect(v.create("episodes/第03話_新.txt", "")).rejects.toThrow(/同じ名前/);
    expect(fs.files.get(path)).toBe("届いた原稿");
  });

  it("create は親フォルダが無ければ失敗し、フォルダを作らない", async () => {
    const fs = windowsFs();
    await expect(createTauriVault(WIN_ROOT, fs).create("無い/第01話.txt", "")).rejects.toBeInstanceOf(VaultError);
    expect(fs.dirs.has(`${WIN_ROOT}\\無い`)).toBe(false);
  });

  it("根の外へ出るパスは断る", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    await expect(v.read("../秘密.txt")).rejects.toThrow(/パスが不正/);
    await expect(v.list("episodes/../..")).rejects.toThrow(/パスが不正/);
    await expect(v.read("D:/他.txt")).rejects.toThrow(/パスが不正/);
    await expect(v.read("episodes\\第01話_雨.txt")).rejects.toThrow(/パスが不正/);
  });
});

describe("TauriVault（/ 区切りのパス）", () => {
  it("根の区切りに合わせてつなぐ", async () => {
    const fs = new FakeFs("/");
    fs.dirs.add("/home/sakusha/原稿");
    fs.dirs.add("/home/sakusha/原稿/episodes");
    fs.files.set("/home/sakusha/原稿/episodes/第01話_雨.txt", "雨");
    const v = createTauriVault("/home/sakusha/原稿/", fs);
    expect(v.name).toBe("原稿");
    expect(await v.list("episodes")).toEqual(["第01話_雨.txt"]);
    expect(await v.read("episodes/第01話_雨.txt")).toBe("雨");
  });
});

describe("TauriVault（ドライブの根）", () => {
  it("C:\\ を選んでも区切りを二重にしない", async () => {
    const fs = new FakeFs("\\");
    fs.files.set("C:\\a.txt", "a");
    const v = createTauriVault("C:\\", fs);
    expect(v.name).toBe("C:");
    expect(await v.read("a.txt")).toBe("a");
  });
});

describe("openVaultTauriAt（前回のフォルダを窓なしで開く）", () => {
  it("フォルダが読めれば Vault を返し、絶対パスを持つ", async () => {
    const v = await openVaultTauriAt(WIN_ROOT, windowsFs());
    expect(v?.rootPath).toBe(WIN_ROOT);
  });

  it("消えたフォルダなら null（失敗にしない）", async () => {
    expect(await openVaultTauriAt("C:\\消えた", windowsFs())).toBeNull();
  });

  it("ファイルのパスなら null", async () => {
    expect(await openVaultTauriAt(`${WIN_ROOT}\\メモ.txt`, windowsFs())).toBeNull();
  });
});

describe("TauriVault の stat と watch", () => {
  it("stat は更新時刻をミリ秒で、大きさをバイト数で返す", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    fs.mtimes.set(`${WIN_ROOT}\\episodes\\第02話_霧.md`, new Date(1_700_000_000_123));
    expect(await v.stat("episodes/第02話_霧.md")).toEqual({ mtimeMs: 1_700_000_000_123, size: 3 });
  });

  it("書いたあとの stat は更新時刻が進む", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    const before = await v.stat("episodes/第01話_雨.txt");
    await v.write("episodes/第01話_雨.txt", "雨");
    expect((await v.stat("episodes/第01話_雨.txt")).mtimeMs).toBeGreaterThan(before.mtimeMs);
  });

  it("stat は無いファイルを VaultError にし、パスを持つ", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    const err = await v.stat("episodes/無い.txt").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VaultError);
    expect((err as VaultError).path).toBe("episodes/無い.txt");
  });

  it("stat は更新時刻が取れない環境では断る（0 で返すと外の変更を見逃す）", async () => {
    const fs = windowsFs();
    fs.mtimes.set(`${WIN_ROOT}\\episodes\\第02話_霧.md`, null);
    await expect(createTauriVault(WIN_ROOT, fs).stat("episodes/第02話_霧.md")).rejects.toThrow(/更新時刻/);
  });

  it("watch は絶対パスの episodes を、直下だけ・まとめ通知で見張る", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    let calls = 0;
    const off = await v.watch("episodes", () => { calls++; });

    expect(fs.watched).toHaveLength(1);
    expect(fs.watched[0].path).toBe(`${WIN_ROOT}\\episodes`);
    expect(fs.watched[0].options.recursive).toBe(false);
    expect(fs.watched[0].options.delayMs).toBeGreaterThan(0);

    fs.watched[0].onChange();
    expect(calls).toBe(1);
    off();
    expect(fs.unwatched).toBe(1);
  });

  it("watch が断られたら VaultError（画面は見張りなしで続ける）", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    await expect(v.watch("無い", () => {})).rejects.toBeInstanceOf(VaultError);
  });
});

describe("TauriVault.listDirs", () => {
  it("直下のフォルダ名だけ（ファイルと入れ子の中は含めない）", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    expect(await v.listDirs("")).toEqual(["episodes"]);
    expect(await v.listDirs("episodes")).toEqual(["挿絵"]);
  });

  it(".git などの隠しフォルダと node_modules は出さない", async () => {
    const fs = windowsFs();
    fs.dirs.add(`${WIN_ROOT}\\.git`);
    fs.dirs.add(`${WIN_ROOT}\\node_modules`);
    expect(await createTauriVault(WIN_ROOT, fs).listDirs("")).toEqual(["episodes"]);
  });

  it("無いフォルダなら空、許可切れなどは「空」にしない", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    expect(await v.listDirs("無い")).toEqual([]);

    const fs = windowsFs();
    fs.readDir = async () => {
      throw new Error("os error 5: access denied");
    };
    await expect(createTauriVault(WIN_ROOT, fs).listDirs("episodes")).rejects.toThrow(/フォルダを読めません/);
  });
});

describe("改名と削除", () => {
  const make = () => {
    const fs = new FakeFs("\\");
    fs.dirs.add("C:\\本");
    fs.files.set("C:\\本\\a.txt", "一");
    fs.files.set("C:\\本\\b.txt", "二");
    return { fs, vault: createTauriVault("C:\\本", fs) };
  };

  it("名前を変える。中身はそのまま", async () => {
    const { fs, vault } = make();
    await vault.rename("a.txt", "c.txt");
    expect([...fs.files]).toEqual([["C:\\本\\b.txt", "二"], ["C:\\本\\c.txt", "一"]]);
  });

  it("行き先が既にあれば断り、どちらの中身にも触れない（OS は黙って上書きする）", async () => {
    const { fs, vault } = make();
    await expect(vault.rename("a.txt", "b.txt")).rejects.toThrow("同じ名前");
    expect(fs.files.get("C:\\本\\a.txt")).toBe("一");
    expect(fs.files.get("C:\\本\\b.txt")).toBe("二");
  });

  it("消すのはごみ箱へ。無ければ理由を返す", async () => {
    const { fs, vault } = make();
    await vault.remove("a.txt");
    expect(fs.files.has("C:\\本\\a.txt")).toBe(false);
    await expect(vault.remove("a.txt")).rejects.toThrow("ファイルがありません");
    await expect(vault.remove("../x.txt")).rejects.toThrow("パスが不正");
  });
});

describe("TauriVault.createDir / createChild", () => {
  it("空のフォルダを作り、そこに話を作れる", async () => {
    const fs = windowsFs();
    const v = createTauriVault(WIN_ROOT, fs);
    await v.createDir("第二部");
    expect(fs.dirs.has(`${WIN_ROOT}\\第二部`)).toBe(true);
    await v.create("第二部/第01話.txt", "");
    expect(await v.list("第二部")).toEqual(["第01話.txt"]);
  });

  it("既にあるフォルダは断り、中身に触れない", async () => {
    const fs = windowsFs();
    const before = fs.files.size;
    await expect(createTauriVault(WIN_ROOT, fs).createDir("episodes")).rejects.toThrow("同じ名前のフォルダがあります");
    expect(fs.files.size).toBe(before);
  });

  it("親が無ければ作らない・根の外には作らない", async () => {
    const v = createTauriVault(WIN_ROOT, windowsFs());
    await expect(v.createDir("無い/中")).rejects.toBeInstanceOf(VaultError);
    await expect(v.createDir("../外")).rejects.toBeInstanceOf(VaultError);
  });

  it("新しい作品は、作ったフォルダを根にして返る", async () => {
    const fs = windowsFs();
    const work = await createTauriVault(WIN_ROOT, fs).createChild("灯台の町");
    expect(work.name).toBe("灯台の町");
    expect(work.rootPath).toBe(`${WIN_ROOT}\\灯台の町`);
    expect(await work.list("")).toEqual([]);
  });
});

describe("BOM と、保存した先の場所", () => {
  const ROOT = "C:\\作品";
  const setup = () => {
    const fs = new FakeFs("\\");
    fs.dirs.add(ROOT);
    return { fs, v: createTauriVault(ROOT, fs) };
  };
  it("BOM つきのファイルには付けたまま書き、無いものには付けない", async () => {
    const { fs, v } = setup();
    fs.files.set(`${ROOT}\\a.txt`, "\uFEFF古い");
    fs.files.set(`${ROOT}\\b.txt`, "古い");
    await v.write("a.txt", "新しい");
    await v.write("b.txt", "新しい");
    expect(fs.files.get(`${ROOT}\\a.txt`)).toBe("\uFEFF新しい");
    expect(fs.files.get(`${ROOT}\\b.txt`)).toBe("新しい");
  });
  it("中のファイルなら相対のパス、外なら null（名前が前方一致するだけの隣も外）", async () => {
    const { v } = setup();
    expect(await v.locate("c:\\作品\\episodes\\波.txt")).toBe("episodes/波.txt");
    expect(await v.locate("C:\\作品2\\波.txt")).toBeNull();
    expect(await v.locate(null)).toBeNull();
  });
});

describe("失敗の理由の言葉", () => {
  const at = (n: number) => `failed to write to file at path: C:\\原稿\\第1話.txt with error: 何かの文面 (os error ${n})`;
  it("空きが無い・掴まれている・許可が無いは、番号で見分けて日本語にする", () => {
    expect(reason(at(112))).toContain("ディスクに空きがありません");
    expect(reason(at(39))).toContain("ディスクに空きがありません");
    expect(reason(new Error(at(32)))).toContain("ほかのアプリ");
    expect(reason(at(5))).toContain("許可がありません");
  });
  it("知らない番号や番号の無い文面は、そのまま出す", () => {
    expect(reason(at(1234))).toBe(at(1234));
    expect(reason("だめでした")).toBe("だめでした");
  });
});
