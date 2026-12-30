import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { splitExt, validateRename } from "../lib/newEpisode";
import ToggleSwitch from "./ToggleSwitch";
import { L } from "../lib/i18n";

/** 改名の入力欄。一覧の行のすぐ下に開く。拡張子は .txt と .md だけを行き来できる。 */
export function RenameForm({
  fileName,
  existing,
  onRename,
  onClose,
}: {
  fileName: string;
  existing: readonly string[];
  /** 変えられたら null、だめなら理由 */
  onRename: (next: string) => Promise<string | null>;
  /** 閉じる。焦点を返す行の名前を渡す（変えたあとは新しい名前） */
  onClose: (focusName: string) => void;
}) {
  const [stem, oldExt] = splitExt(fileName);
  const [ext, setExt] = useState(oldExt);
  const isMd = ext.toLowerCase() === ".md";
  const [value, setValue] = useState(stem);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const error = failed ?? validateRename(fileName, value, existing, ext);
  const same = value.trim() === stem && ext === oldExt;
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || error !== null) return;
    if (same) { onClose(fileName); return; }
    setBusy(true);
    const why = await onRename(value.trim() + ext);
    setBusy(false);
    if (why === null) onClose(value.trim() + ext);
    else setFailed(why);
  };

  return (
    <form
      className="file-form"
      onSubmit={submit}
      onKeyDown={(e) => {
        // 変換中の Enter と Esc は日本語入力のもの
        if (e.nativeEvent.isComposing || e.keyCode === 229) {
          if (e.key === "Enter") e.preventDefault();
          return;
        }
        if (e.key === "Escape") onClose(fileName);
      }}
    >
      <label>
        {L("新しい名前", "New name")}
        <input
          ref={input}
          type="text"
          value={value}
          onChange={(e) => { setValue(e.target.value); setFailed(null); }}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
        />
      </label>
      <ToggleSwitch
        label={L("形式", "Format")}
        options={[".txt", ".md"]}
        first={!isMd}
        onToggle={() => {
          const next = isMd ? ".txt" : ".md";
          // 元と同じ種類に戻すなら、元の書き方（.TXT など）のまま
          setExt(next === oldExt.toLowerCase() ? oldExt : next);
          setFailed(null);
        }}
      />
      {error ? <div id={errorId} role="alert">{error}</div> : null}
      <div>
        <button type="submit" disabled={busy || error !== null}>{L("変える", "Rename")}</button>
        <button type="button" onClick={() => onClose(fileName)}>{L("やめる", "Cancel")}</button>
      </div>
    </form>
  );
}

/** 削除の確認。最初の焦点は「やめる」に置く（Enter の勢いで消さない）。 */
export function DeleteDialog({
  fileName,
  toTrash,
  onDelete,
  onClose,
}: {
  fileName: string | null;
  /** true ならごみ箱へ移す（デスクトップ版）。false は元に戻せない（ブラウザ版） */
  toTrash: boolean;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const textId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (fileName !== null && !d.open) d.showModal();
    if (fileName === null && d.open) d.close();
  }, [fileName]);

  return (
    <dialog ref={ref} className="settings" role="alertdialog" aria-labelledby={titleId} aria-describedby={textId} onClose={onClose}>
      <div className="settings-head">
        <h2 id={titleId}>{toTrash ? L("ごみ箱に移しますか", "Move to the Recycle Bin?") : L("削除しますか", "Delete this file?")}</h2>
      </div>
      <div className="settings-body">
        <p id={textId} style={{ margin: 0 }}>
          <b>{fileName}</b>
          <br />
          {toTrash ? L("Windows のごみ箱から元に戻せます。", "You can restore it from the Windows Recycle Bin.") : L("ブラウザ版ではごみ箱に入りません。元に戻せません。", "The browser version does not use the Recycle Bin. This cannot be undone.")}
        </p>
      </div>
      <div className="settings-foot" style={{ justifyContent: "flex-end" }}>
        <button type="button" autoFocus onClick={onClose}>{L("やめる", "Cancel")}</button>
        <button type="button" className="danger" onClick={onDelete}>{toTrash ? L("ごみ箱に移す", "Move to Recycle Bin") : L("削除する", "Delete")}</button>
      </div>
    </dialog>
  );
}
