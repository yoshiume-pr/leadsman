import { useEffect, useId, useRef, useState } from "react";
import type { BackupEntry } from "../lib/backup";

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
        <h2 id={titleId}>前の版{fileName ? `：${fileName}` : ""}</h2>
        <button type="button" onClick={onClose}>閉じる</button>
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
      if (text === null) throw new Error("ファイルが見つかりません");
      setChosen({ name, text: text.replace(/\r\n/g, "\n") });
      setError(null);
    } catch (e) {
      if (wanted.current === name) setError(`この版を読めませんでした: ${e instanceof Error ? e.message : String(e)}`);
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
      setError(`控えを読めませんでした: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  useEffect(() => {
    void start.current();
  }, []);

  if (entries === null) return <p className="settings-body" role="status">読み込み中…</p>;
  return (
    <>
      <div className="settings-body">
        {error ? <p role="alert" style={{ margin: 0, color: "#a32d2d" }}>{error}</p> : null}
        {entries.length === 0 ? (
          <p className="hint">この話の控えはまだありません。書き直して保存すると、それまでの本文がここに残ります。</p>
        ) : (
          <div className="history-panes">
            <ul aria-label="控えの一覧">
              {entries.map((e) => (
                <li key={e.name}>
                  <button type="button" aria-pressed={chosen?.name === e.name} onClick={() => void choose(e.name)}>
                    <b>{when(e.at)}</b>　{e.chars.toLocaleString()}字
                    <small>{e.why}</small>
                  </button>
                </li>
              ))}
            </ul>
            <textarea aria-label="選んだ版の本文" readOnly spellCheck={false} value={chosen?.text ?? ""} />
          </div>
        )}
      </div>
      <div className="settings-foot">
        <p className="hint">戻す前の、いまの本文も控えに残ります。</p>
        <button type="button" disabled={chosen === null} onClick={() => chosen && onRestore(chosen.text)}>
          この版に戻す
        </button>
      </div>
    </>
  );
}
