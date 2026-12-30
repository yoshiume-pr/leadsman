import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { L } from "../lib/i18n";

/**
 * 上の帯の「その他」。たまにしか使わない操作をここへ畳み、帯を本文の邪魔にしない
 * （2026-12-29。帯にいつも 16 個以上の操作が並んでいた）。
 *
 * 中身はふつうのボタンやスイッチなので、menu の役割は付けない（↑↓ ではなく Tab で回る）。
 * Escape と外のクリックで閉じ、Escape のときは開いたボタンへ焦点を戻す。
 */
export default function MoreMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // 箱はボタンの左端にそろえて出す。窓の右へはみ出すぶんだけ左へ寄せる（帯のどこにボタンが来ても読める）
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    el.style.left = "0px";
    const over = el.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
    if (over > 0) el.style.left = `${-over}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <span
      ref={root}
      className="more-menu"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        {L("その他", "More")} <span aria-hidden>▾</span>
      </button>
      {open ? (
        <div
          ref={panel}
          id={panelId}
          className="more-panel"
          role="group"
          aria-label={L("その他の操作", "More actions")}
          // 窓（dialog）を開く操作を押したら箱は閉じる。開いたままだと、窓の後ろに箱が残って見える
          onClick={(e) => {
            if ((e.target as Element).closest('[aria-haspopup="dialog"]')) setOpen(false);
          }}
        >
          {children}
        </div>
      ) : null}
    </span>
  );
}
