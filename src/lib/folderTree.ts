import type { Vault } from "./vault";

/**
 * 左の欄のフォルダの階層（根から下へ）。画面は見た目だけを持ち、木の組み立てと
 * 更新はここ（純粋な関数）に置く。
 *
 * 子は**開いたとき**に一段ずつ読む（children が undefined = まだ読んでいない）。
 * 原稿のフォルダは OneDrive 上に深く広がることがあり、最初に全部を読むと開くのが遅い。
 * 木は不変として扱い、更新は新しい木を返す（React の state にそのまま載せられる）。
 */
export interface TreeNode {
  /** 根からの相対パス。根は ""。区切りは "/"。 */
  path: string;
  /** 画面に出す名前。根は Vault の名前。 */
  name: string;
  /** 読んだ子のフォルダ。undefined は未読、[] は読んだが子なし。 */
  children?: TreeNode[];
  expanded: boolean;
}

/** 親のパスと名前をつなぐ（親が根 "" なら名前だけ）。 */
export function joinTreePath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

/** 根の節。開いた状態で、子はまだ読んでいない。 */
export function makeRoot(name: string): TreeNode {
  return { path: "", name, expanded: true };
}

/** フォルダ名の並べ方（原稿の一覧と同じ ja の照合。数字は数として並べる：第2章、第10章）。 */
export function sortFolderNames(names: string[]): string[] {
  return [...names].sort((a, b) => a.localeCompare(b, "ja", { numeric: true }));
}

/**
 * dir までの根からの道すじ。根 "" を含む。["", "episodes", "episodes/old"] のように、
 * 現在のフォルダを見せるために開くべき節。
 */
export function ancestorPaths(dir: string): string[] {
  const parts = dir.split("/").filter(Boolean);
  const out = [""];
  for (let i = 1; i <= parts.length; i++) out.push(parts.slice(0, i).join("/"));
  return out;
}

/** path の節に map を当てた新しい木を返す。無ければ同じ木のまま。 */
function mapNode(root: TreeNode, path: string, fn: (n: TreeNode) => TreeNode): TreeNode {
  if (root.path === path) return fn(root);
  if (!root.children) return root;
  // path は root.path の下にあるものだけを辿る（兄弟の枝は触らない）
  const under = root.path === "" ? true : path.startsWith(`${root.path}/`);
  if (!under) return root;
  let changed = false;
  const children = root.children.map((c) => {
    const next = mapNode(c, path, fn);
    if (next !== c) changed = true;
    return next;
  });
  return changed ? { ...root, children } : root;
}

export function findNode(root: TreeNode, path: string): TreeNode | null {
  if (root.path === path) return root;
  for (const c of root.children ?? []) {
    const hit = findNode(c, path);
    if (hit) return hit;
  }
  return null;
}

/**
 * path の節の子を、読んだ名前で置き換える。名前の順に並べる。
 * **前から居る子は作り直さない**（開いている・読んだ中身を保つ）。居なくなったフォルダは落とす。
 */
export function setChildren(root: TreeNode, path: string, names: string[]): TreeNode {
  return mapNode(root, path, (node) => {
    const before = new Map((node.children ?? []).map((c) => [c.name, c]));
    const children = sortFolderNames(names).map(
      (name) => before.get(name) ?? { path: joinTreePath(node.path, name), name, expanded: false }
    );
    return { ...node, children };
  });
}

/** 開閉を切り替える（expanded を渡せばその値にする）。 */
export function toggleNode(root: TreeNode, path: string, expanded?: boolean): TreeNode {
  return mapNode(root, path, (n) => {
    const next = expanded ?? !n.expanded;
    // 変わらないなら同じ節を返す（画面の再描画と、更新の競合判定のため）
    return next === n.expanded ? n : { ...n, expanded: next };
  });
}

/** 画面に並べる行（開いている節の子だけ）。depth は字下げの段数。 */
export function visibleRows(root: TreeNode): { node: TreeNode; depth: number }[] {
  const out: { node: TreeNode; depth: number }[] = [];
  const walk = (node: TreeNode, depth: number) => {
    out.push({ node, depth });
    if (!node.expanded) return;
    for (const c of node.children ?? []) walk(c, depth + 1);
  };
  walk(root, 0);
  return out;
}

/**
 * 根から dir まで、道すじの節を開いて子を読む。dir が本当にあるときだけ found を true にする。
 * （「前回のフォルダが残っているか」の確かめも兼ねる：途中の名前が子に無ければ found = false。）
 * 読めなかったら投げる——存在しないと取り違えない。
 */
export async function revealDir(
  vault: Vault,
  tree: TreeNode,
  dir: string
): Promise<{ tree: TreeNode; found: boolean }> {
  let next = tree;
  for (const path of ancestorPaths(dir)) {
    let node = findNode(next, path);
    if (node === null) return { tree: next, found: false };
    // 未読の節だけ読む（読んだ節を読み直さない。最新にするのは refreshTree）
    if (node.children === undefined) {
      next = setChildren(next, path, await vault.listDirs(path));
      node = findNode(next, path);
      if (node === null) return { tree: next, found: false };
    }
    next = toggleNode(next, path, true);
  }
  return { tree: next, found: true };
}

/**
 * 開いている節をすべて読み直す（更新ボタン用）。外で足された・消されたフォルダが反映される。
 * 閉じている節は読まない。消されたフォルダは listDirs が空を返すので、子なしになる。
 * 読めなかったら（許可切れなど）投げる——古い木のまま黙らない。
 */
export async function refreshTree(vault: Vault, tree: TreeNode): Promise<TreeNode> {
  let next = tree;
  const walk = async (path: string): Promise<void> => {
    const node = findNode(next, path);
    if (node === null || !node.expanded || node.children === undefined) return;
    next = setChildren(next, path, await vault.listDirs(path));
    for (const c of findNode(next, path)?.children ?? []) await walk(c.path);
  };
  await walk("");
  return next;
}
