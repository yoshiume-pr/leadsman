import type { ReactNode } from "react";
import { isTauri } from "../lib/tauriVault";
import { L } from "../lib/i18n";

/**
 * 開始画面の「フォルダの選び方」。三枚の模擬画面で、押す所と、そのあと何が起きるかを見せる。
 *
 * - 写真（スクリーンショット）ではなく図で描く。文字を大きくしてもぼけず、画面を直したときに
 *   撮り直さなくて済む。作品名は架空のもの
 * - 図は飾りとして読み上げから外し、同じことを下の文で言う（図が見えなくても分かるように）
 * - 二枚目の「中の .txt は出ません」が要点。Windows のフォルダを選ぶ窓はファイルを出さないので、
 *   空だと思って引き返してしまう
 */

const INK = "#2c2b28";
const LINE = "#8a867d";
const BLUE = "#1f5fa8";
const MARK = "#c2410c";

function Shot({ title, children }: { title: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 300 190" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="298" height="188" rx="6" fill="#fff" stroke={LINE} />
      <path d="M1 26V7a6 6 0 0 1 6-6h286a6 6 0 0 1 6 6v19z" fill="#e9edf3" />
      <text x="10" y="18" fontSize="11" fill={INK}>{title}</text>
      <path d="M278 9l8 8m0-8l-8 8" stroke={INK} fill="none" />
      {children}
    </svg>
  );
}

/** 押す所の目印。色だけに頼らず、太い枠と矢印で示す */
function Here({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <>
      <rect x={x - 5} y={y - 5} width={w + 10} height={h + 10} rx="7" fill="none" stroke={MARK} strokeWidth="3" />
      <path
        transform={`translate(${x + w - 12} ${y + h - 14})`}
        d="M0 0v20l5-4.5 3.5 8 4-1.7-3.5-7.8h7z"
        fill="#fff"
        stroke={INK}
        strokeWidth="1.5"
      />
    </>
  );
}

function Folder({ x, y, name, on = false }: { x: number; y: number; name: string; on?: boolean }) {
  return (
    <>
      {on ? <rect x={x - 6} y={y - 5} width="180" height="24" rx="3" fill="#d6e8fa" stroke={BLUE} /> : null}
      <path d={`M${x} ${y}h7l2 3h10v11h-19z`} fill="#f3c44f" stroke="#a67c12" />
      <text x={x + 26} y={y + 11} fontSize="11" fill={INK}>{name}</text>
    </>
  );
}

export function StartGuide() {
  return (
    <section className="start-guide" aria-labelledby="start-guide-title">
      <h2 id="start-guide-title">{L("すでに原稿があるとき：フォルダの選び方", "Already have a manuscript? How to choose its folder")}</h2>
      <ol>
        <li>
          <Shot title="Leadsman">
            <text x="20" y="58" fontSize="14" fill={INK}>Leadsman</text>
            <rect x="20" y="78" width="124" height="34" rx="4" fill="#fff" stroke={LINE} />
            <text x="82" y="99" fontSize="11" textAnchor="middle" fill={INK}>{L("新しい作品を始める", "Start a new work")}</text>
            <rect x="160" y="78" width="112" height="34" rx="4" fill="#fff" stroke={LINE} />
            <text x="216" y="99" fontSize="11" textAnchor="middle" fill={INK}>{L("フォルダを選ぶ", "Choose a folder")}</text>
            <Here x={160} y={78} w={112} h={34} />
          </Shot>
          <p><b>{L("「フォルダを選ぶ」を押す", "Press “Choose a folder”")}</b></p>
        </li>
        <li>
          <Shot title={L("フォルダーの選択", "Select Folder")}>
            <path d="M80 27v120M1 147h298" stroke="#d0cdc5" fill="none" />
            <text x="10" y="50" fontSize="10" fill={INK}>{L("デスクトップ", "Desktop")}</text>
            <text x="10" y="70" fontSize="10" fill={INK}>{L("ドキュメント", "Documents")}</text>
            <Folder x={98} y={42} name={L("写真", "Photos")} />
            <Folder x={98} y={72} name={L("灯台の町（原稿）", "Lighthouse Town")} on />
            <Folder x={98} y={102} name={L("メモ", "Notes")} />
            <rect x="118" y="156" width="104" height="24" rx="3" fill={BLUE} />
            <text x="170" y="172" fontSize="11" textAnchor="middle" fill="#fff">{L("フォルダーの選択", "Select Folder")}</text>
            <rect x="238" y="156" width="52" height="24" rx="3" fill="#fff" stroke={LINE} />
            <text x="264" y="172" fontSize="10" textAnchor="middle" fill={INK}>{L("取り消し", "Cancel")}</text>
            <Here x={118} y={156} w={104} h={24} />
          </Shot>
          <p>
            <b>{L("原稿の入ったフォルダを選ぶ", "Select the folder that holds your manuscript")}</b>
            {L("この窓には、中の .txt や .md は出ません。何も無いように見えても、そのまま選んで大丈夫です。", " This window does not show the .txt and .md files inside. It is fine to select the folder even if it looks empty.")}
            {isTauri() ? null : L(" このあとブラウザが編集の許可を尋ねたら、許可してください。", " If the browser then asks for permission to edit, please allow it.")}
          </p>
        </li>
        <li>
          <Shot title={L("第2話 嵐の夜 — Leadsman", "02 Storm — Leadsman")}>
            <path d="M96 27v162" stroke="#d0cdc5" />
            <rect x="8" y="62" width="82" height="22" rx="3" fill="#e6f1fb" stroke={BLUE} />
            <text x="14" y="52" fontSize="11" fill={INK}>{L("第1話 灯", "01 The Light")}</text>
            <text x="14" y="77" fontSize="11" fill={INK}>{L("第2話 嵐の夜", "02 Storm")}</text>
            <text x="14" y="102" fontSize="11" fill={INK}>{L("第3話 船出", "03 Setting Sail")}</text>
            {["　風が鳴った。", "灯台の明かりが", "海を照らす。", "　扉をたたく", "音がした。"].map((t, i) => (
              <text key={t} x={274 - i * 30} y="44" fontSize="14" fill={INK}>
                {[...t].map((c, j) => (
                  <tspan
                    key={j}
                    x={274 - i * 30 + (c === "。" ? 8 : 0)}
                    y={52 + j * 18 - (c === "。" ? 8 : 0)}
                  >
                    {c}
                  </tspan>
                ))}
              </text>
            ))}
          </Shot>
          <p>
            <b>{L("話が左に並ぶので、押して書き始める", "Your chapters appear on the left. Click one and start writing.")}</b>
            {L("書いたものは、選んだフォルダのファイルにそのまま保存されます。", " What you write is saved straight to the files in the folder you chose.")}
          </p>
        </li>
      </ol>
    </section>
  );
}
