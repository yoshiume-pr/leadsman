import { describe, expect, it } from "vitest";
import { LocalImageCache, type ObjectUrlApi } from "./localImageCache";
import { FakeVault, type Vault } from "./vault";

/** 作った URL と revoke された URL を数える偽物。 */
function fakeUrls() {
  let n = 0;
  const live = new Set<string>();
  const api: ObjectUrlApi = {
    createObjectURL: () => {
      const u = `blob:fake/${++n}`;
      live.add(u);
      return u;
    },
    revokeObjectURL: (u) => {
      live.delete(u);
    },
  };
  return { api, live, created: () => n };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe("LocalImageCache", () => {
  it("候補を順に探し、最初に見つかった場所を返す", async () => {
    const u = fakeUrls();
    const vault = new FakeVault({ "images/a.png": PNG, "episodes/a.png": PNG });
    const cache = new LocalImageCache(vault, "episodes", u.api);

    const r = await cache.load("a.png");

    expect(r).toMatchObject({ ok: true, found: "images/a.png" });
  });

  it("images/投稿用 が最優先", async () => {
    const vault = new FakeVault({ "images/投稿用/a.png": PNG, "images/a.png": PNG });
    const cache = new LocalImageCache(vault, "episodes", fakeUrls().api);

    expect(await cache.load("a.png")).toMatchObject({ found: "images/投稿用/a.png" });
  });

  it("話数のフォルダまで探す", async () => {
    const vault = new FakeVault({ "episodes/a.png": PNG });
    const cache = new LocalImageCache(vault, "episodes", fakeUrls().api);

    expect(await cache.load("a.png")).toMatchObject({ ok: true, found: "episodes/a.png" });
  });

  it("'/' 入りのパスは根からの相対だけを見る（他の場所に同名があっても拾わない）", async () => {
    const vault = new FakeVault({ "images/投稿用/a.png": PNG });
    const cache = new LocalImageCache(vault, "episodes", fakeUrls().api);

    const r = await cache.load("images/a.png");

    expect(r).toEqual({ ok: false, reason: "画像が見つかりません: images/a.png" });
  });

  it("どこにも無ければ、探した場所を理由に並べる（投げない）", async () => {
    const cache = new LocalImageCache(new FakeVault({}), "episodes", fakeUrls().api);

    const r = await cache.load("a.png");

    expect(r).toEqual({
      ok: false,
      reason: "画像が見つかりません: images/投稿用/a.png / images/a.png / episodes/a.png",
    });
  });

  it("根の外を指すパスは読まずに断る", async () => {
    const cache = new LocalImageCache(new FakeVault({}), "episodes", fakeUrls().api);

    expect(await cache.load("../a.png")).toMatchObject({ ok: false });
  });

  it("同じパスは一度しか読まず、同じ URL を返す", async () => {
    const u = fakeUrls();
    let reads = 0;
    const inner = new FakeVault({ "images/a.png": PNG });
    const counting: Vault = {
      name: inner.name,
      list: (d) => inner.list(d),
      listDirs: (d) => inner.listDirs(d),
      read: (p) => inner.read(p),
      readBlob: (p) => {
        reads++;
        return inner.readBlob(p);
      },
      write: (p, t) => inner.write(p, t),
      create: (p, t) => inner.create(p, t),
      rename: (a, b) => inner.rename(a, b),
      remove: (p) => inner.remove(p),
      createDir: (p) => inner.createDir(p),
      stat: (p) => inner.stat(p),
    };
    const cache = new LocalImageCache(counting, "episodes", u.api);

    const [a, b] = await Promise.all([cache.load("a.png"), cache.load("a.png")]);
    const c = await cache.load("a.png");

    expect(a).toBe(b);
    expect(c).toBe(a);
    expect(u.created()).toBe(1);
    // images/投稿用/a.png は無い→失敗、images/a.png で成功＝2回。再描画では増えない
    expect(reads).toBe(2);
  });

  it("dispose で作った URL を全部 revoke する", async () => {
    const u = fakeUrls();
    const vault = new FakeVault({ "images/a.png": PNG, "images/b.png": PNG });
    const cache = new LocalImageCache(vault, "episodes", u.api);
    await cache.load("a.png");
    await cache.load("b.png");
    expect(u.live.size).toBe(2);

    cache.dispose();

    expect(u.live.size).toBe(0);
  });

  it("dispose のあとも使える（StrictMode の作り直し）。読み直して新しい URL を返す", async () => {
    const u = fakeUrls();
    const cache = new LocalImageCache(new FakeVault({ "images/a.png": PNG }), "episodes", u.api);
    const first = await cache.load("a.png");

    cache.dispose();
    const second = await cache.load("a.png");

    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: true });
    expect(second).not.toEqual(first);
    expect(u.live.size).toBe(1);
  });

  it("読んでいる最中に dispose されたら URL を作らない（revoke する人がいない）", async () => {
    const u = fakeUrls();
    const cache = new LocalImageCache(new FakeVault({ "images/投稿用/a.png": PNG }), "episodes", u.api);

    const pending = cache.load("a.png");
    cache.dispose();
    const r = await pending;

    expect(r).toMatchObject({ ok: false });
    expect(u.created()).toBe(0);
    expect(u.live.size).toBe(0);
  });
});
