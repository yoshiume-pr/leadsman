import { useEffect, useRef, type KeyboardEvent } from "react";
import { L } from "../lib/i18n";

/**
 * 検索と置換の帯（Ctrl+F / Ctrl+H）。いま開いている話の中だけを探す。
 * Enter で次、Shift+Enter で前、Esc で閉じる。F3 / Shift+F3 は本文からも効く（App が受ける）。
 */
export default function SearchBar({
  query,
  replacement,
  count,
  current,
  focusTick,
  onQuery,
  onReplacement,
  onStep,
  onReplace,
  onReplaceAll,
  onClose,
}: {
  query: string;
  replacement: string;
  count: number;
  /** いまの一致の番号（0 始まり）。無ければ -1 */
  current: number;
  /** 開くたび・開き直すたびに増える。検索の欄へ焦点を戻す合図 */
  focusTick: number;
  onQuery: (q: string) => void;
  onReplacement: (r: string) => void;
  onStep: (step: 1 | -1) => void;
  onReplace: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusTick]);

  const onKeyDown = (e: KeyboardEvent, enter: (back: boolean) => void) => {
    // 変換中の Enter と Esc は日本語入力のもの
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter") {
      e.preventDefault();
      enter(e.shiftKey);
    }
  };
  const none = count === 0;

  return (
    <div
      role="search"
      aria-label={L("この話の中を検索", "Find in this chapter")}
      className="search-bar"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        onClose();
      }}
    >
      <label>
        {L("検索", "Find")}
        <input
          ref={input}
          type="text"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => onKeyDown(e, (back) => onStep(back ? -1 : 1))}
        />
      </label>
      <output aria-live="polite">{query === "" ? "" : none ? L("見つかりません", "Not found") : L(`${current + 1}／${count}`, `${current + 1} / ${count}`)}</output>
      <button type="button" disabled={none} onClick={() => onStep(-1)} title={L("前へ（Shift+F3）", "Previous (Shift+F3)")}>{L("前へ", "Previous")}</button>
      <button type="button" disabled={none} onClick={() => onStep(1)} title={L("次へ（F3）", "Next (F3)")}>{L("次へ", "Next")}</button>
      <label>
        {L("置換", "Replace")}
        <input
          type="text"
          value={replacement}
          onChange={(e) => onReplacement(e.target.value)}
          onKeyDown={(e) => onKeyDown(e, () => { if (!none) onReplace(); })}
        />
      </label>
      <button type="button" disabled={none} onClick={onReplace} title={L("いまの一つを置き換えて次へ", "Replace this one and go to the next")}>{L("置換", "Replace")}</button>
      <button type="button" disabled={none} onClick={onReplaceAll} title={L("この話の一致をすべて置き換える", "Replace every match in this chapter")}>{L("すべて置換", "Replace all")}</button>
      <button type="button" onClick={onClose} title={L("閉じる（Esc）", "Close (Esc)")}>{L("閉じる", "Close")}</button>
    </div>
  );
}
