import { useEffect, useId, useRef, useState } from "react";
import {
  CHARS_MAX,
  CHARS_MIN,
  DOCX_PRESETS,
  FONT_PT_MAX,
  FONT_PT_MIN,
  LINES_MAX,
  LINES_MIN,
  PAPERS,
  sameLayout,
  validateLayout,
  type DocxLayout,
  type PaperId,
} from "../lib/docx/layout";
import type { ExportScope } from "../lib/docx/exportManuscript";
import { loadDocxExportPrefs, saveDocxExportPrefs, type DocxExportPrefs } from "../lib/docx/exportPref";

export interface ExportRequest extends DocxExportPrefs {
  title: string;
}

/** 書き出しの結果。ok なら保存できた。取り消しは ok: false・message なし。 */
export interface ExportOutcome {
  ok: boolean;
  message?: string;
  notes?: string[];
}

/**
 * 「Word に書き出す」の画面。応募用の .docx を作って、作者の選んだ場所に保存する。
 * 書くのはこれまでどおり .txt。.docx は書き出しのときだけ作り、エディタは開かない。
 *
 * 設定画面（SettingsDialog）と同じく本物の `<dialog>`。設定は変えたらすぐ覚える
 * （題だけは作品ごとなので覚えない）。
 */
export default function ExportDocxDialog({
  open,
  onClose,
  onExport,
  currentLabel,
  folderCount,
  titleFor,
}: {
  open: boolean;
  onClose: () => void;
  onExport: (req: ExportRequest) => Promise<ExportOutcome>;
  /** いま開いている話の名前。開いていなければ null。 */
  currentLabel: string | null;
  /** このフォルダの話数つきの原稿の数。 */
  folderCount: number;
  /** 範囲ごとの題の初めの案。 */
  titleFor: (scope: ExportScope) => string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headId = useId();
  const scopeName = useId();
  const [prefs, setPrefs] = useState<DocxExportPrefs>(loadDocxExportPrefs);
  const [title, setTitle] = useState("");
  const [titleEdited, setTitleEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<ExportOutcome | null>(null);

  // 選べない範囲は選べる方へ倒す
  const scope: ExportScope =
    prefs.scope === "current" && currentLabel === null ? "folder" : prefs.scope === "folder" && folderCount === 0 ? "current" : prefs.scope;

  // 開くたびに題の案を作り直し、前の結果は消す（effect ではなく描画中に直す。App.tsx の createDir と同じ作法）
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle(titleFor(scope));
      setTitleEdited(false);
      setOutcome(null);
    }
  }

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const update = (patch: Partial<DocxExportPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveDocxExportPrefs(next);
    setOutcome(null);
  };
  const setLayout = (patch: Partial<DocxLayout>) => update({ layout: { ...prefs.layout, ...patch } });

  const chooseScope = (s: ExportScope) => {
    update({ scope: s });
    if (!titleEdited) setTitle(titleFor(s));
  };

  const preset = DOCX_PRESETS.find((p) => sameLayout(p.layout, prefs.layout));
  const invalid = validateLayout(prefs.layout);
  const noSource = currentLabel === null && folderCount === 0;
  const canExport = !busy && invalid === null && !noSource && title.trim() !== "";

  const run = async () => {
    if (!canExport) return;
    setBusy(true);
    setOutcome(null);
    try {
      setOutcome(await onExport({ ...prefs, scope, title: title.trim() }));
    } finally {
      setBusy(false);
    }
  };

  const num = (v: string) => (v.trim() === "" ? NaN : Number(v));

  return (
    <dialog ref={ref} className="settings" aria-labelledby={headId} onClose={onClose}>
      <div className="settings-head">
        <h2 id={headId}>Word（.docx）に書き出す</h2>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
      </div>

      <div className="settings-body">
        <p className="hint">
          応募用の Word ファイルを作って保存します。原稿の .txt はそのままで、Word のファイルは開いたり直したりしません。
        </p>

        <fieldset>
          <legend>書き出す範囲</legend>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="radio"
              name={scopeName}
              checked={scope === "current"}
              disabled={currentLabel === null}
              onChange={() => chooseScope("current")}
            />
            いま開いている話{currentLabel ? `（${currentLabel}）` : "（開いていません）"}
          </label>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="radio"
              name={scopeName}
              checked={scope === "folder"}
              disabled={folderCount === 0}
              onChange={() => chooseScope("folder")}
            />
            このフォルダの話を全部、話数の順につなぐ（{folderCount} 本）
          </label>
          <p className="hint">つなぐときは、話数の付いていないファイル（解説・覚書など）は入れません。話のつなぎ目は場面転換（空行一つ）になります。</p>
        </fieldset>

        <fieldset>
          <legend>題と筆名</legend>
          <label className="row">
            <span style={{ minWidth: "3em" }}>題</span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleEdited(true);
                setOutcome(null);
              }}
              style={{ flex: 1, minWidth: "12rem" }}
            />
          </label>
          <label className="row">
            <span style={{ minWidth: "3em" }}>筆名</span>
            <input
              type="text"
              value={prefs.penName}
              onChange={(e) => update({ penName: e.target.value })}
              style={{ flex: 1, minWidth: "12rem" }}
            />
          </label>
          <label className="row" style={{ gap: "0.4em" }}>
            <input type="checkbox" checked={prefs.coverPage} onChange={(e) => update({ coverPage: e.target.checked })} />
            1ページ目に題と筆名だけの表紙を入れる
          </label>
          <p className="hint">
            Word の「文書のプロパティ」の作成者も筆名にします（パソコンのユーザー名は入れません）。表紙を入れるとき、原稿の1行目が題そのものなら本文からは外します。
          </p>
        </fieldset>

        <fieldset>
          <legend>書式</legend>
          <label className="row">
            <span>決まった書式</span>
            <select
              value={preset?.id ?? "custom"}
              onChange={(e) => {
                const p = DOCX_PRESETS.find((x) => x.id === e.target.value);
                if (p) update({ layout: { ...p.layout } });
              }}
            >
              {DOCX_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
              {preset ? null : <option value="custom">自分で決めた書式</option>}
            </select>
          </label>
          <div className="row">
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              1行
              <input
                type="number"
                min={CHARS_MIN}
                max={CHARS_MAX}
                step={1}
                value={Number.isNaN(prefs.layout.chars) ? "" : prefs.layout.chars}
                onChange={(e) => setLayout({ chars: num(e.target.value) })}
                style={{ width: "4.5em" }}
              />
              字
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              ×
              <input
                type="number"
                min={LINES_MIN}
                max={LINES_MAX}
                step={1}
                value={Number.isNaN(prefs.layout.lines) ? "" : prefs.layout.lines}
                onChange={(e) => setLayout({ lines: num(e.target.value) })}
                style={{ width: "4.5em" }}
              />
              行
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              文字
              <input
                type="number"
                min={FONT_PT_MIN}
                max={FONT_PT_MAX}
                step={0.5}
                value={Number.isNaN(prefs.layout.fontPt) ? "" : prefs.layout.fontPt}
                onChange={(e) => setLayout({ fontPt: num(e.target.value) })}
                style={{ width: "4.5em" }}
              />
              pt
            </label>
          </div>
          <div className="row">
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              用紙
              <select value={prefs.layout.paper} onChange={(e) => setLayout({ paper: e.target.value as PaperId })}>
                {PAPERS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              向き
              <select value={prefs.layout.landscape ? "landscape" : "portrait"} onChange={(e) => setLayout({ landscape: e.target.value === "landscape" })}>
                <option value="landscape">横置き</option>
                <option value="portrait">縦置き</option>
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              組み方
              <select value={prefs.layout.vertical ? "vertical" : "horizontal"} onChange={(e) => setLayout({ vertical: e.target.value === "vertical" })}>
                <option value="vertical">縦組</option>
                <option value="horizontal">横組</option>
              </select>
            </label>
          </div>
          <p className="hint">書体は ＭＳ 明朝、ページ番号は下の真ん中に入ります。</p>
          {invalid ? <p role="alert" className="hint" style={{ color: "#a32d2d" }}>{invalid}</p> : null}
          <label className="row" style={{ gap: "0.4em" }}>
            <input type="checkbox" checked={prefs.fullWidth} onChange={(e) => update({ fullWidth: e.target.checked })} />
            半角の英数字・記号を全角に直す（縦組で横に寝るのを防ぐ）
          </label>
        </fieldset>

        {outcome?.message ? (
          <div role="status" className="hint" style={{ color: outcome.ok ? "#1d5c2e" : "#a32d2d" }}>
            <p style={{ margin: 0 }}>{outcome.message}</p>
            {outcome.notes && outcome.notes.length > 0 ? (
              <ul style={{ margin: "0.3em 0 0", paddingLeft: "1.2em" }}>
                {outcome.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="settings-foot">
        <button type="button" onClick={onClose}>
          閉じる
        </button>
        <button type="button" onClick={() => void run()} disabled={!canExport}>
          {busy ? "書き出しています…" : "書き出して保存…"}
        </button>
      </div>
    </dialog>
  );
}
