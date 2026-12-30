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
import { L } from "../lib/i18n";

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
        <h2 id={headId}>{L("Word（.docx）に書き出す", "Export to Word (.docx)")}</h2>
        <button type="button" onClick={onClose}>
          {L("閉じる", "Close")}
        </button>
      </div>

      <div className="settings-body">
        <p className="hint">
          {L("応募用の Word ファイルを作って保存します。原稿の .txt はそのままで、Word のファイルは開いたり直したりしません。", "Creates a Word file for submission. Your .txt manuscript is left as is, and existing Word files are never opened or changed.")}
        </p>

        <fieldset>
          <legend>{L("書き出す範囲", "What to export")}</legend>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="radio"
              name={scopeName}
              checked={scope === "current"}
              disabled={currentLabel === null}
              onChange={() => chooseScope("current")}
            />
            {L("いま開いている話", "The open chapter")}{currentLabel ? L(`（${currentLabel}）`, ` (${currentLabel})`) : L("（開いていません）", " (none open)")}
          </label>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="radio"
              name={scopeName}
              checked={scope === "folder"}
              disabled={folderCount === 0}
              onChange={() => chooseScope("folder")}
            />
            {L(`このフォルダの話を全部、話数の順につなぐ（${folderCount} 本）`, `All chapters in this folder, joined in order (${folderCount})`)}
          </label>
          <p className="hint">{L("つなぐときは、話数の付いていないファイル（解説・覚書など）は入れません。話のつなぎ目は場面転換（空行一つ）になります。", "When joining, files without a chapter number (notes and so on) are left out. Chapters are separated by a scene break (one blank line).")}</p>
        </fieldset>

        <fieldset>
          <legend>{L("題と筆名", "Title and pen name")}</legend>
          <label className="row">
            <span style={{ minWidth: "3em" }}>{L("題", "Title")}</span>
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
            <span style={{ minWidth: "3em" }}>{L("筆名", "Pen name")}</span>
            <input
              type="text"
              value={prefs.penName}
              onChange={(e) => update({ penName: e.target.value })}
              style={{ flex: 1, minWidth: "12rem" }}
            />
          </label>
          <label className="row" style={{ gap: "0.4em" }}>
            <input type="checkbox" checked={prefs.coverPage} onChange={(e) => update({ coverPage: e.target.checked })} />
            {L("1ページ目に題と筆名だけの表紙を入れる", "Put a cover page with only the title and pen name on page 1")}
          </label>
          <p className="hint">
            {L("Word の「文書のプロパティ」の作成者も筆名にします（パソコンのユーザー名は入れません）。表紙を入れるとき、原稿の1行目が題そのものなら本文からは外します。", "The pen name is also set as the author in the Word document properties (your computer user name is not included). With a cover page, the first line of the manuscript is left out of the text if it is the title itself.")}
          </p>
        </fieldset>

        <fieldset>
          <legend>{L("書式", "Format")}</legend>
          <label className="row">
            <span>{L("決まった書式", "Preset")}</span>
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
              {preset ? null : <option value="custom">{L("自分で決めた書式", "Custom")}</option>}
            </select>
          </label>
          <div className="row">
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              {L("1行", "Characters per line")}
              <input
                type="number"
                min={CHARS_MIN}
                max={CHARS_MAX}
                step={1}
                value={Number.isNaN(prefs.layout.chars) ? "" : prefs.layout.chars}
                onChange={(e) => setLayout({ chars: num(e.target.value) })}
                style={{ width: "4.5em" }}
              />
              {L("字", " ")}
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
              {L("行", "lines")}
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              {L("文字", "Font size")}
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
              {L("用紙", "Paper")}
              <select value={prefs.layout.paper} onChange={(e) => setLayout({ paper: e.target.value as PaperId })}>
                {PAPERS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              {L("向き", "Orientation")}
              <select value={prefs.layout.landscape ? "landscape" : "portrait"} onChange={(e) => setLayout({ landscape: e.target.value === "landscape" })}>
                <option value="landscape">{L("横置き", "Landscape")}</option>
                <option value="portrait">{L("縦置き", "Portrait")}</option>
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
              {L("組み方", "Text direction")}
              <select value={prefs.layout.vertical ? "vertical" : "horizontal"} onChange={(e) => setLayout({ vertical: e.target.value === "vertical" })}>
                <option value="vertical">{L("縦組", "Vertical")}</option>
                <option value="horizontal">{L("横組", "Horizontal")}</option>
              </select>
            </label>
          </div>
          <p className="hint">{L("書体は ＭＳ 明朝、ページ番号は下の真ん中に入ります。", "The font is MS Mincho, with the page number at the bottom center.")}</p>
          {invalid ? <p role="alert" className="hint" style={{ color: "#a32d2d" }}>{invalid}</p> : null}
          <label className="row" style={{ gap: "0.4em" }}>
            <input type="checkbox" checked={prefs.fullWidth} onChange={(e) => update({ fullWidth: e.target.checked })} />
            {L("半角の英数字・記号を全角に直す（縦組で横に寝るのを防ぐ）", "Convert half-width letters, digits and symbols to full-width (keeps them upright in vertical text)")}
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
          {L("閉じる", "Close")}
        </button>
        <button type="button" onClick={() => void run()} disabled={!canExport}>
          {busy ? L("書き出しています…", "Exporting…") : L("書き出して保存…", "Export and save…")}
        </button>
      </div>
    </dialog>
  );
}
