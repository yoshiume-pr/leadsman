import { visibleRows, type TreeNode } from "../lib/folderTree";
import { L } from "../lib/i18n";

const FONT = "system-ui, sans-serif";
const INDENT_PX = 12;

/**
 * 左の欄の上半分：フォルダの階層。根（Vault の名前）から下へ、開いたところだけを字下げで並べる。
 * いまのフォルダは色で示す——ここが「いまどこか」の唯一の表示（パンくずは出さない）。
 *
 * 見た目は一覧と同じ素朴なもの（system-ui 12px、同じ色）。アイコンの部品は使わず ▸ ▾ だけ。
 * ▸ ▾ は開閉だけ、名前はそのフォルダへ移る（開いていなければ開きもする：App 側）。
 */
export default function FolderTree({
  tree,
  current,
  onSelect,
  onToggle,
}: {
  tree: TreeNode;
  /** いま開いているフォルダ（根からの相対パス。根は ""）。 */
  current: string;
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
}) {
  return (
    <div
      role="tree"
      aria-label={L("フォルダ", "Folders")}
      style={{
        flex: "0 1 auto", maxHeight: "45%", overflow: "auto",
        borderBottom: "1px solid #e2e0da", paddingBottom: 6, fontFamily: FONT, fontSize: "0.75rem",
      }}
    >
      {visibleRows(tree).map(({ node, depth }) => {
        // 読んだ結果が子なしなら印は出さない（開けるように見せて、開いたら何も無いのは嘘になる）。
        // 未読は子があるか分からないので、▸ を出す
        const leaf = node.children !== undefined && node.children.length === 0;
        const here = node.path === current;
        return (
          <div
            key={node.path}
            role="treeitem"
            aria-selected={here}
            aria-expanded={leaf ? undefined : node.expanded}
            style={{
              display: "flex", alignItems: "center", paddingLeft: depth * INDENT_PX,
              background: here ? "#e6f1fb" : "transparent", borderRadius: 4,
            }}
          >
            <button
              onClick={() => onToggle(node.path)}
              disabled={leaf}
              aria-label={node.expanded ? L(`${node.name}を閉じる`, `Collapse ${node.name}`) : L(`${node.name}を開く`, `Expand ${node.name}`)}
              style={{
                width: 18, flex: "none", padding: "5px 0", border: "none", background: "transparent",
                color: "#5f5c55", cursor: leaf ? "default" : "pointer", fontSize: "0.75rem", fontFamily: FONT,
              }}
            >
              {leaf ? "" : node.expanded ? "▾" : "▸"}
            </button>
            <button
              onClick={() => onSelect(node.path)}
              title={node.path || node.name}
              aria-current={here ? "true" : undefined}
              style={{
                flex: 1, minWidth: 0, textAlign: "left", padding: "5px 4px", border: "none",
                background: "transparent", cursor: "pointer", fontSize: "0.75rem", fontFamily: FONT,
                color: "#43423e", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}
            >
              {node.name}
            </button>
          </div>
        );
      })}
    </div>
  );
}
