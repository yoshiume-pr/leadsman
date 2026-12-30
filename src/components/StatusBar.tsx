import { charCountLabel } from "../lib/charCount";
import { pageIndicatorLabel, type PageInfo } from "../lib/pagePaper";
import { saveStateLabel, type SaveMode, type SaveState } from "../lib/saveAction";
import { L } from "../lib/i18n";

export type { SaveState };

/**
 * いま何を触っているか。メモ帳にもなろうの入力欄にもない安心感（設計書 6節）。
 *
 * **嘘を表示しない。** 「保存済み」は書き終わってから出す。失敗は赤で理由ごと出す。
 */
export default function StatusBar({
  path,
  charCount,
  selectedCount = null,
  state,
  saveMode,
  message,
  pages,
  onReloadExternal,
  onOverwrite,
  onRecreate,
  onSaveCopy,
}: {
  path: string;
  charCount: number;
  /** 選択範囲の字数。選んでいなければ null（「選択 0字」と出さない）。 */
  selectedCount?: number | null;
  state: SaveState;
  /** 手動保存のときは、未保存に「Ctrl+S で保存」を添える（押さない限り書かれない） */
  saveMode: SaveMode;
  message?: string;
  /** 「3／12ページ」。編集中で、ページを区切っているときだけ渡す（嘘を出さない）。 */
  pages?: PageInfo | null;
  /** 衝突中（state が conflict）の二択。外の版を読み直す（自分の変更は捨てる） */
  onReloadExternal?: () => void;
  /** 衝突中の二択。自分の版で外の版を上書きする */
  onOverwrite?: () => void;
  /** 開いている話のファイルが無くなったとき。いまの本文で、同じ名前のファイルを作り直す */
  onRecreate?: () => void;
  /** 保存できないとき・無くなったときの逃がし先。保存の窓で場所と名前を選ぶ */
  onSaveCopy?: () => void;
}) {
  const alarming = state === "error" || state === "conflict";
  // 何も開いていないなら、字数も保存状態も言わない。どちらも嘘になる。
  // ただし理由（権限切れ、文字コードの拒否）は消さない。消すと無言で開かなくなる。
  if (!path) {
    return (
      <div
        style={{
          display: "flex", gap: 10, alignItems: "center",
          padding: "8px 4px", fontSize: "0.75rem", fontFamily: "system-ui, sans-serif",
          color: state === "error" ? "#a32d2d" : "#6b6a65",
        }}
      >
        <span>{L("ファイルを選んでください", "Choose a file")}</span>
        {message ? <span role={state === "error" ? "alert" : undefined}>— {message}</span> : null}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex", gap: 10, alignItems: "center",
        padding: "8px 4px", fontSize: "0.75rem",
        color: alarming ? "#a32d2d" : "#6b6a65",
        fontFamily: "system-ui, sans-serif",
        flexWrap: "wrap",
      }}
    >
      <span>{path || L("ファイルを選んでください", "Choose a file")}</span>
      <span>·</span>
      <span>{charCountLabel(charCount, selectedCount)}</span>
      {pages ? (
        <>
          <span>·</span>
          <span>{pageIndicatorLabel(pages)}</span>
        </>
      ) : null}
      <span>·</span>
      <span>{saveStateLabel(state, saveMode)}</span>
      {/* 失敗と衝突は読み上げでも知らせる（目で状態の行を見ていない人にも届くように） */}
      {message ? <span role={alarming ? "alert" : undefined}>— {message}</span> : null}
      {state === "conflict" ? (
        <>
          <button onClick={onReloadExternal}>{L("外の版を読み直す（自分の変更は捨てる）", "Load the outside version (discard my changes)")}</button>
          <button onClick={onOverwrite}>{L("自分の版で上書き保存", "Overwrite with my version")}</button>
        </>
      ) : null}
      {onRecreate ? <button onClick={onRecreate}>{L("この名前で作り直す", "Recreate with this name")}</button> : null}
      {onSaveCopy ? <button onClick={onSaveCopy}>{L("別の名前で保存…", "Save under another name…")}</button> : null}
    </div>
  );
}
