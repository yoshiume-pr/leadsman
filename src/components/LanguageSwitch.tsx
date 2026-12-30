import { LANGS, setLang, useLang } from "../lib/i18n";
import ToggleSwitch from "./ToggleSwitch";

/** 画面の言葉の切り替え。どちらの言葉の人にも見つかるよう、名前はいつも両方の言葉で出す。 */
export default function LanguageSwitch() {
  const lang = useLang();
  return (
    <ToggleSwitch
      label="言語 / Language"
      options={[LANGS[0].label, LANGS[1].label]}
      first={lang === "ja"}
      onToggle={() => setLang(lang === "ja" ? "en" : "ja")}
    />
  );
}
