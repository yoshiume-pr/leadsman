// release ビルドでは、起動時に黒いコンソール窓を出さない（消さないと Windows で一緒に開く）。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    leadsman_editor_lib::run()
}
