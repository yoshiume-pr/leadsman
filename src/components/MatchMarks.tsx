import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { rangeRects, type RangeRect } from "../lib/viewAnchor";

/** 一度に印を付ける数。一字の検索で何万も重ねて重くしない。 */
const MAX_MARKS = 1000;

/**
 * 検索で見つかった所の印。textarea は中の字に色を付けられず、焦点が検索の欄にある間は
 * 選択範囲も見えないので、上に重ねて描く。押す・選ぶ操作は下の textarea に通す。
 */
export default function MatchMarks({
  textareaRef,
  text,
  starts,
  length,
  current,
  vertical,
  layoutKey,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  starts: number[];
  length: number;
  current: number;
  vertical: boolean;
  /** 書体・字の大きさなど、折り返しの変わる設定。変わったら測り直す */
  layoutKey: string;
}) {
  const [marks, setMarks] = useState<{ index: number; rects: RangeRect[] }[]>([]);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState("");

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const measure = () => setSize(`${ta.clientWidth}x${ta.clientHeight}`);
    const ro = new ResizeObserver(measure);
    ro.observe(ta);
    // 書体は遅れて届く（lib/linePitch.ts）
    const fonts = () => setSize((s) => `${s} `);
    document.fonts?.addEventListener("loadingdone", fonts);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", fonts);
    };
  }, [textareaRef]);

  useLayoutEffect(() => {
    const ta = textareaRef.current;
    // 値がまだ描き変わっていなければ測らない
    if (!ta || ta.value !== text) return;
    // いまの一致が必ず入るように、その周りを取る
    const from = Math.max(0, Math.min(current - MAX_MARKS / 2, starts.length - MAX_MARKS));
    const part = starts.slice(from, from + MAX_MARKS);
    const rects = rangeRects(ta, part.map((s) => [s, s + length]));
    setMarks(rects.map((r, i) => ({ index: from + i, rects: r })));
  }, [textareaRef, text, starts, length, current, vertical, size, layoutKey]);

  // 本文と一緒に動かす
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    const follow = () => {
      if (inner.current) inner.current.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    };
    follow();
    ta.addEventListener("scroll", follow);
    return () => ta.removeEventListener("scroll", follow);
  }, [textareaRef, marks]);

  // いまの一致が見えていなければ、見える所まで動かす
  const target = marks.find((m) => m.index === current)?.rects[0];
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta || !target) return;
    if (vertical) {
      const left = target.x - ta.scrollLeft;
      if (left < 0 || left + target.w > ta.clientWidth) ta.scrollLeft = target.x - ta.clientWidth * 0.7;
    } else {
      const top = target.y - ta.scrollTop;
      if (top < 0 || top + target.h > ta.clientHeight) ta.scrollTop = target.y - ta.clientHeight * 0.3;
    }
  }, [textareaRef, target, vertical]);

  return (
    <div className="marks" aria-hidden>
      <div ref={inner}>
        {marks.flatMap((m) =>
          m.rects.map((r, i) => (
            <span
              key={`${m.index}-${i}`}
              className={m.index === current ? "on" : undefined}
              style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
            />
          ))
        )}
      </div>
    </div>
  );
}
