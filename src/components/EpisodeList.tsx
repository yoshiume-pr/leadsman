import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { EpisodeList as List } from "../lib/episodeList";
import { RenameForm } from "./FileActions";
import { loadNewFileExt, saveNewFileExt } from "../lib/newFileExt";
import ToggleSwitch from "./ToggleSwitch";
import { episodeLabel } from "../lib/episodeNo";
import {
  MAX_EPISODE_NO,
  nextEpisodeNo,
  validateNewEpisode,
  validatePlainFile,
  type CreateResult,
  type ManuscriptExt,
} from "../lib/newEpisode";
import { L } from "../lib/i18n";

const FONT = "system-ui, sans-serif";

// 選ばれている方を見て分かるようにする（上の帯の 縦書き／横書き と同じ見た目）。
// 左の欄を最小の幅まで狭めても二つが折り返さないよう、余白を詰めて改行を止める
const kindStyle = (active: boolean) => ({
  padding: "2px 6px", whiteSpace: "nowrap" as const,
  ...(active ? { background: "#e6f1fb", color: "#185fa5", borderColor: "#b5d4f4" } : null),
});

/**
 * 新しい話の入力欄。window.prompt は使わない（書いている途中の窓を奪い、
 * 理由を出す場所もない）。理由は入力の下に赤で出し、直るまで「作る」を押せなくする。
 *
 * 「話数つき」（第N話_題.txt）と「話数なし」（題.txt）を選べる。メモや解説を作るのに
 * 話数を考えさせない。開くのは上の帯の「新規作成」（Ctrl+N）からも。
 */
function NewEpisodeForm({
  list,
  onCreate,
  onClose,
  focusTick,
}: {
  list: List;
  /** no が null なら話数なし（題がそのままファイル名）。 */
  onCreate: (no: number | null, title: string, ext: ManuscriptExt) => Promise<CreateResult>;
  /** 開いたまま Ctrl+N が押されるたびに増える。題の欄へ焦点を戻す合図。 */
  focusTick: number;
  /** 閉じる。cancelled は やめる／Escape（呼び出し側が「＋ 新しい話」へ焦点を返す）。 */
  onClose: (cancelled: boolean) => void;
}) {
  // 数値の欄でも文字列で持つ。空欄や途中入力（"1."）を number にすると表示が飛ぶ。
  // 開いた時点の次の話数を初期値にする（開いている間に一覧が変わっても書き換えない）。
  const [noText, setNoText] = useState(() => String(nextEpisodeNo(list)));
  const [title, setTitle] = useState("");
  // 話数なし（題.txt）で作るか。既定は話数つき（これまでの動き）
  const [plain, setPlain] = useState(false);
  // .txt か .md か。前に選んだ方を覚えておく
  const [ext, setExt] = useState<ManuscriptExt>(loadNewFileExt);
  const titleInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // 初回は autoFocus が効く。開いたまま Ctrl+N が来たときだけここで戻す
    if (focusTick > 0) titleInput.current?.focus();
  }, [focusTick]);
  const [busy, setBusy] = useState(false);
  // 作る直前の確認で断られた理由（一覧が古くて重複していた、保存中だった、など）。
  // 入力を直したら消す——前の理由が居座ると、直したのに赤いままに見える。
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errorId = useId();

  // 空欄は NaN（Number("") は 0 になり、メッセージが「1 以上」の理由を取り違える）
  const no = noText.trim() === "" ? NaN : Number(noText);
  const inputError = plain
    ? validatePlainFile(title, [...list.numbered, ...list.unnumbered].map((e) => e.fileName), ext)
    : validateNewEpisode(no, title, list);
  const error = inputError ?? submitError;
  // 話数なしで題がまだ空のときは「入れてください」を赤く出さない（開いた直後から怒られる）。
  // 押せないことはボタンの disabled で伝わる
  const shownError = plain && title.trim() === "" ? submitError : error;
  const describedBy = shownError ? errorId : undefined;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    // 無効な間・作成中は何もしない（Enter はボタンの disabled を迂回するので、ここでも見る）
    if (error !== null || busy) return;
    setBusy(true);
    try {
      const result = await onCreate(plain ? null : no, title, ext);
      if (result.ok) onClose(false);
      else setSubmitError(result.reason ?? null);
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // 日本語入力の変換中の Enter（確定）と Escape（変換の取り消し）は IME のもの。
    // ここで拾うと、変換の途中のタイトルのまま作ってしまう／フォームごと閉じてしまう。
    // keyCode 229 は、確定の keydown が isComposing=false で届く Safari 系の目印。
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      // 暗黙の送信まで止める（確定の Enter で、そのまま作ってしまわないように）
      if (e.key === "Enter") e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      onClose(true);
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      // 入力欄の Enter はここで引き受ける（ブラウザ任せの暗黙の送信を止める）。
      // ボタン上の Enter は、そのボタンの押下として任せる。
      e.preventDefault();
      void submit();
    }
  };

  const input = {
    fontSize: "0.75rem", fontFamily: FONT, boxSizing: "border-box" as const,
    padding: "3px 5px", border: "1px solid #d3d1c7", borderRadius: 3,
    background: "#fff", color: "#43423e",
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={onKeyDown}
      style={{
        display: "flex", flexDirection: "column", gap: 6, padding: "6px 6px 10px",
        marginBottom: 6, borderBottom: "1px solid #e2e0da", fontFamily: FONT, fontSize: "0.75rem",
      }}
    >
      {/* 縦書き／横書きと同じ作り：いまどちらかを出す */}
      <div role="group" aria-label={L("ファイル名の形", "Type of file name")} style={{ display: "flex", gap: 4 }}>
        <button
          type="button" aria-pressed={!plain} style={kindStyle(!plain)}
          onClick={() => { setPlain(false); setSubmitError(null); }}
        >
          {L("話数つき", "Numbered")}
        </button>
        <button
          type="button" aria-pressed={plain} style={kindStyle(plain)}
          onClick={() => { setPlain(true); setSubmitError(null); }}
        >
          {L("話数なし", "No number")}
        </button>
      </div>
      {plain ? null : (
        <label style={{ display: "flex", flexDirection: "column", gap: 2, color: "#5f5c55" }}>
          {L("話数", "Chapter no.")}
          <input
            type="number" min={1} max={MAX_EPISODE_NO} step={1} value={noText}
            onChange={(e) => { setNoText(e.target.value); setSubmitError(null); }}
            aria-describedby={describedBy}
            style={{ ...input, width: 80 }}
          />
        </label>
      )}
      <label style={{ display: "flex", flexDirection: "column", gap: 2, color: "#5f5c55" }}>
        {plain ? L("タイトル（ファイル名になります）", "Title (used as the file name)") : L("タイトル", "Title")}
        <input
          ref={titleInput}
          type="text" value={title} autoFocus
          onChange={(e) => { setTitle(e.target.value); setSubmitError(null); }}
          aria-describedby={describedBy}
          style={{ ...input, width: "100%" }}
        />
      </label>
      <div><ToggleSwitch
        label={L("形式", "Format")}
        options={[".txt", ".md"]}
        first={ext === ".txt"}
        title={L("ファイルの種類。中身はどちらも同じ、ただの文字です", "File type. Both are the same plain text inside.")}
        onToggle={() => {
          const next = ext === ".txt" ? ".md" : ".txt";
          setExt(next);
          saveNewFileExt(next);
          setSubmitError(null);
        }}
      /></div>
      {shownError && (
        <div id={errorId} role="alert" style={{ color: "#a32d2d", fontSize: "0.75rem" }}>{shownError}</div>
      )}
      <div style={{ display: "flex", gap: 6 }}>
        <button type="submit" disabled={error !== null || busy}>{L("作る", "Create")}</button>
        <button type="button" onClick={() => onClose(true)}>{L("やめる", "Cancel")}</button>
      </div>
    </form>
  );
}

/**
 * 左の一覧（設計書 6節）。**いま開いているフォルダ**のファイルを並べる
 * （フォルダの切り替えは上の FolderTree）。話数のないファイルは下の別枠に**必ず出す**
 * ——消すと「開けないファイル」が生まれる。
 */
export default function EpisodeList({
  list,
  current,
  onSelect,
  onCreate,
  creating,
  onCreatingChange,
  focusTick,
  onRefresh,
  onNewFolder,
  onRename,
  onDelete,
  onSaveCopy,
}: {
  list: List;
  current: string | null;
  onSelect: (fileName: string) => void;
  /** 新しい話を作る（no が null なら話数なし）。作れて開けたら ok、失敗なら ok: false（入力欄で直せる理由は reason）。 */
  onCreate: (no: number | null, title: string, ext: ManuscriptExt) => Promise<CreateResult>;
  /**
   * 入力欄を開いているか。上の帯の「新規作成」（Ctrl+N）からも開くので、開閉は App が持つ。
   */
  creating: boolean;
  onCreatingChange: (open: boolean) => void;
  /** 開いたままもう一度開く操作があった合図（題の欄へ焦点を戻す）。 */
  focusTick: number;
  /**
   * 一覧を読み直す（開いている話が外で変わっていないかも確かめる）。
   * 外から足された話は自動でも反映されるが、同期の遅れなどで見えないときに押せる手段を残す。
   */
  onRefresh: () => void;
  /** いまのフォルダの中に、新しいフォルダを作る窓を出す。 */
  onNewFolder: () => void;
  /** 名前を変える。変えられたら null、だめなら入力欄に出す理由。 */
  onRename: (fileName: string, next: string) => Promise<string | null>;
  /** 削除を頼む（確認は App が出す）。 */
  onDelete: (fileName: string) => void;
  /** 開いている話の写しを、保存の窓で選んだ場所に書く。 */
  onSaveCopy: () => void;
}) {
  // 行の「…」で開いた操作と、改名の入力欄。どちらも一度に一つ
  const [actions, setActions] = useState<{ fileName: string; renaming: boolean } | null>(null);
  const allNames = [...list.numbered, ...list.unnumbered].map((e) => e.fileName);
  const listRef = useRef<HTMLDivElement>(null);
  /** 閉じて、その行に焦点を返す。 */
  const closeActions = (fileName: string) => {
    setActions(null);
    requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll<HTMLButtonElement>("[data-file]") ?? [];
      Array.from(rows).find((b) => b.dataset.file === fileName)?.focus();
    });
  };
  // やめる／Escape で閉じたあと、「＋ 新しい話」に焦点を返す。フォームが消えると
  // 焦点は body に落ちて、キーボードで操作している作者が一覧の先頭から辿り直しになる。
  // ボタンはフォームを閉じて初めて現れるので、閉じたあとの effect で戻す。
  const openButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!creating && refocus.current) {
      refocus.current = false;
      openButton.current?.focus();
    }
  }, [creating]);

  // 第2引数は `text`。`label`（見出しに使う prop）を隠してしまわないように。
  const row = (fileName: string, text: string, muted = false) => {
    const open = actions?.fileName === fileName;
    const isCurrent = fileName === current;
    return (
    <div key={fileName} className={isCurrent || open ? "ep-row on" : "ep-row"}>
    <button
      data-file={fileName}
      onClick={() => onSelect(fileName)}
      title={L("F2 で名前を変える・Delete で削除", "F2 to rename, Delete to delete")}
      onKeyDown={(e) => {
        if (e.key === "F2") { e.preventDefault(); setActions({ fileName, renaming: true }); }
        else if (e.key === "Delete") { e.preventDefault(); onDelete(fileName); }
      }}
      style={{
        display: "block", width: "100%", textAlign: "left",
        padding: "5px 6px", border: "none", borderRadius: 4, cursor: "pointer",
        fontSize: "0.75rem", fontFamily: "system-ui, sans-serif",
        background: fileName === current ? "#e6f1fb" : "transparent",
        color: muted ? "#5f5c55" : "#43423e",
      }}
    >
      {text}
      {/* 同じ題の .txt と .md が並んでも見分けられるように */}
      {/\.txt$/i.test(fileName) ? null : <small style={{ marginLeft: "0.5em" }}>.md</small>}
    </button>
      {/* Tab で全部の行の「…」を通らせない。行の上では F2 と Delete が使える */}
      <button
        className="ep-more"
        tabIndex={isCurrent || open ? 0 : -1}
        aria-label={L(`${text}の名前を変える・削除する`, `Rename or delete ${text}`)}
        aria-expanded={open}
        title={L("名前を変える・削除", "Rename / delete")}
        onClick={() => setActions(open ? null : { fileName, renaming: false })}
      >
        …
      </button>
      {open && !actions.renaming ? (
        <div className="ep-actions" onKeyDown={(e) => { if (e.key === "Escape") closeActions(fileName); }}>
          <button onClick={() => setActions({ fileName, renaming: true })}>{L("名前を変える", "Rename")}</button>
          <button onClick={() => { setActions(null); onDelete(fileName); }}>{L("削除", "Delete")}</button>
          {isCurrent ? <button onClick={() => { closeActions(fileName); onSaveCopy(); }}>{L("写しを保存…", "Save a copy…")}</button> : null}
        </div>
      ) : null}
      {open && actions.renaming ? (
        <RenameForm
          fileName={fileName}
          existing={allNames}
          onRename={(next) => onRename(fileName, next)}
          onClose={closeActions}
        />
      ) : null}
    </div>
    );
  };

  return (
    // どのフォルダの一覧かは、上のフォルダの階層（FolderTree）が示す
    <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 4, paddingTop: 6 }}>
      {creating ? (
        <NewEpisodeForm
          list={list}
          onCreate={onCreate}
          focusTick={focusTick}
          onClose={(cancelled) => { refocus.current = cancelled; onCreatingChange(false); }}
        />
      ) : null}
      {/* 左の欄を狭めたとき、ボタンの字が縦に折れるより、ボタンごと次の行へ回る方が読める */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, margin: "0 6px 8px" }}>
        {creating ? null : (
          <button
            ref={openButton}
            onClick={() => onCreatingChange(true)}
            style={{ padding: "3px 8px", fontSize: "0.75rem", fontFamily: FONT, color: "#43423e", cursor: "pointer", whiteSpace: "nowrap" }}
          >
            {L("＋ 新しい話", "+ Chapter")}
          </button>
        )}
        <button
          onClick={onNewFolder}
          title={L("いま開いているフォルダの中に、章や部のフォルダを作る", "Create a folder for a part or section inside the open folder")}
          style={{ padding: "3px 8px", fontSize: "0.75rem", fontFamily: FONT, color: "#43423e", cursor: "pointer", whiteSpace: "nowrap" }}
        >
          {L("＋ フォルダ", "+ Folder")}
        </button>
        <button
          onClick={onRefresh}
          title={L("フォルダを読み直す（外で足した話・書き換えた話を反映）", "Read the folder again (picks up chapters added or changed elsewhere)")}
          style={{ padding: "3px 8px", fontSize: "0.75rem", fontFamily: FONT, color: "#43423e", cursor: "pointer", whiteSpace: "nowrap" }}
        >
          {L("更新", "Refresh")}
        </button>
      </div>
      {list.numbered.length === 0 && list.unnumbered.length === 0 && (
        // エラーではない：まだ何も書いていないフォルダか、章のフォルダを束ねる親
        <div style={{ fontSize: "0.75rem", color: "#5f5c55", padding: "4px 6px" }}>
          {L("このフォルダにはまだ話がありません", "There are no chapters in this folder yet")}
        </div>
      )}
      {list.numbered.map((e) => row(e.fileName, episodeLabel(e)))}
      {list.unnumbered.length > 0 && (
        <div
          style={{
            fontSize: "0.75rem", color: "#5f5c55", padding: "8px 6px 2px",
            borderTop: "1px solid #e2e0da", marginTop: 6,
          }}
        >
          {L("話数なし", "No number")}
        </div>
      )}
      {list.unnumbered.map((e) => row(e.fileName, episodeLabel(e), true))}
    </div>
  );
}
