import { describe, expect, it } from "vitest";
import { Backups, memoryFiles } from "./backup";
import { guardPermanentDelete, writeVerified } from "./safeSave";
import { FakeVault, type Vault } from "./vault";

/** 書き込みが途中で止まる入れ物：半分だけ書いて、成功と返すか投げる。 */
function flaky(inner: FakeVault, mode: "silent" | "throw"): Vault {
  return new Proxy(inner, {
    get(t, k) {
      if (k !== "write") return Reflect.get(t, k).bind?.(t) ?? Reflect.get(t, k);
      return async (path: string, text: string) => {
        await t.write(path, text.slice(0, Math.floor(text.length / 2)));
        if (mode === "throw") throw new Error("disk full");
      };
    },
  }) as unknown as Vault;
}

describe("writeVerified", () => {
  it("書けて読み戻せたら通る（BOM の有無は問わない）", async () => {
    const v = new FakeVault({ "a.txt": "古い" });
    await writeVerified(v, "a.txt", "新しい本文");
    expect(await v.read("a.txt")).toBe("新しい本文");
    await writeVerified(v, "a.txt", "\uFEFF頭に印");
  });
  it("成功と返っても欠けていたら失敗にする", async () => {
    const v = flaky(new FakeVault({ "a.txt": "古い" }), "silent");
    await expect(writeVerified(v, "a.txt", "新しい本文です")).rejects.toThrow("ファイルが欠けています");
  });
  it("書き込みの失敗はそのまま伝える", async () => {
    const v = flaky(new FakeVault({ "a.txt": "古い" }), "throw");
    await expect(writeVerified(v, "a.txt", "新しい本文です")).rejects.toThrow("disk full");
  });
});

describe("guardPermanentDelete", () => {
  it("控えが読めたら消してよい。控えには本文が残る", async () => {
    const b = new Backups(memoryFiles());
    const v = new FakeVault({ "a.txt": "本文" });
    expect(await guardPermanentDelete(b, v, "a.txt")).toBeNull();
    const [e] = await b.list(v, "a.txt");
    expect(await b.read(v, "a.txt", e.name)).toBe("本文");
  });
  it("空のファイルは控えなしで消してよい", async () => {
    expect(await guardPermanentDelete(new Backups(memoryFiles()), new FakeVault({ "a.txt": "" }), "a.txt")).toBeNull();
  });
  it("文字コードの違う原稿は消さない", async () => {
    const v = new FakeVault({ "a.txt": new Uint8Array([0x8a, 0x43]) });
    expect(await guardPermanentDelete(new Backups(memoryFiles()), v, "a.txt")).toContain("UTF-8 ではない");
  });
  it("控えに失敗したら消さない。控えを残さない設定でも消さない", async () => {
    const files = memoryFiles();
    const broken = new Backups({ ...files, write: async () => { throw new Error("quota"); } });
    const v = new FakeVault({ "a.txt": "本文" });
    expect(await guardPermanentDelete(broken, v, "a.txt")).toContain("控えを残せなかった");
    const off = new Backups(files);
    off.enabled = false;
    expect(await guardPermanentDelete(off, v, "a.txt")).toContain("控えを残せなかった");
  });
});

describe("控えを消す・残さない", () => {
  it("この話だけ消す、全部消す", async () => {
    const b = new Backups(memoryFiles());
    const v = new FakeVault({});
    await b.keep(v, "a.txt", "あ", "試し");
    await b.keep(v, "b.txt", "い", "試し");
    await b.clear(v, "a.txt");
    expect(await b.list(v, "a.txt")).toEqual([]);
    expect(await b.list(v, "b.txt")).toHaveLength(1);
    await b.clearAll();
    expect(await b.list(v, "b.txt")).toEqual([]);
  });
  it("残さない設定では何も置かない", async () => {
    const files = memoryFiles();
    const b = new Backups(files);
    b.enabled = false;
    const v = new FakeVault({});
    await b.keep(v, "a.txt", "あ", "試し");
    await b.beforeWrite(v, "a.txt", "前", "後");
    await b.saveDraft(v, "a.txt", "書きかけ");
    expect(await files.dirs()).toEqual([]);
  });
});
