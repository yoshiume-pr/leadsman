import { describe, expect, it } from "vitest";
import {
  MAX_RECENT,
  RECENT_KEY,
  RecentUnavailable,
  createHandleBackend,
  createPathBackend,
  describePath,
  folderDetail,
  folderLabel,
  parseRecentPaths,
  pathKey,
  promoteRecent,
  recentText,
  type RecentRecord,
  type RecordStore,
} from "./recentFolders";
import { FakeVault, type Vault } from "./vault";

const memory = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const withPath = (path: string): Vault => Object.assign(new FakeVault({}), { rootPath: path });

describe("名前の作り方", () => {
  it("フォルダ名と親フォルダ名をパスから取る（日本語・Windows）", () => {
    const p = "C:\\Users\\作者\\デスクトップ\\灯台の町\\本文";
    expect(folderLabel(p)).toBe("本文");
    expect(folderDetail(p)).toBe("灯台の町");
    expect(recentText(describePath(p))).toBe("本文 — 灯台の町");
    expect(describePath(p).title).toBe(p);
  });

  it("末尾の区切りや「/」が混ざっても崩れない", () => {
    expect(folderLabel("C:\\a\\b\\")).toBe("b");
    expect(folderDetail("C:/a/b")).toBe("a");
  });

  it("ドライブの根は親が無い。親が無いと名前だけを見せる", () => {
    expect(folderLabel("C:\\")).toBe("C:");
    expect(folderDetail("C:\\")).toBe("");
    expect(recentText({ label: "原稿", detail: "" })).toBe("原稿");
  });

  it("pathKey は大文字小文字・区切り・末尾の区切りの違いを同じにする", () => {
    expect(pathKey("C:\\Users\\A\\")).toBe(pathKey("c:/users/a"));
    expect(pathKey("C:\\a")).not.toBe(pathKey("C:\\b"));
  });
});

describe("並び・重複・上限", () => {
  it("新しいものが先頭、同じものは一件にまとまる", () => {
    let l: string[] = [];
    for (const p of ["a", "b", "c", "a"]) l = promoteRecent(l, p, (e) => e === p);
    expect(l).toEqual(["a", "c", "b"]);
  });

  it("上限を超えた古い方から落ちる", () => {
    let l: number[] = [];
    for (let i = 0; i < MAX_RECENT + 3; i++) l = promoteRecent(l, i, (e) => e === i);
    expect(l).toHaveLength(MAX_RECENT);
    expect(l[0]).toBe(MAX_RECENT + 2);
    expect(l).not.toContain(0);
  });

  it("壊れた保存値は空として読む。重複・非文字列・空は除く", () => {
    expect(parseRecentPaths(null)).toEqual([]);
    expect(parseRecentPaths("{")).toEqual([]);
    expect(parseRecentPaths('{"a":1}')).toEqual([]);
    expect(parseRecentPaths(JSON.stringify(["C:\\A", 3, "", "c:\\a", "D:\\B"]))).toEqual(["C:\\A", "D:\\B"]);
  });
});

describe("デスクトップ版（パス）", () => {
  const make = (openAt: (p: string) => Promise<Vault | null> = async (p) => withPath(p)) => {
    const storage = memory();
    return { storage, b: createPathBackend({ storage, openAt }) };
  };

  it("開いた順に新しいものが先頭に並び、同じパスの大文字小文字違いは一件", async () => {
    const { b } = make();
    await b.remember(withPath("C:\\novels\\A"));
    await b.remember(withPath("C:\\novels\\B"));
    await b.remember(withPath("c:\\NOVELS\\a"));
    const list = await b.list();
    expect(list.map((r) => r.id)).toEqual(["c:\\NOVELS\\a", "C:\\novels\\B"]);
    expect(list[0]).toMatchObject({ label: "a", detail: "NOVELS" });
  });

  it("10 件を超えたら古いものから消える", async () => {
    const { b } = make();
    for (let i = 0; i < 12; i++) await b.remember(withPath(`C:\\n\\f${i}`));
    const list = await b.list();
    expect(list).toHaveLength(10);
    expect(list[0].label).toBe("f11");
    expect(list[9].label).toBe("f2");
  });

  it("パスを持たない Vault は覚えない", async () => {
    const { b, storage } = make();
    expect(await b.remember(new FakeVault({}))).toBeNull();
    expect(storage.m.has(RECENT_KEY)).toBe(false);
  });

  it("開けなければ記憶から外し、RecentUnavailable（文面にパス）を投げる", async () => {
    const { b } = make(async () => null);
    await b.remember(withPath("C:\\gone\\x"));
    await expect(b.open("C:\\gone\\x")).rejects.toBeInstanceOf(RecentUnavailable);
    await expect(b.open("C:\\gone\\x")).rejects.toThrow(
      "フォルダが見つかりません（または開く許可が切れました）: C:\\gone\\x"
    );
    expect(await b.list()).toEqual([]);
  });

  it("開けたら Vault を返す", async () => {
    const { b } = make();
    const v = await b.open("C:\\ok\\y");
    expect((v as { rootPath?: string }).rootPath).toBe("C:\\ok\\y");
  });

  it("localStorage が投げても落ちない（一覧は空）", async () => {
    const boom = () => { throw new DOMException("blocked", "SecurityError"); };
    const b = createPathBackend({ storage: { getItem: boom, setItem: boom }, openAt: async () => null });
    expect(await b.list()).toEqual([]);
    expect(await b.remember(withPath("C:\\a"))).toBe("C:\\a");
  });
});

/** isSameEntry が名前で決まる偽ハンドル。 */
const fakeHandle = (name: string, id = name) => {
  const h = {
    name,
    kind: "directory",
    isSameEntry: async (o: { __id?: string }) => o.__id === id,
    queryPermission: async () => "granted",
    requestPermission: async () => "granted",
    values: () => ({ next: async () => ({ done: true, value: undefined }) }),
    __id: id,
  };
  return h as unknown as FileSystemDirectoryHandle & { __id: string };
};

const memoryStore = (): RecordStore & { rows: Map<string, RecentRecord> } => {
  const rows = new Map<string, RecentRecord>();
  return {
    rows,
    all: async () => [...rows.values()],
    put: async (r) => void rows.set(r.id, r),
    remove: async (id) => void rows.delete(id),
  };
};

const vaultWith = (handle: FileSystemDirectoryHandle): Vault =>
  Object.assign(new FakeVault({}), { rootHandle: handle });

describe("ブラウザ版（ハンドル）", () => {
  const make = () => {
    const store = memoryStore();
    let t = 1000;
    const b = createHandleBackend({ store, now: () => ++t, vaultFrom: (h) => vaultWith(h) });
    return { store, b };
  };

  it("新しい順に並ぶ。親フォルダは分からないので detail は空", async () => {
    const { b } = make();
    await b.remember(vaultWith(fakeHandle("A")));
    await b.remember(vaultWith(fakeHandle("B")));
    const list = await b.list();
    expect(list.map((r) => r.label)).toEqual(["B", "A"]);
    expect(list[0].detail).toBe("");
  });

  it("同じフォルダ（isSameEntry）は一件にまとまり先頭へ。名前が同じでも別のフォルダは別", async () => {
    const { b, store } = make();
    await b.remember(vaultWith(fakeHandle("A", "a1")));
    await b.remember(vaultWith(fakeHandle("A", "a2")));
    await b.remember(vaultWith(fakeHandle("B")));
    await b.remember(vaultWith(fakeHandle("A", "a1")));
    expect((await b.list()).map((r) => r.label)).toEqual(["A", "B", "A"]);
    expect(store.rows.size).toBe(3);
    const ids = (await b.list()).map((r) => (store.rows.get(r.id)!.handle as unknown as { __id: string }).__id);
    expect(ids).toEqual(["a1", "B", "a2"]);
  });

  it("10 件を超えたら古いものを DB からも消す", async () => {
    const { b, store } = make();
    for (let i = 0; i < 12; i++) await b.remember(vaultWith(fakeHandle(`F${i}`)));
    expect(store.rows.size).toBe(10);
    expect((await b.list())[0].label).toBe("F11");
  });

  it("ハンドルを持たない Vault は覚えない", async () => {
    const { b, store } = make();
    expect(await b.remember(new FakeVault({}))).toBeNull();
    expect(store.rows.size).toBe(0);
  });

  it("許可が既にあれば窓なしで開く", async () => {
    const { b } = make();
    const id = await b.remember(vaultWith(fakeHandle("A")));
    const v = await b.open(id!);
    expect(v.name).toBeDefined();
  });

  it("許可が切れていれば requestPermission で訊き、拒まれたら項目は残して理由を返す", async () => {
    const { b } = make();
    const h = fakeHandle("A");
    let asked = 0;
    h.queryPermission = async () => "prompt";
    h.requestPermission = async () => { asked++; return "denied"; };
    const id = await b.remember(vaultWith(h));
    await expect(b.open(id!)).rejects.toThrow("許可が得られませんでした");
    expect(asked).toBe(1);
    expect(await b.list()).toHaveLength(1);
  });

  it("許可を訊いて通れば開ける", async () => {
    const { b } = make();
    const h = fakeHandle("A");
    h.queryPermission = async () => "prompt";
    h.requestPermission = async () => "granted";
    const id = await b.remember(vaultWith(h));
    await expect(b.open(id!)).resolves.toBeDefined();
  });

  it("フォルダが消えていたら記憶から外して RecentUnavailable", async () => {
    const { b } = make();
    const h = fakeHandle("A");
    h.values = (() => ({
      next: async () => { throw new DOMException("gone", "NotFoundError"); },
    })) as unknown as typeof h.values;
    const id = await b.remember(vaultWith(h));
    await expect(b.open(id!)).rejects.toBeInstanceOf(RecentUnavailable);
    expect(await b.list()).toEqual([]);
  });

  it("forget で消せる", async () => {
    const { b } = make();
    const id = await b.remember(vaultWith(fakeHandle("A")));
    await b.forget(id!);
    expect(await b.list()).toEqual([]);
  });
});
