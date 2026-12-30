// Rust 側は殻だけ。原稿の読み書きは画面側（src/lib/tauriVault.ts）が
// プラグイン経由で行う。自前のコマンドは、プラグインに無いものだけ
// （ごみ箱へ移す：trash.rs、フォントの一覧：fonts.rs）。足すと権限の設計が増える。

mod fonts;
mod trash;

use tauri_plugin_window_state::StateFlags;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 順番に意味がある。persisted_scope は fs のスコープを復元するので、fs より後ろに置く
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // 閉じたときの大きさ・位置・最大化で開く。隠れた・全画面のまま開く道は作らない
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![trash::move_to_trash, fonts::list_fonts])
        .run(tauri::generate_context!())
        .expect("Leadsmanの起動に失敗しました");
}
