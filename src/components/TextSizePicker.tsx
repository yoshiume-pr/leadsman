import { useId } from "react";
import { TEXT_SIZE_PRESETS, presetOf, type TextSizePreset } from "../lib/displayPrefs";
import { L } from "../lib/i18n";

/**
 * 上の帯の「文字 小・中・大・特大」。画面と本文の文字をまとめて大きくする（lib/displayPrefs.ts）。
 *
 * 見た目は二択のスイッチ（ToggleSwitch）と同じ札＋溝だが、**中身は本物のラジオボタン**。
 * Tab で入って矢印キーで選べ、読み上げは「文字の大きさ、中、4 個中 2 個目」と言う。
 *
 * 設定画面で 5% 刻みの間の値（110% など）にしていると、四つのどれも選ばれていない。
 * そのときは札に「110%」と添えて、いまの大きさを嘘なく出す。
 */
export default function TextSizePicker({
  uiScale,
  onChoose,
}: {
  uiScale: number;
  onChoose: (preset: TextSizePreset) => void;
}) {
  const name = useId();
  const labelId = useId();
  const current = presetOf(uiScale);
  return (
    <div
      className="tgl seg"
      role="radiogroup"
      aria-labelledby={labelId}
      title={L("文字の大きさ（Ctrl＋＋ / Ctrl＋－ / Ctrl＋0 でも変えられる）", "Text size (also Ctrl + plus / Ctrl + minus / Ctrl+0)")}
    >
      <span className="tgl-label" id={labelId}>
        {L("文字", "Text")}<span className="vh">{L("の大きさ", " size")}</span>
        {current ? null : <span style={{ marginLeft: "0.4em", fontWeight: 400 }}>{Math.round(uiScale * 100)}%</span>}
      </span>
      <span className="tgl-track">
        {TEXT_SIZE_PRESETS.map((p) => {
          const on = current?.id === p.id;
          return (
            <label key={p.id} className={on ? "tgl-opt on" : "tgl-opt"}>
              <input
                type="radio"
                className="vh"
                name={name}
                value={p.id}
                checked={on}
                onChange={() => onChoose(p)}
              />
              {p.label}
            </label>
          );
        })}
      </span>
    </div>
  );
}
