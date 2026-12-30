import { useEffect, useId, useRef, useState } from "react";
import { L } from "../lib/i18n";

/**
 * 名前を一つ入れて作る小さな窓。「新しい作品」と「新しいフォルダ」で使う。
 *
 * 失敗の理由は窓の中に出し、名前は消さない（同じ名前があった、など直せるものが多い）。
 * onSubmit は、できたら null、だめなら理由、取り消されたら "" を返す（窓は開いたまま）。
 */
export default function NameDialog({
  title,
  label,
  note,
  submitLabel,
  validate,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  note: string;
  submitLabel: string;
  /** 使えない名前なら理由。空のときは呼ばない */
  validate: (name: string) => string | null;
  onSubmit: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const noteId = useId();
  const errorId = useId();
  const [name, setName] = useState("");
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  const empty = name.trim() === "";
  const problem = empty ? null : validate(name.trim());
  const shown = problem ?? failed;

  const submit = async () => {
    if (empty || problem !== null || busy) return;
    setBusy(true);
    setFailed("");
    try {
      const why = await onSubmit(name.trim());
      if (why === null) onClose();
      else setFailed(why);
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className="settings" aria-labelledby={titleId} onClose={onClose}>
      <form
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
        onKeyDown={(e) => {
          // 変換を確定する Enter で作ってしまわない
          if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
        }}
      >
        <div className="settings-head">
          <h2 id={titleId}>{title}</h2>
        </div>
        <div className="settings-body name-dialog">
          <label>
            {label}
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => { setName(e.target.value); setFailed(""); }}
              aria-describedby={shown ? `${noteId} ${errorId}` : noteId}
              aria-invalid={shown ? true : undefined}
            />
          </label>
          <p id={noteId}>{note}</p>
          {shown ? <p id={errorId} role="alert">{shown}</p> : null}
        </div>
        <div className="settings-foot" style={{ justifyContent: "flex-end" }}>
          <button type="button" onClick={onClose}>{L("やめる", "Cancel")}</button>
          <button type="submit" disabled={empty || problem !== null || busy}>{submitLabel}</button>
        </div>
      </form>
    </dialog>
  );
}
