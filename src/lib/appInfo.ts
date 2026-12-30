import { L } from "./i18n";

/** 配布元と窓口。設定の「このアプリについて」と、更新の確認（src-tauri/tauri.conf.json の endpoints）が同じ場所を指す。 */
export const REPO_URL = "https://github.com/yoshiume-pr/leadsman";
export const ISSUES_URL = `${REPO_URL}/issues`;

/** アプリに同梱した文書（public/licenses/）。ネットが無くても読める。 */
export const LICENSE_DOCS = [
  { file: "LICENSE.txt", get label() { return L("このアプリの利用条件（MIT License）", "Terms of use for this app (MIT License)"); } },
  { file: "THIRD-PARTY-NOTICES.txt", get label() { return L("含まれている部品とそのライセンス", "Included components and their licenses"); } },
  { file: "ShipporiMincho-OFL.txt", get label() { return L("しっぽり明朝（SIL Open Font License）", "Shippori Mincho (SIL Open Font License)"); } },
  { file: "BIZUDMincho-OFL.txt", get label() { return L("BIZ UD明朝（SIL Open Font License）", "BIZ UDMincho (SIL Open Font License)"); } },
] as const;
