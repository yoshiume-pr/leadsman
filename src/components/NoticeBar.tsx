import { L } from "../lib/i18n";

/** 状態欄の上に出す知らせ。**保存の状態とは別の話**（開けなかった・落とされた）をここで言う。 */
export interface Notice {
  text: string;
  action?: { label: string; run: () => void };
}

export default function NoticeBar({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  if (!notice) return null;
  return (
    <div className="notice-bar" role="alert">
      <span>{notice.text}</span>
      {notice.action ? <button onClick={notice.action.run}>{notice.action.label}</button> : null}
      <button onClick={onClose}>{L("閉じる", "Close")}</button>
    </div>
  );
}
