import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, useId } from "react";
import { recentText, type RecentFolder } from "../lib/recentFolders";
import { L } from "../lib/i18n";

/**
 * 「フォルダを変える」と、その右の ▾（最近開いたフォルダの一覧）。二つで一つのボタンに見せる。
 * 窓を出して探し直さなくても、作品のフォルダの間を一押しで行き来できるようにするため。
 *
 * メモ帳なみに素の見た目：部品の追加なし。開く・閉じるは Escape・外のクリック・選択、
 * 中では ↑↓ Enter。ブラウザの既定のボタンの見た目を変えない（隣のボタンと並べて浮かないように）。
 */

const OTHER = () => L("別のフォルダを選ぶ…", "Choose another folder…");
const NEW_WORK = () => L("新しい作品を始める…", "Start a new work…");

interface Row {
  key: string;
  text: string;
  title?: string;
  checked: boolean;
  run: () => void;
}

const menuStyle: CSSProperties = {
  position: "absolute", top: "100%", left: 0, marginTop: 2, zIndex: 20,
  minWidth: 220, maxWidth: 420, padding: "3px 0", boxSizing: "border-box",
  background: "#fff", border: "1px solid #e2e0da", boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
  fontFamily: "system-ui, sans-serif", fontSize: "0.75rem", color: "#43423e", outline: "none",
};

export default function RecentFolderMenu({
  recents,
  currentId,
  onChange,
  onChoose,
  onNewWork,
  onOpen,
}: {
  /** 新しい順 */
  recents: readonly RecentFolder[];
  /** いま開いているフォルダの項目（✓ をつけて押せなくする）。分からなければ null */
  currentId: string | null;
  /** 「フォルダを変える」＝ ダイアログで選ぶ */
  onChange: () => void;
  onChoose: (id: string) => void;
  /** 新しい作品のフォルダを作る窓を出す */
  onNewWork: () => void;
  /** 開く直前。一覧を読み直す合図 */
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // 読み上げに「いまどの項目か」を伝える（焦点は menu の箱に置いたまま、aria-activedescendant で指す）
  const idBase = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const rows: Row[] = [
    ...recents.map((r) => ({
      key: r.id,
      text: recentText(r),
      title: r.title || undefined,
      checked: r.id === currentId,
      run: () => onChoose(r.id),
    })),
    { key: "\0other", text: OTHER(), checked: false, run: onChange },
    { key: "\0new", text: NEW_WORK(), checked: false, run: onNewWork },
  ];
  // 矢印で止まれるのは押せる行だけ（いま開いている行は飛ばす）
  const enabled = rows.map((r, i) => (r.checked ? -1 : i)).filter((i) => i >= 0);

  const show = () => {
    onOpen?.();
    setActive(enabled[0] ?? 0);
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) toggleRef.current?.focus();
  };
  const choose = (row: Row) => {
    if (row.checked) return;
    setOpen(false);
    row.run();
  };

  // 開いたらメニューへ焦点を移す（↑↓ Enter Escape を受けるため）
  useEffect(() => {
    if (open) menuRef.current?.focus();
  }, [open]);

  // 外のクリックで閉じる
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const move = (step: number) => {
    if (enabled.length === 0) return;
    const at = enabled.indexOf(active);
    const next = at < 0 ? 0 : (at + step + enabled.length) % enabled.length;
    setActive(enabled[next]);
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); move(1); break;
      case "ArrowUp": e.preventDefault(); move(-1); break;
      case "Home": e.preventDefault(); setActive(enabled[0] ?? 0); break;
      case "End": e.preventDefault(); setActive(enabled[enabled.length - 1] ?? 0); break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (rows[active]) choose(rows[active]);
        break;
      case "Escape": e.preventDefault(); e.stopPropagation(); close(true); break;
      case "Tab": setOpen(false); break;
    }
  };

  return (
    <span ref={rootRef} style={{ position: "relative", display: "inline-flex" }}>
      <button onClick={onChange} style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}>
        {L("フォルダを変える", "Change folder")}
      </button>
      <button
        ref={toggleRef}
        aria-label={L("最近開いたフォルダ", "Recent folders")}
        title={L("最近開いたフォルダ", "Recent folders")}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) { e.preventDefault(); show(); }
        }}
        style={{ marginLeft: -1, borderTopLeftRadius: 0, borderBottomLeftRadius: 0, padding: "1px 5px" }}
      >
        ▾
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={L("最近開いたフォルダ", "Recent folders")}
          tabIndex={-1}
          aria-activedescendant={rows[active] ? `${idBase}-${active}` : undefined}
          onKeyDown={onMenuKey}
          style={menuStyle}
        >
          {recents.length === 0 ? (
            <div style={{ padding: "4px 12px", color: "#5f5c55" }}>{L("最近開いたフォルダはまだありません", "No recent folders yet")}</div>
          ) : null}
          {rows.map((row, i) => (
            <div key={row.key}>
              {/* 最近のフォルダと、その下の操作のあいだの仕切り */}
              {i === recents.length ? (
                <div role="separator" style={{ borderTop: "1px solid #e2e0da", margin: "3px 0" }} />
              ) : null}
              <div
                id={`${idBase}-${i}`}
                role="menuitem"
                aria-current={row.checked || undefined}
                aria-disabled={row.checked || undefined}
                title={row.title}
                className={i === active && !row.checked ? "menu-active" : undefined}
                onClick={() => choose(row)}
                onMouseEnter={() => { if (!row.checked) setActive(i); }}
                style={{
                  display: "flex", gap: 4, padding: "4px 12px 4px 6px", alignItems: "baseline",
                  cursor: row.checked ? "default" : "pointer",
                  color: row.checked ? "#5f5c55" : undefined,
                  // 選んでいる項目は青い地に白い字（以前の薄いベージュは見えなかった）
                  ...(i === active && !row.checked ? { background: "#1f5fa8", color: "#fff" } : {}),
                }}
              >
                <span aria-hidden style={{ width: 14, flex: "none", textAlign: "center" }}>{row.checked ? "✓" : ""}</span>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.text}</span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </span>
  );
}
