import { L } from "../lib/i18n";

/**
 * 二択の切り替えスイッチ（向き 縦書き／横書き、行幅 固定／可変、ページ 区切る／つなげる、
 * 保存 自動／手動）。**押すたびに反対側へ切り替わる。**
 *
 * **両側の名前をいつも出し、いまの側につまみを載せる。** 一つのボタンが「押したら
 * 変わる方」の名前だけを出していたころ、縦書きで書いている作者が自分を横書きだと
 * 思い込み、不具合の報告先を取り違えた（2026-09-20）。その後ボタンを二つ並べて
 * 「いまどちらか」を出したが、並ぶボタンが八つになって上の帯が窮屈になり、どれと
 * どれが組なのかも見分けにくかった（2026-11-03 作者の指摘でスイッチに）。
 *
 * **名前の札は暗い地に白い字**（2026-11-03 作者：どこがスイッチか分かりやすく）。札と溝が
 * 一つの枠に入っていて、帯の中でスイッチだけが同じ形をしている。
 *
 * 見た目は index.css の .tgl。読み上げには role="switch" と「いまは〜。押すと〜」を渡す。
 */
export default function ToggleSwitch({
  label,
  options,
  first,
  onToggle,
  title,
}: {
  /** スイッチの名前（「行幅」など）。暗い札に出す。 */
  label: string;
  /** 左と右の名前。 */
  options: [string, string];
  /** true でいまが左（options[0]）。 */
  first: boolean;
  onToggle: () => void;
  title?: string;
}) {
  const current = first ? options[0] : options[1];
  const other = first ? options[1] : options[0];
  return (
    <button
      type="button"
      className="tgl"
      role="switch"
      aria-checked={first}
      aria-label={L(`${label}：いまは${current}。押すと${other}`, `${label}: now ${current}. Press for ${other}`)}
      title={title ?? L(`いまは${current}。押すと${other}に切り替える`, `Now ${current}. Press to switch to ${other}`)}
      onClick={onToggle}
    >
      <span className="tgl-label" aria-hidden>
        {label}
      </span>
      <span className="tgl-track" aria-hidden>
        {/* つまみ。選択肢の幅はそろえてあるので、一つぶんずらすだけで反対側に載る */}
        <span className="tgl-knob" style={{ width: "50%", transform: first ? "none" : "translateX(100%)" }} />
        <span className={first ? "tgl-opt on" : "tgl-opt"}>{options[0]}</span>
        <span className={first ? "tgl-opt" : "tgl-opt on"}>{options[1]}</span>
      </span>
    </button>
  );
}
