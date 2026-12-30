import { useEffect, useState } from "react";
import { ISSUES_URL, LICENSE_DOCS } from "../lib/appInfo";
import type { Backups } from "../lib/backup";
import { loadKeepBackups, saveKeepBackups } from "../lib/backupPref";
import { KEEP_DAYS, KEEP_LATEST } from "../lib/backup";
import { isTauri } from "../lib/tauriVault";
import type { Vault } from "../lib/vault";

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
    backups.where().then(setWhere, () => setWhere("（場所を確かめられませんでした）"));
  }, [backups]);

  const run = async (what: "one" | "all") => {
    if (asking !== what) { setAsking(what); setDone(""); return; }
    setAsking(null);
    try {
      if (what === "all") await backups.clearAll();
      else if (target) await backups.clear(target.vault, target.path);
      setDone(what === "all" ? "すべての控えを消しました" : `${target?.label} の控えを消しました`);
    } catch (e) {
      setDone(`消せませんでした: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <fieldset>
      <legend>控え（前の版）</legend>
      <p className="hint">
        保存のたびに、ときどき前の本文の写しを残しています。「その他」の「前の版を見る・戻す」から戻せます。
        話ごとに新しい {KEEP_LATEST} 個と、それより古いものは一日一つずつ {KEEP_DAYS} 日ぶんです。
        <b>原稿のファイルを消しても、控えは残ります。</b>
      </p>
      <p style={{ margin: 0, overflowWrap: "anywhere" }}>場所：<span style={{ userSelect: "all" }}>{where}</span></p>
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
        控えを残す（切ると、保存に失敗したときや書き換えたあとに戻せなくなります）
      </label>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button type="button" disabled={target === null} onClick={() => void run("one")}>
          {asking === "one" ? "本当に消す（戻せません）" : "この話の控えを消す"}
        </button>
        <button type="button" onClick={() => void run("all")}>
          {asking === "all" ? "本当に全部消す（戻せません）" : "すべての控えを消す"}
        </button>
        {asking ? <button type="button" onClick={() => setAsking(null)}>やめる</button> : null}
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
      setDoc({ file, text: "読み込めませんでした。" });
    }
  };
  return (
    <fieldset>
      <legend>このアプリについて</legend>
      <p style={{ margin: 0 }}>執筆エディタ　版 {__APP_VERSION__}{isTauri() ? "" : "（ブラウザ版・お試し）"}</p>
      <p className="hint">
        原稿の本文は、このパソコンの外へ送りません。通信するのは二つだけです：
        プレビューで「小説家になろう」の挿絵タグを表示するとき（画像を取りに行きます）と、
        {isTauri() ? "起動したときの新しい版の確認です。" : "このページそのものの読み込みです。"}
        使い方の記録は集めていません。
      </p>
      <p style={{ margin: 0 }}>
        不具合の連絡：
        {isTauri() ? (
          // デスクトップ版の窓は外のページを開かない。写してブラウザに貼ってもらう
          <>
            <span style={{ userSelect: "all", overflowWrap: "anywhere" }}>{ISSUES_URL}</span>{" "}
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(ISSUES_URL).then(() => setCopied(true), () => {})}
            >
              {copied ? "写しました" : "アドレスを写す"}
            </button>
          </>
        ) : (
          <a href={ISSUES_URL} target="_blank" rel="noreferrer">{ISSUES_URL}</a>
        )}
      </p>
      <p className="hint">連絡には、原稿の本文を貼らないでください（誰でも読める場所です）。</p>
      <p className="hint">無料・無保証です。大切な原稿は、ご自身でも別の場所に写しを取ってください。</p>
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
