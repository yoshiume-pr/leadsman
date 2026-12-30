/** 配布元と窓口。設定の「このアプリについて」と、更新の確認（src-tauri/tauri.conf.json の endpoints）が同じ場所を指す。 */
export const REPO_URL = "https://github.com/yoshiume-pr/shippitsu-editor";
export const ISSUES_URL = `${REPO_URL}/issues`;

/** アプリに同梱した文書（public/licenses/）。ネットが無くても読める。 */
export const LICENSE_DOCS = [
  { file: "LICENSE.txt", label: "このアプリの利用条件（MIT License）" },
  { file: "THIRD-PARTY-NOTICES.txt", label: "含まれている部品とそのライセンス" },
  { file: "ShipporiMincho-OFL.txt", label: "しっぽり明朝（SIL Open Font License）" },
  { file: "BIZUDMincho-OFL.txt", label: "BIZ UD明朝（SIL Open Font License）" },
] as const;
