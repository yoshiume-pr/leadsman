import { describe, expect, it } from "vitest";
import { FakeVault, VaultError } from "./vault";

describe("FakeVault", () => {
  it("与えたフォルダの直下だけを並べる", async () => {
    const v = new FakeVault({
      "episodes/第01話_雨.txt": "あ",
      "episodes/第02話_霧.txt": "い",
      "afterwords/第01話_あとがき.txt": "う",
    });

    expect((await v.list("episodes")).sort()).toEqual(["第01話_雨.txt", "第02話_霧.txt"]);
    expect(await v.list("afterwords")).toEqual(["第01話_あとがき.txt"]);
  });

  it("入れ子のフォルダの中身は直下に混ぜない", async () => {
    const v = new FakeVault({
      "episodes/第01話_雨.txt": "あ",
      "episodes/下書き/第03話_草案.txt": "い",
    });

    expect(await v.list("episodes")).toEqual(["第01話_雨.txt"]);
  });

  it("無いフォルダは空", async () => {
    expect(await new FakeVault({}).list("episodes")).toEqual([]);
  });

  it("\"\" は根の直下を並べる（入れ子は混ぜない）", async () => {
    // 実物（FsAccessVault）は dir.split("/").filter(Boolean) で根を見る。
    // ここがずれていると、テストが緑なのに実機で違う結果になる
    const v = new FakeVault({
      "第01話_雨.txt": "あ",
      "設定.md": "い",
      "episodes/第02話_霧.txt": "う",
    });

    expect((await v.list("")).sort()).toEqual(["第01話_雨.txt", "設定.md"]);
  });

  it("末尾の / は無視する", async () => {
    const v = new FakeVault({
      "episodes/第01話_雨.txt": "あ",
      "episodes/第02話_霧.txt": "い",
    });

    expect(await v.list("episodes/")).toEqual(await v.list("episodes"));
    expect(await v.list("episodes/")).toHaveLength(2);
  });

  it("読んだ内容がそのまま返る", async () => {
    const v = new FakeVault({ "episodes/第01話_雨.txt": "一行目\n二行目" });

    expect(await v.read("episodes/第01話_雨.txt")).toBe("一行目\n二行目");
  });

  it("無いファイルを読んだら VaultError（黙って空文字を返さない）", async () => {
    const v = new FakeVault({});

    await expect(v.read("episodes/無い.txt")).rejects.toBeInstanceOf(VaultError);
  });

  it("書いた内容が次の read で読める", async () => {
    const v = new FakeVault({ "episodes/第01話_雨.txt": "古い" });

    await v.write("episodes/第01話_雨.txt", "新しい");

    expect(await v.read("episodes/第01話_雨.txt")).toBe("新しい");
  });

  it("記法を書き換えない（ルビも改行もそのまま往復する）", async () => {
    // これが崩れると、なろうに貼れなくなる＝製品の前提が壊れる
    const text = "　|舷側《げんそく》を舐めた。\n\n　熾《おこ》る火。\r\n終わり";
    // 実物は無いファイルを作らないので、先に置いてから上書きする
    const v = new FakeVault({ "episodes/第01話_雨.txt": "" });

    await v.write("episodes/第01話_雨.txt", text);

    expect(await v.read("episodes/第01話_雨.txt")).toBe(text);
  });

  it("無いファイルへの write は VaultError（作らない）", async () => {
    // 実物（File System Access API、create 無しの getFileHandle）は無いファイルを
    // 作らない。偽物がここでずれると、テストが緑なのに実機で落ちる
    const v = new FakeVault({});

    await expect(v.write("episodes/無い.txt", "本文")).rejects.toMatchObject({
      path: "episodes/無い.txt",
    });
    await expect(v.write("episodes/無い.txt", "本文")).rejects.toBeInstanceOf(VaultError);
    // 失敗したのだから、後から読めてもいけない
    await expect(v.read("episodes/無い.txt")).rejects.toBeInstanceOf(VaultError);
  });

  it("create は新しいファイルを作り、読める", async () => {
    const v = new FakeVault({});

    await v.create("episodes/第01話_雨.txt", "");

    expect(await v.list("episodes")).toEqual(["第01話_雨.txt"]);
    expect(await v.read("episodes/第01話_雨.txt")).toBe("");
  });

  it("create は既にあるファイルを上書きしない（VaultError で断り、中身は無傷）", async () => {
    // ここが破れると、同名の話を作った瞬間に原稿が空になる
    const v = new FakeVault({ "episodes/第01話_雨.txt": "書きかけの本文" });

    await expect(v.create("episodes/第01話_雨.txt", "")).rejects.toMatchObject({
      name: "VaultError",
      message: "同じ名前のファイルがあります",
      path: "episodes/第01話_雨.txt",
    });
    expect(await v.read("episodes/第01話_雨.txt")).toBe("書きかけの本文");
  });

  it("create したあとも、無いファイルへの write は断る（write に作る力を渡さない）", async () => {
    const v = new FakeVault({});
    await v.create("episodes/第01話_雨.txt", "");

    await expect(v.write("episodes/第02話_霧.txt", "本文")).rejects.toBeInstanceOf(VaultError);
    await v.write("episodes/第01話_雨.txt", "本文");
    expect(await v.read("episodes/第01話_雨.txt")).toBe("本文");
  });

  it("readBlob はバイト列をそのまま返す（画像が壊れない）", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xfe]);
    const v = new FakeVault({ "images/a.png": bytes });

    const blob = await v.readBlob("images/a.png");

    expect(blob).toBeInstanceOf(Blob);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  });

  it("readBlob で返したものも、渡した配列を後から書き換えても、保管中の中身は変わらない", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const v = new FakeVault({ "images/a.png": bytes });

    bytes[0] = 99;

    expect(new Uint8Array(await (await v.readBlob("images/a.png")).arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3])
    );
  });

  it("文字列のファイルも readBlob で読める（UTF-8 のまま）", async () => {
    const v = new FakeVault({ "episodes/第01話_雨.txt": "雨《あめ》" });

    expect(await (await v.readBlob("episodes/第01話_雨.txt")).text()).toBe("雨《あめ》");
  });

  it("バイト列のファイルを read すると UTF-8 として読める", async () => {
    const v = new FakeVault({ "episodes/第01話_雨.txt": new TextEncoder().encode("雨の日") });

    expect(await v.read("episodes/第01話_雨.txt")).toBe("雨の日");
  });

  it("無いファイルへの readBlob は VaultError（作らない）", async () => {
    const v = new FakeVault({});

    await expect(v.readBlob("images/無い.png")).rejects.toMatchObject({
      name: "VaultError",
      path: "images/無い.png",
    });
    // 読もうとしただけで作られてはいけない
    expect(await v.list("images")).toEqual([]);
  });

  it("VaultError はどのパスで失敗したかを持つ", async () => {
    const v = new FakeVault({});

    await expect(v.read("episodes/無い.txt")).rejects.toMatchObject({
      path: "episodes/無い.txt",
    });
  });

  it("VaultError は name と cause を保つ（画面が原因をたどれる）", () => {
    const original = new Error("もとの失敗");
    const err = new VaultError("読めません", "episodes/第01話_雨.txt", { cause: original });

    expect(err.name).toBe("VaultError");
    expect(err.path).toBe("episodes/第01話_雨.txt");
    expect(err.cause).toBe(original);
  });
});

describe("FakeVault の更新時刻と監視", () => {
  it("stat は更新時刻と大きさ（バイト数）を返す", async () => {
    const v = new FakeVault({ "episodes/第01話_雨.txt": "あい" });
    const st = await v.stat("episodes/第01話_雨.txt");
    expect(st.size).toBe(6); // UTF-8 で 3 バイト × 2
    expect(typeof st.mtimeMs).toBe("number");
  });

  it("無いファイルの stat は VaultError", async () => {
    await expect(new FakeVault({}).stat("episodes/無い.txt")).rejects.toMatchObject({
      name: "VaultError",
      path: "episodes/無い.txt",
    });
  });

  it("write / create のたびに更新時刻が進む（同じ内容でも）", async () => {
    const v = new FakeVault({ "episodes/a.txt": "あ" });
    const t0 = (await v.stat("episodes/a.txt")).mtimeMs;
    await v.write("episodes/a.txt", "あ");
    const t1 = (await v.stat("episodes/a.txt")).mtimeMs;
    expect(t1).toBeGreaterThan(t0);

    await v.create("episodes/b.txt", "");
    expect((await v.stat("episodes/b.txt")).mtimeMs).toBeGreaterThan(t1);
  });

  it("touch は外からの書き換え：中身が変わり、更新時刻が進む。無ければ作る", async () => {
    const v = new FakeVault({ "episodes/a.txt": "もと" });
    const t0 = (await v.stat("episodes/a.txt")).mtimeMs;
    v.touch("episodes/a.txt", "外の版");
    expect(await v.read("episodes/a.txt")).toBe("外の版");
    expect((await v.stat("episodes/a.txt")).mtimeMs).toBeGreaterThan(t0);

    v.touch("episodes/c.txt", "新しい話");
    expect((await v.list("episodes")).sort()).toEqual(["a.txt", "c.txt"]);
  });

  it("touch に本文を渡さなければ、中身はそのままで更新時刻だけ進む（同期ツールの時刻だけの書き換え）", async () => {
    const v = new FakeVault({ "episodes/a.txt": "あ" });
    const before = await v.stat("episodes/a.txt");
    let notified = 0;
    await v.watch("episodes", () => notified++);
    v.touch("episodes/a.txt");
    const after = await v.stat("episodes/a.txt");
    expect(await v.read("episodes/a.txt")).toBe("あ");
    expect(after.mtimeMs).toBeGreaterThan(before.mtimeMs);
    expect(after.size).toBe(before.size);
    expect(notified).toBe(1);
    // 無いファイルは中身を決められないので作らない
    expect(() => v.touch("episodes/none.txt")).toThrow();
  });

  it("触っていないファイルの更新時刻は動かない", async () => {
    const v = new FakeVault({ "episodes/a.txt": "あ", "episodes/b.txt": "い" });
    const before = await v.stat("episodes/a.txt");
    v.touch("episodes/b.txt", "う");
    await v.write("episodes/b.txt", "え");
    expect(await v.stat("episodes/a.txt")).toEqual(before);
  });

  it("externalRemove でファイルが消える", async () => {
    const v = new FakeVault({ "episodes/a.txt": "あ" });
    v.externalRemove("episodes/a.txt");
    expect(await v.list("episodes")).toEqual([]);
    await expect(v.stat("episodes/a.txt")).rejects.toBeInstanceOf(VaultError);
  });

  it("watch は直下の変化を知らせ、返した関数でやめられる", async () => {
    const v = new FakeVault({ "episodes/a.txt": "あ", "other/x.txt": "い" });
    let calls = 0;
    const off = await v.watch("episodes", () => { calls++; });

    v.touch("episodes/b.txt", "新規");
    v.touch("episodes/a.txt", "書き換え");
    v.externalRemove("episodes/b.txt");
    expect(calls).toBe(3);

    // 別のフォルダの変化は知らせない
    v.touch("other/x.txt", "う");
    expect(calls).toBe(3);

    off();
    v.touch("episodes/a.txt", "やめたあと");
    expect(calls).toBe(3);
  });

  it("watch は自分の write / create でも知らせる（実物の監視と同じ。受け側が区別する）", async () => {
    const v = new FakeVault({ "episodes/a.txt": "あ" });
    let calls = 0;
    await v.watch("episodes/", () => { calls++; }); // 末尾の / は無視
    await v.write("episodes/a.txt", "い");
    await v.create("episodes/b.txt", "");
    expect(calls).toBe(2);
  });
});


describe("FakeVault.listDirs", () => {
  it("直下のフォルダ名だけを返す（入れ子の中は含めない・ファイルは含めない）", async () => {
    const v = new FakeVault({
      "第00話_序.txt": "あ",
      "episodes/第01話_雨.txt": "あ",
      "episodes/old/第01話_雨_v1.txt": "い",
      "本文/序章.md": "う",
    });

    expect((await v.listDirs("")).sort()).toEqual(["episodes", "本文"]);
    expect(await v.listDirs("episodes")).toEqual(["old"]);
    expect(await v.listDirs("episodes/old")).toEqual([]);
  });

  it("末尾の / は無視し、無いフォルダは空", async () => {
    const v = new FakeVault({ "episodes/old/a.txt": "あ" });

    expect(await v.listDirs("episodes/")).toEqual(["old"]);
    expect(await v.listDirs("無い")).toEqual([]);
  });

  it(".git などの隠しフォルダと node_modules は出さない", async () => {
    const v = new FakeVault({ ".git/config": "x", "node_modules/a/b.js": "x", "原稿/a.txt": "あ" });

    expect(await v.listDirs("")).toEqual(["原稿"]);
  });

  it("中身のない空のフォルダも出せる（mkdir）", async () => {
    const v = new FakeVault({ "a.txt": "あ" });
    v.mkdir("images");
    v.mkdir("設計/下書き");

    expect((await v.listDirs("")).sort()).toEqual(["images", "設計"]);
    expect(await v.listDirs("設計")).toEqual(["下書き"]);
    expect(await v.list("images")).toEqual([]);
  });
});

describe("FakeVault.createDir", () => {
  it("作ったフォルダが listDirs に出て、同じ名前は断る", async () => {
    const v = new FakeVault({ "一部/第01話.txt": "" });
    await v.createDir("二部");
    expect((await v.listDirs("")).sort()).toEqual(["一部", "二部"].sort());
    await expect(v.createDir("二部")).rejects.toBeInstanceOf(VaultError);
    await expect(v.createDir("一部")).rejects.toBeInstanceOf(VaultError);
  });
});
