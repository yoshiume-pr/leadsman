import { useRef, useState } from "react";
import { manuscriptStyle } from "../lib/manuscriptStyle";

/**
 * 縦書きのまま日本語入力ができるかを実測する（設計書 7.1・10節）。
 *
 * **消さない。** 将来 Tauri や Mac で同じことを確かめ直すときに要る。
 * `?probe=1` で出る。
 */
export default function Probe() {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [log, setLog] = useState<string[]>(["準備できました。ここに日本語を打ってください。"]);
  const add = (line: string) =>
    setLog((prev) => [...prev.slice(-80), `${new Date().toLocaleTimeString("ja-JP")}  ${line}`]);

  return (
    <div style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 18, fontWeight: 500 }}>縦書き入力の実測</h1>
      <p style={{ fontSize: 13, color: "#666" }}>
        変換を伴う日本語を打ち、↑↓←→ を押してください。下に記録が出ます。
      </p>
      <textarea
        ref={ref}
        spellCheck={false}
        style={{ ...manuscriptStyle(true), height: 320, width: "100%", padding: 16, fontSize: 17 }}
        onCompositionStart={() => add("変換を開始")}
        onCompositionUpdate={(e) => add(`変換中: 「${e.data}」`)}
        onCompositionEnd={(e) => add(`確定: 「${e.data}」`)}
        onKeyDown={(e) => {
          if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
          const before = ref.current?.selectionStart ?? -1;
          // キー処理はブラウザが先。次のフレームで位置を読む。
          setTimeout(() => {
            const after = ref.current?.selectionStart ?? -1;
            const d = after - before;
            add(`${e.key}: カーソル ${before} → ${after}（${d === 0 ? "動かない" : d > 0 ? `+${d}` : d}）`);
          }, 0);
        }}
      />
      <pre
        style={{
          background: "#f4f3ef", padding: 12, height: 200, overflowY: "auto",
          fontSize: 12, lineHeight: 1.7, whiteSpace: "pre-wrap",
        }}
      >
        {log.join("\n")}
      </pre>
    </div>
  );
}
