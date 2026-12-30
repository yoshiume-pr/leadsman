# wry 0.57.4 の写し（修正 1 つ入り）

crates.io の wry 0.57.4 から `src/`・`build.rs`・`Cargo.toml`・ライセンス文だけを写し、
[tauri-apps/wry#1924](https://github.com/tauri-apps/wry/pull/1924)（2026-12-29 時点で未マージ、
5390c483）の `src/webview2/mod.rs` の差分を当てたもの。`Cargo.toml` からは examples の項目だけ外した。

## 直すもの

Leadsman の窓を二つ以上開いて行き来すると、変換中の字と候補の窓が、カーソルのそばではなく
画面の左上に出る（[wry#1908](https://github.com/tauri-apps/wry/issues/1908)）。窓が前に来る処理の
途中で WebView2 に焦点を移すのが引き金なので、処理が終わってから移すようにする。

## やめるとき

wry の版にこの修正が入ったら、このフォルダと `src-tauri/Cargo.toml` の `[patch.crates-io]` を消し、
`cargo update -p wry` で上げる。
