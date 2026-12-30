import { episodeLabel, parseEpisodeFileName } from "./episodeNo";
import { isTauri } from "./tauriVault";

export const APP_NAME = "Leadsman";

/**
 * 窓の題。開いている話があれば「第N話 タイトル — Leadsman」、未保存なら先頭に ●。
 * 話を開いていなければアプリ名だけ。
 */
export function windowTitle(fileName: string | null, unsaved: boolean): string {
  if (fileName === null) return APP_NAME;
  const label = episodeLabel(parseEpisodeFileName(fileName));
  return `${unsaved ? "● " : ""}${label} — ${APP_NAME}`;
}

/**
 * 題を窓に反映する。document.title は常に（ブラウザ版のタブの題）、
 * Tauri の窓では OS の窓の題も替える（document.title だけでは OS の窓は変わらない）。
 * 題が替わらなくても作業は続けられるので、失敗は飲み込む。
 */
export async function applyWindowTitle(title: string): Promise<void> {
  document.title = title;
  if (!isTauri()) return;
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setTitle(title);
  } catch {
    // 権限（core:window:allow-set-title）が無い等。題が古いだけで、原稿には関係しない
  }
}
