import { useEffect, useState, type RefObject } from "react";
import { countSelection } from "./charCount";

/**
 * 編集面（textarea）で選んでいる範囲の字数。選んでいなければ null。
 *
 * 選択は textarea が持つ（React の state ではない）ので、イベントで読みに行く。
 * select / keyup / mouseup は選び終わりの合図。ドラッグの途中や Shift+矢印でも数が追うよう
 * selectionchange も聞く（編集面にフォーカスがあるときだけ見る）。打鍵で選択が消える・
 * 本文が差し替わるのは text の変化で拾う。
 *
 * **input は聞かない。** textarea に直に付けた input の受け口は、React が onChange を受けるより
 * 先に動く。そこで数が変わると（選んでいた 10 字が消えて null に）、その場で描き直しが走り、
 * まだ古い本文のまま value を書き戻す——消したはずの字が戻り、キャレットが末尾へ飛んだ
 * （2026-12-28 作者の報告「バックスペースで選択が最下部に移る」。範囲を選んで打ったときも同じ）。
 *
 * active は編集面が出ているか。出ていない間（読み込み中・プレビュー）は null で、
 * 編集面が作り直されるたびにリスナーも付け直す。
 */
export function useSelectionCount(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  text: string,
  active: boolean
): number | null {
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!active || !el) {
      setSelected(null);
      return;
    }
    const update = () => setSelected(countSelection(el.value, el.selectionStart, el.selectionEnd));
    const onDocSelection = () => {
      if (document.activeElement === el) update();
    };
    for (const type of ["select", "keyup", "mouseup"]) el.addEventListener(type, update);
    document.addEventListener("selectionchange", onDocSelection);
    update();
    return () => {
      for (const type of ["select", "keyup", "mouseup"]) el.removeEventListener(type, update);
      document.removeEventListener("selectionchange", onDocSelection);
    };
  }, [textareaRef, active]);

  // 話を替えた・外の版に差し替えた直後は、イベントが来ないまま選択が変わる
  useEffect(() => {
    const el = textareaRef.current;
    if (active && el) setSelected(countSelection(el.value, el.selectionStart, el.selectionEnd));
  }, [textareaRef, text, active]);

  return active ? selected : null;
}
