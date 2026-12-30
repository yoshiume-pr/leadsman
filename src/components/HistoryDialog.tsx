import { useEffect, useId, useRef, useState } from "react";
import { whyLabel, type BackupEntry } from "../lib/backup";
import { L } from "../lib/i18n";

const when = (d: Date) =>
  `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/**
 * 「前の版」：開いている話の控え（lib/backup.ts）を新しい順に並べ、読んで、戻す。
 * 戻すのは編集面の本文だけで、いまの本文も先に控えに入る。だから押し間違えても取り返せる。
 */
export default function HistoryDialog({
  open,
  fileName,
  load,
  read,
  onRestore,
  onClose,
}: {
  open: boolean;
  fileName: string | null;
  load: () => Promise<BackupEntry[]>;
  read: (name: string) => Promise<string | null>;
  onRestore: (text: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="settings history" aria-labelledby={titleId} onClose={onClose}>
      <div className="settings-head">
        <h2 id={titleId}>{L("前の版", "Earlier versions")}{fileName ? L(`：${fileName}`, `: ${fileName}`) : ""}</h2>
        <button type="button" onClick={onClose}>{L("閉じる", "Close")}</button>
      </div>
      {/* 開くたびに読み直す（閉じている間は中身を持たない） */}
      {open ? <Versions load={load} read={read} onRestore={onRestore} /> : null}
    </dialog>
  );
}

function Versions({
  load,
  read,
  onRestore,
}: {
  load: () => Promise<BackupEntry[]>;
  read: (name: string) => Promise<string | null>;
  onRestore: (text: string) => void;
}) {
  const [entries, setEntries] = useState<BackupEntry[] | null>(null);
  const [chosen, setChosen] = useState<{ name: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 続けて選んだとき、遅れて届いた古い方で上書きしない
  const wanted = useRef<string | null>(null);

  const choose = async (name: string) => {
    wanted.current = name;
    try {
      const text = await read(name);
      if (wanted.current !== name) return;
      if (text === null) throw new Error(L("ファイルが見つかりません", "The file was not found"));
      setChosen({ name, text: text.replace(/\r\n/g, "\n") });
      setError(null);
    } catch (e) {
      if (wanted.current === name) setError(L(`この版を読めませんでした: ${e instanceof Error ? e.message : String(e)}`, `Could not read this version: ${e instanceof Error ? e.message : String(e)}`));
    }
  };

  // 開いたら一覧を読み、いちばん新しい版を出しておく
  const start = useRef(async () => {
    try {
      const all = await load();
      setEntries(all);
      if (all[0]) await choose(all[0].name);
    } catch (e) {
      setEntries([]);
      setError(L(`控えを読めませんでした: ${e instanceof Error ? e.message : String(e)}`, `Could not read the backups: ${e instanceof Error ? e.message : String(e)}`));
    }
  });
  useEffect(() => {
    void start.current();
  }, []);

  if (entries === null) return <p className="settings-body" role="status">{L("読み込み中…", "Loading…")}</p>;
  return (
    <>
      <div className="settings-body">
        {error ? <p role="alert" style={{ margin: 0, color: "#a32d2d" }}>{error}</p> : null}
        {entries.length === 0 ? (
          <p className="hint">{L("この話の控えはまだありません。書き直して保存すると、それまでの本文がここに残ります。", "There are no backups of this chapter yet. When you rewrite and save, the previous text is kept here.")}</p>
        ) : (
          <div className="history-panes">
            <ul aria-label={L("控えの一覧", "List of backups")}>
              {entries.map((e) => (
                <li key={e.name}>
                  <button type="button" aria-pressed={chosen?.name === e.name} onClick={() => void choose(e.name)}>
                    <b>{when(e.at)}</b>　{e.chars.toLocaleString()}{L("字", " chars")}
                    <small>{whyLabel(e.why)}</small>
                  </button>
                </li>
              ))}
            </ul>
            <textarea lang="ja" aria-label={L("選んだ版の本文", "Text of the selected version")} readOnly spellCheck={false} value={chosen?.text ?? ""} />
          </div>
        )}
      </div>
      <div className="settings-foot">
        <p className="hint">{L("戻す前の、いまの本文も控えに残ります。", "The current text is also backed up before restoring.")}</p>
        <button type="button" disabled={chosen === null} onClick={() => chosen && onRestore(chosen.text)}>
          {L("この版に戻す", "Restore this version")}
        </button>
      </div>
    </>
  );
}
