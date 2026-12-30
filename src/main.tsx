import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { applyDisplayPrefs, loadDisplayPrefs } from "./lib/displayPrefs";
// 同梱の書体（SIL Open Font License 1.1。lib/manuscriptStyle.ts の FONT_OPTIONS の注記）。
// 太さは標準と太めの 2 つだけ入れる。woff2 は字の範囲ごとに切れていて、使う字の分しか読まない
import "@fontsource/shippori-mincho/400.css";
import "@fontsource/shippori-mincho/600.css";
import "@fontsource/biz-udmincho/400.css";
import "@fontsource/biz-udmincho/700.css";
import { applyLang } from "./lib/i18n";
import App from "./App.tsx";
import Probe from "./dev/Probe.tsx";

// 文字の大きさと見やすさを、描く前に根へ効かせる（開いた瞬間に小さく出てから大きくならないように）
applyDisplayPrefs(loadDisplayPrefs());
applyLang();

const probe = new URLSearchParams(location.search).has("probe");

createRoot(document.getElementById("root")!).render(
  <StrictMode>{probe ? <Probe /> : <App />}</StrictMode>
);
