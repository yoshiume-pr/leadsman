import { useEffect, useId, useRef, useState } from "react";
import { canListFonts, listFonts, type LocalFont } from "../lib/localFonts";
import { AboutSection, BackupSection, type BackupTarget } from "./AboutSection";
import type { Backups } from "../lib/backup";
import { isTauri } from "../lib/tauriVault";
import {
  BODY_PX_MAX,
  BODY_PX_MIN,
  DEFAULT_DISPLAY_PREFS,
  LINE_HEIGHT_MAX,
  LINE_HEIGHT_MIN,
  LINE_HEIGHT_STEP,
  TEXT_SIZE_PRESETS,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_STEP,
  bodyPxOf,
  clampBodyPx,
  clampLineHeight,
  clampUiScale,
  presetOf,
  withPreset,
  type DisplayPrefs,
} from "../lib/displayPrefs";
import { FONT_OPTIONS, WEIGHT_OPTIONS, localFamilyOf, localFontId, type FontId, type FontWeightId } from "../lib/manuscriptStyle";

/**
 * 設定画面。上の帯の「文字 小・中・大・特大」より細かく決める（2026-11-03 作者）。
 *
 * **変えたらすぐ効く。** 「適用」を押させない——押し忘れて効かない、が一番分かりにくい。
 * 戻したければ「既定に戻す」。
 *
 * **本物の `<dialog>` を showModal で開く。** 開いている間は後ろを触れず、Tab は画面の中を
 * 回り、Esc で閉じ、閉じたら開いたボタンへ焦点が戻る——どれもブラウザが面倒を見る。
 */
export default function SettingsDialog({
  open,
  prefs,
  onChange,
  onClose,
  font,
  fontWeight,
  onFont,
  onFontWeight,
  backups,
  backupTarget,
}: {
  open: boolean;
  prefs: DisplayPrefs;
  onChange: (next: DisplayPrefs) => void;
  onClose: () => void;
  /** 本文の書体と太さ（lib/fontPref.ts に記憶。編集面にもプレビューにも効く）。 */
  font: FontId;
  fontWeight: FontWeightId;
  onFont: (id: FontId) => void;
  onFontWeight: (id: FontWeightId) => void;
  /** 控えの置き場と、いま開いている話（「この話の控えを消す」の相手）。 */
  backups: Backups;
  backupTarget: BackupTarget | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const sizeName = useId();
  const current = presetOf(prefs.uiScale);
  const followBody = prefs.bodyPx === null;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // パソコンのフォント。デスクトップ版は開いたときに読む。ブラウザ版は許可を訊かれるので、押してから
  const [fonts, setFonts] = useState<LocalFont[] | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const loadFonts = async () => {
    try {
      setFonts(await listFonts());
      setFontError(null);
    } catch (e) {
      setFontError(`フォントの一覧を出せませんでした: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const loadFontsRef = useRef(loadFonts);
  useEffect(() => {
    if (open && isTauri()) void loadFontsRef.current();
  }, [open]);
  // 選んである書体は、一覧を読む前や、この PC に無いときも選択肢に残す
  const chosen = localFamilyOf(font);
  const localFonts =
    chosen !== null && !fonts?.some((f) => f.family === chosen)
      ? [{ family: chosen, label: fonts ? `${chosen}（このパソコンにありません）` : chosen }, ...(fonts ?? [])]
      : (fonts ?? []);

  const set = (patch: Partial<DisplayPrefs>) => onChange({ ...prefs, ...patch });

  return (
    <dialog ref={ref} className="settings" aria-labelledby={titleId} onClose={onClose}>
      <div className="settings-head">
        <h2 id={titleId}>設定</h2>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
      </div>

      <div className="settings-body">
        <fieldset>
          <legend>画面の文字の大きさ</legend>
          <div className="row" role="radiogroup" aria-label="決まった大きさ">
            {TEXT_SIZE_PRESETS.map((p) => (
              <label key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: "0.3em" }}>
                <input
                  type="radio"
                  name={sizeName}
                  checked={current?.id === p.id}
                  onChange={() => onChange(withPreset(prefs, p))}
                />
                {p.label}（{Math.round(p.scale * 100)}%）
              </label>
            ))}
          </div>
          <div className="row">
            <input
              type="range"
              aria-label="画面の文字の倍率"
              min={UI_SCALE_MIN}
              max={UI_SCALE_MAX}
              step={UI_SCALE_STEP}
              value={prefs.uiScale}
              aria-valuetext={`${Math.round(prefs.uiScale * 100)}%`}
              onChange={(e) => set({ uiScale: clampUiScale(Number(e.target.value)) })}
            />
            <output>{Math.round(prefs.uiScale * 100)}%</output>
          </div>
          <p className="hint">Ctrl＋＋ / Ctrl＋－ で一段ずつ、Ctrl＋0 で「中」に戻ります。</p>
        </fieldset>

        <fieldset>
          <legend>本文の文字の大きさ</legend>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="checkbox"
              checked={followBody}
              onChange={(e) => set({ bodyPx: e.target.checked ? null : bodyPxOf(prefs) })}
            />
            画面の文字の大きさに合わせる
          </label>
          <div className="row">
            <input
              type="range"
              aria-label="本文の文字の大きさ"
              min={BODY_PX_MIN}
              max={BODY_PX_MAX}
              step={1}
              disabled={followBody}
              value={bodyPxOf(prefs)}
              aria-valuetext={`${bodyPxOf(prefs)}ピクセル`}
              onChange={(e) => set({ bodyPx: clampBodyPx(Number(e.target.value)) })}
            />
            <output>{bodyPxOf(prefs)}px</output>
          </div>
        </fieldset>

        <fieldset>
          <legend>本文の書体</legend>
          <div className="row">
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4em" }}>
              書体
              <select value={font} onChange={(e) => onFont(e.target.value as FontId)}>
                <optgroup label="付属">
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </optgroup>
                {localFonts.length > 0 ? (
                  <optgroup label="このパソコンのフォント">
                    {localFonts.map((f) => (
                      <option key={f.family} value={localFontId(f.family)}>{f.label}</option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4em" }}>
              太さ
              <select value={fontWeight} onChange={(e) => onFontWeight(e.target.value as FontWeightId)}>
                {WEIGHT_OPTIONS.map((w) => (
                  <option key={w.id} value={w.id}>{w.label}</option>
                ))}
              </select>
            </label>
          </div>
          {!isTauri() && fonts === null && canListFonts() ? (
            <button type="button" onClick={() => void loadFonts()}>このパソコンのフォントも選ぶ</button>
          ) : null}
          {fontError ? <p role="alert" style={{ margin: 0, color: "#a32d2d" }}>{fontError}</p> : null}
          <p className="hint">
            編集面とプレビューの両方に効きます。Windows に入れたフォントも選べます。
            フォントによっては、縦書きで句読点や記号の位置がずれます。
          </p>
        </fieldset>

        <fieldset>
          <legend>本文の行間</legend>
          <div className="row">
            <input
              type="range"
              aria-label="本文の行間"
              min={LINE_HEIGHT_MIN}
              max={LINE_HEIGHT_MAX}
              step={LINE_HEIGHT_STEP}
              value={prefs.lineHeight}
              aria-valuetext={`文字の${prefs.lineHeight.toFixed(1)}倍`}
              onChange={(e) => set({ lineHeight: clampLineHeight(Number(e.target.value)) })}
            />
            <output>{prefs.lineHeight.toFixed(1)}</output>
          </div>
          <p className="hint">編集面だけに効きます。プレビューは判型どおりの組みのままです。</p>
        </fieldset>

        <fieldset>
          <legend>見やすさ</legend>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="checkbox"
              checked={prefs.highContrast}
              onChange={(e) => set({ highContrast: e.target.checked })}
            />
            高コントラスト（灰色の字を黒にする）
          </label>
          <label className="row" style={{ gap: "0.4em" }}>
            <input
              type="checkbox"
              checked={prefs.reduceMotion}
              onChange={(e) => set({ reduceMotion: e.target.checked })}
            />
            動きを減らす（切り替えのアニメーションを止める）
          </label>
        </fieldset>

        <fieldset>
          <legend>キーボード</legend>
          <ul className="hint" style={{ margin: 0, paddingLeft: "1.2em", lineHeight: 1.7 }}>
            <li>Ctrl＋S：保存　／　Ctrl＋N：新規作成</li>
            <li>Ctrl＋Z：戻る　／　Ctrl＋Y：進む</li>
            <li>Ctrl＋F・Ctrl＋H：検索と置換　／　F3・Shift＋F3：次へ・前へ</li>
            <li>一覧の話の上で F2：名前を変える　／　Delete：削除</li>
            <li>Ctrl＋＋ / Ctrl＋－ / Ctrl＋0：文字の大きさ</li>
            <li>左の欄の幅・行の長さのつかみ：Tab で選んで矢印キー（Home で元に戻す）</li>
          </ul>
        </fieldset>

        <fieldset>
          <legend>書き方</legend>
          <p className="hint">本文に次のように書くと、プレビューと Word への書き出しに反映されます。</p>
          <dl className="notation">
            <dt><code>｜灯台《とうだい》</code></dt>
            <dd>ルビ。漢字だけなら ｜ を省いて <code>灯台《とうだい》</code> でもよい</dd>
            <dt><code>《《強く》》</code></dt>
            <dd>傍点（カクヨムの書き方）。プレビューと Word で字の横に点が付く</dd>
            <dt><code># 見出し</code></dt>
            <dd>見出し。<code>##</code> は小さい見出し（# のあとに半角の空白）</dd>
            <dt><code>---</code></dt>
            <dd>場面の切れ目。Word では空行一つになる</dd>
            <dt><code>［＃挿絵（海.jpg）入る］</code></dt>
            <dd>挿絵。画像は作品の <code>images</code> フォルダに置く。Word には入らない</dd>
          </dl>
        </fieldset>

        <BackupSection backups={backups} target={backupTarget} />

        <AboutSection />
      </div>

      <div className="settings-foot">
        <button type="button" onClick={() => onChange({ ...DEFAULT_DISPLAY_PREFS })}>
          既定に戻す
        </button>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
    </dialog>
  );
}
