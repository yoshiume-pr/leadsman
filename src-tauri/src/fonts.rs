//! このパソコンに入っている、日本語の書けるフォントの一覧。名前だけを返す。

#[derive(serde::Serialize)]
pub struct LocalFont {
    /// CSS の font-family に書く名前（英語名。無ければ最初の名前）
    family: String,
    /// 画面に出す名前（日本語名があれば日本語）
    label: String,
}

#[tauri::command]
pub async fn list_fonts() -> Result<Vec<LocalFont>, String> {
    tauri::async_runtime::spawn_blocking(list)
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn list() -> Result<Vec<LocalFont>, String> {
    use windows::Win32::Graphics::DirectWrite::*;

    let fail = |e: windows::core::Error| format!("フォントの一覧を読めませんでした（{e}）");
    let mut out = Vec::new();
    unsafe {
        let factory: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED).map_err(fail)?;
        let mut fonts = None;
        // true：アプリを開いたあとに入れたフォントも拾う
        factory.GetSystemFontCollection(&mut fonts, true).map_err(fail)?;
        let fonts = fonts.ok_or("フォントの一覧が空です")?;
        for i in 0..fonts.GetFontFamilyCount() {
            // 壊れたフォントが一つあっても、残りは出す
            if let Ok(Some(f)) = describe(&fonts, i) {
                out.push(f);
            }
        }
    }
    Ok(out)
}

/// ひらがなと漢字の両方を持つものだけ。
#[cfg(windows)]
unsafe fn describe(
    fonts: &windows::Win32::Graphics::DirectWrite::IDWriteFontCollection,
    index: u32,
) -> windows::core::Result<Option<LocalFont>> {
    use windows::Win32::Graphics::DirectWrite::*;

    let family = fonts.GetFontFamily(index)?;
    let font = family.GetFirstMatchingFont(
        DWRITE_FONT_WEIGHT_NORMAL,
        DWRITE_FONT_STRETCH_NORMAL,
        DWRITE_FONT_STYLE_NORMAL,
    )?;
    for c in ['あ', '霧'] {
        if !font.HasCharacter(c as u32)?.as_bool() {
            return Ok(None);
        }
    }
    let names = family.GetFamilyNames()?;
    let first = name_at(&names, 0)?;
    Ok(Some(LocalFont {
        family: localized(&names, windows::core::w!("en-us"))?.unwrap_or_else(|| first.clone()),
        label: localized(&names, windows::core::w!("ja-jp"))?.unwrap_or(first),
    }))
}

#[cfg(windows)]
unsafe fn localized(
    names: &windows::Win32::Graphics::DirectWrite::IDWriteLocalizedStrings,
    locale: windows::core::PCWSTR,
) -> windows::core::Result<Option<String>> {
    let mut index = 0;
    let mut exists = windows::core::BOOL(0);
    names.FindLocaleName(locale, &mut index, &mut exists)?;
    if exists.as_bool() {
        name_at(names, index).map(Some)
    } else {
        Ok(None)
    }
}

#[cfg(windows)]
unsafe fn name_at(
    names: &windows::Win32::Graphics::DirectWrite::IDWriteLocalizedStrings,
    index: u32,
) -> windows::core::Result<String> {
    // 終わりの 0 のぶんを足す
    let mut buf = vec![0u16; names.GetStringLength(index)? as usize + 1];
    names.GetString(index, &mut buf)?;
    Ok(String::from_utf16_lossy(&buf[..buf.len() - 1]))
}

#[cfg(not(windows))]
fn list() -> Result<Vec<LocalFont>, String> {
    Err("この環境ではまだ一覧を出せません".into())
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn 日本語のフォントが名前つきで返る() {
        let fonts = super::list().unwrap();
        for f in fonts.iter().take(40) {
            println!("{} / {}", f.family, f.label);
        }
        assert!(!fonts.is_empty());
        assert!(fonts.iter().all(|f| !f.family.is_empty() && !f.label.is_empty()));
        // 日本語の字を持たない欧文フォントは出さない
        assert!(fonts.iter().all(|f| f.family != "Arial"));
    }
}
