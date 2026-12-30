//! 話の削除。プラグイン fs の remove は完全に消してしまうので、Windows のごみ箱へ移す。

use std::path::PathBuf;
use tauri_plugin_fs::FsExt;

/// ファイルを一つごみ箱へ移す。画面から呼べるのは、ダイアログで選んだフォルダ
/// （fs のスコープ）の中のファイルだけ。フォルダは断る。
#[tauri::command]
pub async fn move_to_trash(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    if !path.is_absolute() || !app.fs_scope().is_allowed(&path) {
        return Err("このファイルを消す許可がありません".into());
    }
    if !path.is_file() {
        return Err("ファイルがありません".into());
    }
    tauri::async_runtime::spawn_blocking(move || recycle(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn recycle(path: &std::path::Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT,
        FOF_WANTNUKEWARNING, FO_DELETE, SHFILEOPSTRUCTW,
    };

    // 名前の一覧は、一件ごとの 0 と、終わりの 0 の二つで閉じる
    let from: Vec<u16> = path.as_os_str().encode_wide().chain([0, 0]).collect();
    // ごみ箱に入らない（大きすぎる・ごみ箱の無いドライブ）ときは、完全に消す前に Windows が訊く
    let flags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI | FOF_WANTNUKEWARNING;
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: PCWSTR(from.as_ptr()),
        fFlags: flags.0 as u16,
        ..Default::default()
    };
    let code = unsafe { SHFileOperationW(&mut op) };
    if code != 0 {
        return Err(format!("ごみ箱に移せませんでした（{code:#x}）"));
    }
    if op.fAnyOperationsAborted.as_bool() || path.exists() {
        return Err("取り消されました".into());
    }
    Ok(())
}

#[cfg(not(windows))]
fn recycle(_path: &std::path::Path) -> Result<(), String> {
    Err("この環境ではまだ消せません".into())
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn 日本語の名前のファイルをごみ箱へ移す() {
        let p = std::env::temp_dir().join(format!("Leadsman_試験_{}.txt", std::process::id()));
        std::fs::write(&p, "試験").unwrap();
        super::recycle(&p).unwrap();
        assert!(!p.exists());
        assert!(super::recycle(&p).is_err());
    }
}
