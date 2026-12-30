import { isTauri } from "./tauriVault";

/**
 * 新しい版。download で取り込み、install で入れ替える（Windows ではアプリがいったん閉じる）。
 * 二つに分けてあるのは、取り込みを待つ間に書かれた本文を、入れ替えの直前にもう一度保存するため
 * ——install は窓を閉じる番人を通らずにアプリを落とす。
 */
export interface AppUpdate {
  version: string;
  download(): Promise<void>;
  install(): Promise<void>;
}

/**
 * 新しい版があるかを配布元に訊く（デスクトップ版だけ。src-tauri/tauri.conf.json の plugins.updater）。
 * 送るのは「いまの版」だけで、原稿にも使い方にも触れない。
 *
 * **確かめられなければ null。** ネットが無い・配布元が落ちている、は書く邪魔をする理由にならない。
 * 入れ替える中身は、配布のときの鍵で署名されたものだけ（鍵の合わないものはプラグインが断る）。
 */
export async function checkForUpdate(): Promise<AppUpdate | null> {
  if (!isTauri()) return null;
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const found = await check();
    if (!found) return null;
    return { version: found.version, download: () => found.download(), install: () => found.install() };
  } catch {
    return null;
  }
}
