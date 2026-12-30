import { describe, expect, it } from "vitest";
import {
  ancestorPaths,
  findNode,
  joinTreePath,
  makeRoot,
  refreshTree,
  revealDir,
  setChildren,
  sortFolderNames,
  toggleNode,
  visibleRows,
  type TreeNode,
} from "./folderTree";
import { FakeVault } from "./vault";

const names = (root: TreeNode) => visibleRows(root).map((r) => `${"  ".repeat(r.depth)}${r.node.name}`);

describe("パスの道具", () => {
  it("joinTreePath は根の下なら名前だけ", () => {
    expect(joinTreePath("", "episodes")).toBe("episodes");
    expect(joinTreePath("episodes", "old")).toBe("episodes/old");
  });

  it("ancestorPaths は根から dir までの道すじ", () => {
    expect(ancestorPaths("")).toEqual([""]);
    expect(ancestorPaths("episodes")).toEqual(["", "episodes"]);
    expect(ancestorPaths("episodes/old")).toEqual(["", "episodes", "episodes/old"]);
    expect(ancestorPaths("episodes/old/")).toEqual(["", "episodes", "episodes/old"]);
  });

  it("フォルダ名は ja の順に並べる（元の配列は変えない）", () => {
    const src = ["本文", "old", "episodes", "images", "設計"];
    expect(sortFolderNames(src)).toEqual(["episodes", "images", "old", "設計", "本文"]);
    expect(src[0]).toBe("本文");
  });
});

describe("木の更新", () => {
  it("根は開いていて子は未読", () => {
    const root = makeRoot("原稿");
    expect(root).toMatchObject({ path: "", name: "原稿", expanded: true });
    expect(root.children).toBeUndefined();
  });

  it("setChildren は名前順に並べ、パスを根からの相対で持つ", () => {
    let root = setChildren(makeRoot("原稿"), "", ["old", "episodes"]);
    root = setChildren(root, "episodes", ["old"]);
    expect(root.children?.map((c) => c.path)).toEqual(["episodes", "old"]);
    expect(findNode(root, "episodes/old")?.name).toBe("old");
  });

  it("setChildren は前から居る子の開閉と中身を保ち、居なくなった子を落とす", () => {
    let root = setChildren(makeRoot("原稿"), "", ["a", "b"]);
    root = setChildren(root, "a", ["x"]);
    root = toggleNode(root, "a", true);
    root = setChildren(root, "", ["a", "c"]);
    expect(findNode(root, "a")).toMatchObject({ expanded: true });
    expect(findNode(root, "a/x")).not.toBeNull();
    expect(findNode(root, "b")).toBeNull();
    expect(findNode(root, "c")).toMatchObject({ expanded: false });
  });

  it("toggleNode は指定の節だけを動かす", () => {
    let root = setChildren(makeRoot("原稿"), "", ["a", "b"]);
    root = toggleNode(root, "a");
    expect(findNode(root, "a")?.expanded).toBe(true);
    expect(findNode(root, "b")?.expanded).toBe(false);
    root = toggleNode(root, "a");
    expect(findNode(root, "a")?.expanded).toBe(false);
  });

  it("存在しない節への操作は木を変えない", () => {
    const root = setChildren(makeRoot("原稿"), "", ["a"]);
    expect(toggleNode(root, "無い")).toBe(root);
    expect(setChildren(root, "無い", ["x"])).toBe(root);
  });

  it("visibleRows は開いている節の子だけを字下げつきで並べる", () => {
    let root = setChildren(makeRoot("原稿"), "", ["episodes", "本文"]);
    root = setChildren(root, "episodes", ["old"]);
    expect(names(root)).toEqual(["原稿", "  episodes", "  本文"]);
    root = toggleNode(root, "episodes", true);
    expect(names(root)).toEqual(["原稿", "  episodes", "    old", "  本文"]);
    root = toggleNode(root, "", false);
    expect(names(root)).toEqual(["原稿"]);
  });
});

describe("Vault と組み合わせる", () => {
  const vault = () => {
    const v = new FakeVault({
      "episodes/第01話_あ.txt": "あ",
      "episodes/old/第01話_あ_v1.txt": "あ",
      "設計/メモ.md": "め",
      "本文/序章.md": "じょ",
      ".git/config": "x",
      "node_modules/a/b.js": "x",
    });
    v.mkdir("images");
    return v;
  };

  it("revealDir は道すじを開いて子を読む（隠しフォルダは出ない）", async () => {
    const { tree, found } = await revealDir(vault(), makeRoot("原稿"), "episodes/old");
    expect(found).toBe(true);
    expect(names(tree)).toEqual(["原稿", "  episodes", "    old", "  images", "  設計", "  本文"]);
    expect(findNode(tree, "episodes/old")?.children).toEqual([]);
  });

  it("revealDir は無いフォルダなら found = false（前回の場所が消えたとき）", async () => {
    expect((await revealDir(vault(), makeRoot("原稿"), "episodes/消えた")).found).toBe(false);
    expect((await revealDir(vault(), makeRoot("原稿"), "無い/深い")).found).toBe(false);
  });

  it("revealDir は読んだ節を読み直さない", async () => {
    const v = vault();
    let calls = 0;
    const original = v.listDirs.bind(v);
    v.listDirs = (d: string) => { calls++; return original(d); };
    const first = await revealDir(v, makeRoot("原稿"), "episodes");
    const before = calls;
    await revealDir(v, first.tree, "episodes");
    expect(calls).toBe(before);
  });

  it("refreshTree は開いている節だけを読み直す", async () => {
    const v = vault();
    const { tree } = await revealDir(v, makeRoot("原稿"), "episodes");
    v.mkdir("新しい");
    v.mkdir("episodes/下書き");
    const next = await refreshTree(v, tree);
    expect(findNode(next, "新しい")).not.toBeNull();
    expect(findNode(next, "episodes/下書き")).not.toBeNull();
    // 閉じていた 設計 は読んでいない
    expect(findNode(next, "設計")?.children).toBeUndefined();
  });

  it("refreshTree は消えたフォルダを落とす", async () => {
    const v = new FakeVault({ "a/1.txt": "x", "b/2.txt": "y" });
    const { tree } = await revealDir(v, makeRoot("原稿"), "");
    expect(findNode(tree, "b")).not.toBeNull();
    v.externalRemove("b/2.txt");
    expect(findNode(await refreshTree(v, tree), "b")).toBeNull();
  });
});
