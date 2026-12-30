# Leadsman（Tauri 版の殻）

`editor/`（Vite + React の Web アプリ）を Windows のデスクトップアプリに包む層。
画面のコードは変えず、ファイル層（`src/lib/vault.ts` の `Vault`）だけを
`src/lib/tauriVault.ts` に差し替えている（設計書 8節・8.1節）。

**状態（2026-10-17）: Rust 側は一度もビルドしていない。** この殻を書いたとき、
作者の PC に Rust と MSVC が入っていなかった。下の「初回に確かめること」を上から順に確かめる。

## 必要なもの（Windows）

1. **Visual Studio Build Tools**（「C++ によるデスクトップ開発」ワークロード。Windows 11 SDK を含む）
2. **Rust**（rustup。`rustup default stable-msvc`）。**1.90 以上が要る**（dialog / fs プラグインの要件）。
   古ければ `rustup update`
3. **WebView2**（Windows 11 には入っている）
4. Node.js（`editor/` の `npm install` が済んでいること）

## 使い方（PowerShell で `editor/` の中から）

```powershell
npm install
npm run tauri dev      # 開発。Vite（http://localhost:5173）を起動して窓を開く
npm run tauri build    # 配布用のインストーラを作る
```

- 開発用の Vite は **5173 番の固定**（`vite.config.ts` の `strictPort`）。別のものが使っていると
  起動に失敗する（Tauri が 5173 番を見に行くため、黙って別の番号に逃げられると困る）。
- `npm run tauri build` は `beforeBuildCommand` で `npm run build`（`tsc -b && vite build`）を走らせ、
  **`editor/dist/` を作り直す**。ブラウザ版を `vite preview` で使っている最中に走らせると、
  その配信元の中身が入れ替わる。
- 初回のビルドは Rust の依存を全部取ってくるので数分〜十数分かかる。NSIS の道具も
  初回に GitHub から取りに行くのでネットが要る。
- 初回の `cargo` が `src-tauri/Cargo.lock` を作る。**アプリなのでコミットする**（版を固定するため）。

## インストーラの場所

`src-tauri/target/release/bundle/nsis/Leadsman_0.1.0_x64-setup.exe`
（ファイル名はビルドの出力で確かめる）。バイナリ単体は `src-tauri/target/release/`。

- 形式は NSIS のみ（日本語と英語。OS の言葉に合わせて出る。`installMode: currentUser` なので管理者権限は要らない）。
  MSI は WiX の取得と日本語の製品名の扱いで初回に引っかかる余地があるので外してある。
  要るなら `tauri.conf.json` の `bundle.targets` に `"msi"` を足す。
- アイコンは紺の地に、縦書きの鉤括弧と三本の行（自作。2026-12-29 に決めた）。元は `app-icon.svg`。直したら
  `npx tauri icon src-tauri/app-icon.svg` で `icons/` を作り直し、できた `icons/android/` と `icons/ios/` は消す。
  `public/favicon.svg`（ブラウザ版）は同じ絵を 16px の升目に合わせて半目ずらしたもので、`icon.ico` の 16px も
  こちらから作ったものに入れ替えてある（ずらさないと、小さいときに線がにじんで縦棒がくっつく）。

## fs のスコープ（どのフォルダを読み書きできるか）— 決めたこと

**ダイアログで選んだフォルダの中だけ。固定の許可（`$HOME/**` など）は置かない。**

- `lib/tauriVault.ts` の `openVaultTauri()` は `open({ directory: true, recursive: true })` で
  フォルダを選ばせる。dialog プラグインは、選ばれたパスを**実行時に** fs のスコープへ加える
  （`plugins/dialog/src/commands.rs` の `open`: `fs_scope.allow_directory(path, recursive)`。
  公式の解説ページには書かれておらず、ソースで確認した）。
- **`recursive: true` が要る。** 既定の `false` だと選んだフォルダの**直下だけ**が許可され、
  `episodes/` や `episodes/挿絵/` の中身は禁止のままになる。
- 「新しい作品を始める」（`createWorkTauri`）は、置き場所を同じ窓で選ばせ、その直下に作品のフォルダを作る。
  許可は作品のフォルダだけでなく**選んだ置き場所ごと**加わり、下の persisted-scope で残る。
- 実行時に加えた許可は**アプリを閉じると消える**。「前回のフォルダを起動時に自動で開く」には
  許可の記憶が要るので、`tauri-plugin-persisted-scope` を入れてある（`src/lib.rs`。
  fs の**後**に登録すること）。記憶は `%LOCALAPPDATA%\jp.leadsman.editor\.persisted-scope`。
- `capabilities/default.json` の `fs:allow-*` は「その**コマンドを呼んでよい**」という許可で、
  それ自体はどのパスも開かない。パスは上のスコープが決める。必要なものだけ並べてある:
  `exists`・`read-dir`・`read-file`・`read-text-file`・`write-file`・`write-text-file`、
  それと外での変更の検知に使う `stat`・`watch`・`unwatch`（下の「外での変更の検知」）。
  フォルダ作成（`mkdir`）と削除（`remove`）は、控え（`src/lib/backup.ts`）の出し入れに使う。
  改名（`rename`）は話の名前を変えるときに使う。話の削除は `remove` ではなく自前のコマンド
  `move_to_trash`（`src/trash.rs`）で Windows のごみ箱へ移す。呼べるのは同じスコープの中のファイルだけ。
  もう一つの自前のコマンド `list_fonts`（`src/fonts.rs`）は、日本語の字を持つフォントの名前を返すだけで、
  フォントのファイルは渡さない。
  控えの置き場は `%LOCALAPPDATA%\jp.leadsman.editor\控え` で、固定の許可はここだけ。
- **許可は複数のフォルダぶんまとめて覚える。** persisted-scope は、許可が加わるたびに fs のスコープ全体
  （許可したパスすべて）を `.persisted-scope` に書き直し、起動時に全部戻す（プラグインのソースで確認。
  最後の一つだけではない）。だから「最近開いたフォルダ」（`src/lib/recentFolders.ts`）は、前に選んだ別の作品の
  フォルダを、ダイアログなしで `openVaultTauriAt` から開き直せるはず——**実機では未確認**。
  開けなければ記憶から外し、「フォルダが見つかりません（または開く許可が切れました）」を出す。
- 窓の大きさ・位置・最大化は `tauri-plugin-window-state` が覚える（`src/lib.rs`）。初回に画面からはみ出さないよう
  `tauri.conf.json` に `preventOverflow` を置いてある。
- `dragDropEnabled` は `false`。Tauri の落とし受けを切ると、画面側の drop がブラウザ版と同じに届き、
  選んだ文章を本文の中でドラッグで動かせる。ファイルを落とされたら案内を出す（`src/lib/dropGuide.ts`）。
- **「別の名前で保存」「写しを保存」** は Word への書き出しと同じ道（`src/lib/saveFileAs.ts`）。
- **Word への書き出し（2026-12-20）** は `dialog:allow-save` で保存の窓を出し、選ばれたファイルに
  `fs:allow-write-file` で書く。保存の窓で選んだファイルは dialog プラグインが fs のスコープに加える
  （`plugins/dialog/src/commands.rs` の `save`: `allow_file(&path)`。2.8.3 のソースで確認）ので、
  原稿のフォルダの外にも書ける。固定の許可は増やしていない。`cargo check` は通る（許可名の検証込み）。
  書き出しの処理は `src/lib/docx/`
- 許可が足りないと、`Vault` は「許可が無い」旨のエラー文つきの `VaultError` を返す。
  前回のフォルダの自動オープンは、許可が切れていれば**黙って開始画面に戻る**。

## 外での変更の検知（2026-10-18）

Claude Code が書いた新しい話や、OneDrive が持ってきた別の PC の版を、一覧と開いている話に反映する。
**開いている話が外で書き換えられていたら、自動保存で上書きしない**（判断の表は `src/lib/externalChange.ts`）。

- 追加した許可: `fs:allow-stat`（更新時刻・大きさ）、`fs:allow-watch`・`fs:allow-unwatch`（フォルダの変化の通知）。
  どれも「そのコマンドを呼んでよい」だけで、どのパスかは上の fs のスコープが決める。
  ダイアログで選んだフォルダは `recursive: true` で許可済みなので、その中の `episodes/` を
  `watch`（直下のみ・`recursive: false`）してよいはず——**実機では未確認**。
- `watch` は Rust 側で `Cargo.toml` の `tauri-plugin-fs` に **`features = ["watch"]`** が要る
  （無いと JS 側から呼んでも「コマンドが無い」で落ちる）。`cargo check` は通り、
  `capabilities/default.json` の許可名も `tauri-build` の検証を通ることを確かめた。
  依存に `notify` 系が増えるので `Cargo.lock` も変わる（コミットする）。
- 見張りが付けられなくても（許可・スコープ・機能の不足）画面は黙って続ける。窓に戻ったとき（focus）と
  一覧の「更新」ボタンで追いつく。
- ブラウザ版（File System Access API）には変化の通知が無いので、窓に戻ったときにだけ見に行く（2 秒に一度まで）。

## 初回に確かめること（未確認の部分）

1. `npm run tauri dev` が通り、窓が開いて既存の画面が出る（Rust のビルド全体）
2. 「フォルダを選ぶ」でネイティブのフォルダ選択が出る（`dialog:allow-open`）
3. 選んだフォルダの**入れ子**（`episodes/`・`episodes/挿絵/`）が読める（`recursive` の効き）
4. 話を保存できる。無いファイルへの `write` が断られる。「＋ 新しい話」で作れ、同名は断られる
   （`createNew`）。OneDrive 配下の原稿フォルダで試す
5b. 「フォルダを変える」の ▾ から、前に開いた**別の作品のフォルダ**（アプリを閉じて開き直したあとも）がダイアログなしで開く（persisted-scope が複数ぶん効いているか）。フォルダを消してから選ぶと、赤い文言が出て一覧から外れる
5. 窓を閉じて開き直すと、前回のフォルダが開始画面を飛ばして開く（persisted-scope）。
   フォルダを消す・名前を変えてから起動すると、開始画面に戻り、赤い文言を出さない
6. 窓の題が「第N話 タイトル — Leadsman」になり、未保存の間は先頭に ● が付く
   （`core:window:allow-set-title`）
7. 縦書き・日本語入力（IME）・挿絵（`readBlob`）が WebView2 で、ブラウザ版と同じに動く
8. `npm run tauri build` が通り、インストーラが `bundle/nsis/` にできる。入れて起動できる
9. 外での変更: エディタで開いた話を別のアプリで書き換えると、手入れが無ければ読み直され、
   手入れがあれば「保存を止めています」の二択が出る。外で話を足すと、数秒で一覧に出る
   （`watch` の効き。出なければ DevTools の Console に権限のエラーが出ているはず）
10. 「Word に書き出す」→「書き出して保存…」で保存の窓が出て、選んだ場所に .docx ができる
   （`dialog:allow-save`）。Word で開いて 40 字×30 行・縦書き・ページ番号つきになっている

## 既知の違い・宿題

- **保存の方式**: ブラウザ版は `createWritable()` で一時ファイルに書いてから差し替える（途中で落ちても
  元のファイルは無傷）。Tauri 版は `writeTextFile` が**その場で書き換える**ので、途中で落ちると
  ファイルが欠けうる。書く前に、これから書く本文を控えの置き場の「書きかけ.txt」に置いてあり、
  次に開いたとき「前の版」から戻せる。書いたあとは読み戻して比べ、欠けていれば赤い帯で知らせる（`lib/safeSave.ts`）。原稿のフォルダで一時ファイルを改名する方式にしなかったのは、
  OneDrive が一時ファイルまで同期し、別の端末に見えるため。
- **窓を閉じるときの引き止め**: 画面は `beforeunload` で未保存を引き止めている。WebView2 の窓の
  × ボタンで同じに効くかは未確認。効かなければ `onCloseRequested` で保存してから閉じる処理が要る。
- **版を上げるとき**: `tauri.conf.json` の `version` と `Cargo.toml` の `version` を揃える。

## 画面の安全設定（CSP）と自動更新（2026-12-29）

- `tauri.conf.json` の `app.security.csp`：スクリプトは同梱のものだけ。画像は同梱・`blob:`（作品の `images/`）・
  `https://*.mitemin.net`（小説家になろうの挿絵）。通信は Tauri の内側（`ipc:`）だけ。
  React が要素に直接スタイルを書くので、`style-src` は `'unsafe-inline'` を許し、Tauri に書き換えさせない
  （`dangerousDisableAssetCspModification: ["style-src"]`）。
  組み立てた `dist` を同じ CSP つきで配って、挿絵・書体・保存・利用条件の表示が違反なしで動くことは確かめた。
  **デスクトップ版の窓での確認はまだ**（保存・フォルダ選び・書体の一覧が動くこと）
- `tauri-plugin-updater` は `=2.14.1`（tauri 2.12 のまま入る）。window-state と同じく、上げるときは
  `Cargo.lock` に `[[patch.unused]]` が出ないことを `vendorWry.test.ts` で確かめる
- 更新用の鍵は、組み立てる人の手元（`%USERPROFILE%\.tauri\shippitsu-editor.key`）と、公開用リポジトリの Secrets に置く。
  **鍵を失くすと、入れている人へ更新を届けられなくなる**（別の鍵で署名したものは受け付けられない）
- `--no-bundle` の組み立てには鍵は要らない。インストーラを作るとき（`npx tauri build`）だけ
  `TAURI_SIGNING_PRIVATE_KEY` が要る
- **0.1.0 → 0.1.1 の入れ替えを実機で通すこと**は、まだしていない
