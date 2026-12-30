import { useEffect, useState } from "react";
import { ISSUES_URL, LICENSE_DOCS } from "../lib/appInfo";
import type { Backups } from "../lib/backup";
import { loadKeepBackups, saveKeepBackups } from "../lib/backupPref";
import { KEEP_DAYS, KEEP_LATEST } from "../lib/backup";
import { isTauri } from "../lib/tauriVault";
import type { Vault } from "../lib/vault";
import { L } from "../lib/i18n";

export interface BackupTarget {
  vault: Vault;
  path: string;
  label: string;
}

/**
 * 設定の「控え（前の版）」。原稿の写しがこの PC のどこに・いつまで残るかを見せ、消せるようにする。
 * 共用の PC で未発表の原稿を書く人が、原稿を消しても写しが残ると知らないまま、にならないように。
 */
export function BackupSection({ backups, target }: { backups: Backups; target: BackupTarget | null }) {
  const [where, setWhere] = useState("");
  const [keep, setKeep] = useState(loadKeepBackups);
  // 消すボタンは二度押し（一度目で確かめる）。どちらを確かめているか
  const [asking, setAsking] = useState<"one" | "all" | null>(null);
  const [done, setDone] = useState("");
  useEffect(() => {
    backups.where().then(setWhere, () => setWhere(L("（場所を確かめられませんでした）", "(could not find the location)")));
  }, [backups]);

  const run = async (what: "one" | "all") => {
    if (asking !== what) { setAsking(what); setDone(""); return; }
    setAsking(null);
    try {
      if (what === "all") await backups.clearAll();
      else if (target) await backups.clear(target.vault, target.path);
      setDone(what === "all" ? L("すべての控えを消しました", "All backups were deleted") : L(`${target?.label} の控えを消しました`, `Backups of ${target?.label} were deleted`));
    } catch (e) {
      setDone(L(`消せませんでした: ${e instanceof Error ? e.message : String(e)}`, `Could not delete: ${e instanceof Error ? e.message : String(e)}`));
    }
  };

  return (
    <fieldset>
      <legend>{L("控え（前の版）", "Backups (earlier versions)")}</legend>
      <p className="hint">
        {L("保存のたびに、ときどき前の本文の写しを残しています。「その他」の「前の版を見る・戻す」から戻せます。話ごとに新しい", "From time to time, saving also keeps a copy of the previous text. Restore one from “More” → “View / restore earlier versions”. For each chapter, the newest")} {KEEP_LATEST} {L("個と、それより古いものは一日一つずつ", "versions are kept, plus one a day for older ones, for")} {KEEP_DAYS} {L("日ぶんです。", "days. ")}
        <b>{L("原稿のファイルを消しても、控えは残ります。", "Backups stay even if you delete the manuscript file.")}</b>
      </p>
      <p style={{ margin: 0, overflowWrap: "anywhere" }}>{L("場所：", "Location: ")}<span style={{ userSelect: "all" }}>{where}</span></p>
      <label className="row" style={{ gap: "0.4em" }}>
        <input
          type="checkbox"
          checked={keep}
          onChange={(e) => {
            setKeep(e.target.checked);
            saveKeepBackups(e.target.checked);
            backups.setEnabled(e.target.checked);
          }}
        />
        {L("控えを残す（切ると、保存に失敗したときや書き換えたあとに戻せなくなります）", "Keep backups (if off, you cannot go back after a failed save or a rewrite)")}
      </label>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button type="button" disabled={target === null} onClick={() => void run("one")}>
          {asking === "one" ? L("本当に消す（戻せません）", "Really delete (cannot be undone)") : L("この話の控えを消す", "Delete backups of this chapter")}
        </button>
        <button type="button" onClick={() => void run("all")}>
          {asking === "all" ? L("本当に全部消す（戻せません）", "Really delete all (cannot be undone)") : L("すべての控えを消す", "Delete all backups")}
        </button>
        {asking ? <button type="button" onClick={() => setAsking(null)}>{L("やめる", "Cancel")}</button> : null}
      </div>
      <p className="hint" role="status">{done}</p>
    </fieldset>
  );
}

/** 設定の「このアプリについて」。版・通信の有無・窓口・利用条件を、ネットなしで読めるように。 */
export function AboutSection() {
  const [doc, setDoc] = useState<{ file: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const show = async (file: string) => {
    if (doc?.file === file) { setDoc(null); return; }
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}licenses/${file}`);
      if (!res.ok) throw new Error(String(res.status));
      setDoc({ file, text: await res.text() });
    } catch {
      setDoc({ file, text: L("読み込めませんでした。", "Could not load the document.") });
    }
  };
  return (
    <fieldset>
      <legend>{L("このアプリについて", "About this app")}</legend>
      <p style={{ margin: 0 }}>{L("Leadsman　版", "Leadsman, version")} {__APP_VERSION__}{isTauri() ? "" : L("（ブラウザ版・お試し）", " (browser trial)")}</p>
      <p className="hint">
        {L("原稿の本文は、このパソコンの外へ送りません。通信するのは二つだけです：プレビューで「小説家になろう」の挿絵タグを表示するとき（画像を取りに行きます）と、", "Your manuscript never leaves this computer. The app only goes online for two things: showing Shosetsuka ni Naro illustration tags in the preview (it fetches the image), and ")}
        {isTauri() ? L("起動したときの新しい版の確認です。", "checking for a new version at startup. ") : L("このページそのものの読み込みです。", "loading this page itself. ")}
        {L("使い方の記録は集めていません。", "No usage data is collected.")}
      </p>
      <p style={{ margin: 0 }}>
        {L("不具合の連絡：", "Report a problem: ")}
        {isTauri() ? (
          // デスクトップ版の窓は外のページを開かない。写してブラウザに貼ってもらう
          <>
            <span style={{ userSelect: "all", overflowWrap: "anywhere" }}>{ISSUES_URL}</span>{" "}
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(ISSUES_URL).then(() => setCopied(true), () => {})}
            >
              {copied ? L("写しました", "Copied") : L("アドレスを写す", "Copy address")}
            </button>
          </>
        ) : (
          <a href={ISSUES_URL} target="_blank" rel="noreferrer">{ISSUES_URL}</a>
        )}
      </p>
      <p className="hint">{L("連絡には、原稿の本文を貼らないでください（誰でも読める場所です）。", "Please do not paste your manuscript in a report (anyone can read it).")}</p>
      <p className="hint">{L("無料・無保証です。大切な原稿は、ご自身でも別の場所に写しを取ってください。", "Free, with no warranty. Please keep your own copy of important manuscripts somewhere else.")}</p>
      <div className="row" style={{ flexWrap: "wrap" }}>
        {LICENSE_DOCS.map((d) => (
          <button key={d.file} type="button" aria-expanded={doc?.file === d.file} onClick={() => void show(d.file)}>
            {d.label}
          </button>
        ))}
      </div>
      {doc ? <pre className="license-text" tabIndex={0}>{doc.text}</pre> : null}
    </fieldset>
  );
}
