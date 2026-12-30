import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Editor from "./components/Editor";
import EpisodeList from "./components/EpisodeList";
import ExportDocxDialog, { type ExportOutcome, type ExportRequest } from "./components/ExportDocxDialog";
import { DeleteDialog } from "./components/FileActions";
import FolderTree from "./components/FolderTree";
import Preview from "./components/Preview";
import RecentFolderMenu from "./components/RecentFolderMenu";
import SearchBar from "./components/SearchBar";
import SidebarSplitter from "./components/SidebarSplitter";
import StatusBar, { type SaveState } from "./components/StatusBar";
import HistoryDialog from "./components/HistoryDialog";
import NameDialog from "./components/NameDialog";
import SettingsDialog from "./components/SettingsDialog";
import TextSizePicker from "./components/TextSizePicker";
import ToggleSwitch from "./components/ToggleSwitch";
import LanguageSwitch from "./components/LanguageSwitch";
import { countChars } from "./lib/charCount";
import { looksUndecodable } from "./lib/encodingGuard";
import {
  buildEpisodeList,
  episodePath,
  loadEpisodeList,
  resolveEpisodesDir,
  type EpisodeList as List,
} from "./lib/episodeList";
import { createBackups } from "./lib/backup";
import { loadKeepBackups } from "./lib/backupPref";
import { EditHistory, type Selection } from "./lib/editHistory";
import MoreMenu from "./components/MoreMenu";
import NoticeBar, { type Notice } from "./components/NoticeBar";
import { dropMessage } from "./lib/dropGuide";
import { decodeLegacy, utf8CopyName } from "./lib/legacyText";
import { copyNameOf, saveTextCopy } from "./lib/saveFileAs";
import { guardPermanentDelete, writeVerified } from "./lib/safeSave";
import { checkForUpdate } from "./lib/updater";
import { registerCloseGuard } from "./lib/closeGuard";
import {
  CONFLICT_MESSAGE,
  VANISHED_MESSAGE,
  isVanishedMessage,
  clampCaret,
  classifyDiskText,
  decideExternalChange,
  externalReloadNote,
  externalTakenNote,
  type ExternalChange,
  type FileMark,
} from "./lib/externalChange";
import {
  findNode,
  joinTreePath,
  makeRoot,
  refreshTree,
  revealDir,
  setChildren,
  toggleNode,
  type TreeNode,
} from "./lib/folderTree";
import { PickerCancelled } from "./lib/fsAccess";
import {
  docxFileName,
  exportManuscript,
  guessTitle,
  readFolderTexts,
  type ExportScope,
} from "./lib/docx/exportManuscript";
import { saveDocxFile } from "./lib/docx/save";
import { parseEpisodeFileName } from "./lib/episodeNo";
import { loadLastDir, saveLastDir } from "./lib/lastDir";
import { rememberVault } from "./lib/lastFolder";
import { createWork, hasRememberedFolder, openRememberedVault, openVault } from "./lib/openVault";
import {
  RecentUnavailable,
  listRecent,
  openRecent,
  recentText,
  rememberRecent,
  type RecentFolder,
} from "./lib/recentFolders";
import { applyEol, detectEol, type Eol } from "./lib/lineEndings";
import {
  eolForNewEpisode,
  namingStyle,
  newEpisodeFileName,
  plainFileName,
  validateFolderName,
  validateNewEpisode,
  validatePlainFile,
  type ManuscriptExt,
  type CreateResult,
} from "./lib/newEpisode";
import {
  applyDisplayPrefs,
  bodyPxOf,
  loadDisplayPrefs,
  saveDisplayPrefs,
  stepUiScale,
  textSizeKey,
  withPreset,
  TEXT_SIZE_PRESETS,
  type DisplayPrefs,
} from "./lib/displayPrefs";
import { loadFont, loadFontWeight, saveFont, saveFontWeight } from "./lib/fontPref";
import { loadLineFixed, saveLineFixed } from "./lib/lineWidthPref";
import type { FontId, FontWeightId } from "./lib/manuscriptStyle";
import { loadPageBreaks, savePageBreaks } from "./lib/pageBreaksPref";
import { loadCollapseBlank, saveCollapseBlank } from "./lib/collapseBlankPref";
import { compactBlankLines, lineColOf, offsetOf } from "./lib/compactBlankLines";
import { measureLinePitch } from "./lib/linePitch";
import { applyEditorAnchor, readEditorAnchor, readPreviewAnchor, type ViewAnchor } from "./lib/viewAnchor";
import { formatOf, formatsFor } from "./lib/pageFormat";
import { loadFilePlace, loadLastOpened, moveFilePlace, saveFilePlace, saveLastOpened, type FilePlace } from "./lib/lastPlace";
import { loadView, saveView } from "./lib/viewPref";
import type { PageInfo } from "./lib/pagePaper";
import { canSaveNow, savedNote, shouldArmAutosave, type SaveMode } from "./lib/saveAction";
import { loadSaveMode, saveSaveMode } from "./lib/saveModePref";
import { SIDEBAR_DEFAULT_PX } from "./lib/sidebarWidth";
import { loadSidebarWidth, saveSidebarWidth } from "./lib/sidebarWidthPref";
import { VaultError, type Vault } from "./lib/vault";
import { isStillOpen } from "./lib/openFile";
import { isTauri } from "./lib/tauriVault";
import { StartGuide } from "./components/StartGuide";
import { findAll, matchFrom, replaceAll, stepMatch } from "./lib/search";
import { useSelectionCount } from "./lib/useSelectionCount";
import { applyWindowTitle, windowTitle } from "./lib/windowTitle";
import { L, count, useLang } from "./lib/i18n";

const SAVE_DELAY_MS = 1500;
// カーソルやスクロールが落ち着いてから、場所を覚える
const PLACE_DELAY_MS = 600;
const clock = () => Date.now();
// 保存できていない本文を書きかけに置くまでの間。打ち続けていても DRAFT_MAX_MS ごとには置く
const DRAFT_DELAY_MS = 3000;
const DRAFT_MAX_MS = 15000;
// 控えの置き場が応えなくても、原稿の保存をこれ以上は待たせない
const BACKUP_WAIT_MS = 3000;
const DRAFT_FOUND = () => L("前回、保存されなかった書きかけがあります。「その他」の「前の版を見る・戻す」から戻せます", "Unsaved text from last time was found. You can restore it from “More” → “View / restore earlier versions”.");
const BACKUP_FAILED = () => L("保存はできましたが、控え（前の版）を残せませんでした", "Saved, but a backup (earlier version) could not be kept.");
const backups = createBackups();
backups.enabled = loadKeepBackups();

/** 控えは付け足しの安全策。失敗しても遅れても、呼んだ側の仕事は止めない。成否だけ返す。 */
async function tryBackup(job: Promise<unknown>): Promise<boolean> {
  let t: number | undefined;
  const late = new Promise<boolean>((r) => { t = window.setTimeout(() => r(false), BACKUP_WAIT_MS); });
  const ok = await Promise.race([job.then(() => true, () => false), late]);
  window.clearTimeout(t);
  return ok;
}
// フォルダの変化の通知は、書き込みの最中に何度も来る。落ち着いてから一度だけ読み直す
const WATCH_DEBOUNCE_MS = 500;
// ブラウザ版は窓に戻ったとき（focus と visibilitychange が続けて来る）に見に行く。短い間隔では二度読まない
const FOCUS_REFRESH_MIN_MS = 2000;

// どのファイルで失敗したのかを言う。「保存できません」だけでは、原稿が
// 何十本もあるとどれを直せばよいか分からない。
const describe = (e: unknown) =>
  e instanceof VaultError ? `${e.path}: ${e.message}` : e instanceof Error ? e.message : String(e);

async function statMark(vault: Vault, path: string): Promise<(FileMark & { path: string }) | null> {
  try {
    const st = await vault.stat(path);
    return { path, mtimeMs: st.mtimeMs, size: st.size };
  } catch {
    return null;
  }
}

export default function App() {
  // 言葉を替えると、ここから下が描き直される。読み込み直さないので、書きかけはそのまま残る
  useLang();
  const [vault, setVault] = useState<Vault | null>(null);
  const [list, setList] = useState<List>({ numbered: [], unnumbered: [] });
  // いま開いているフォルダ（根からの相対パス。"" は根）。名前は昔のまま：話数のフォルダ、という意味で使っている
  const [episodesDir, setEpisodesDir] = useState("");
  // 左の欄のフォルダの階層。vault が無い間は null
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  // 「新しい話／新規作成」の入力欄を開いているか。左の一覧の「＋ 新しい話」と、上の帯の
  // 「新規作成」（Ctrl+N）のどちらからも開くので、開閉はここで持つ
  const [creating, setCreating] = useState(false);
  // 開いたままもう一度開こうとしたとき、入力欄が題の欄へ焦点を戻すための合図
  const [createFocusTick, setCreateFocusTick] = useState(0);
  // フォルダを替えたら、作りかけの入力欄は閉じる（別のフォルダの一覧で作ってしまわない）。
  // effect ではなく描画中に直す（React の「前の値と比べて state を直す」作法。1 回余分に描画しない）
  const [createDir, setCreateDir] = useState(episodesDir);
  if (createDir !== episodesDir) {
    setCreateDir(episodesDir);
    setCreating(false);
  }
  // 名前を入れて作る窓。新しい作品か、いまのフォルダの中の新しいフォルダ
  const [naming, setNaming] = useState<"work" | "folder" | null>(null);
  // 作品（根のフォルダ）を開くたびに増える。どちらの作品も episodesDir は "" になりうるので、
  // 前の作品の「新しい話」の入力欄（話数の初期値）を持ち越さないための目印
  const [openedNo, setOpenedNo] = useState(0);
  // 左の欄の幅（px）。仕切りのドラッグで変え、覚えておく
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth);
  const [text, setText] = useState("");
  const [state, setState] = useState<SaveState>("saved");
  // 保存の最中に打たれた分を書くための合図。state は dirty のままで変わらないので、
  // これを増やして自動保存のタイマーを張り直す（保存が長引くと、鳴ったタイマーが空振りして止まっていた）
  const [rearm, setRearm] = useState(0);
  const [message, setMessage] = useState<string>();
  // 手で保存できたときの「保存しました（HH:MM）」。次に状態が動いたら消す。
  // message とは別に持つ：message は失敗の理由などで、保存の成功で消える側。
  // 一つにすると、成功の一言が理由の置き場を食い、消す条件も混ざる。
  const [note, setNote] = useState<string>();
  const [vertical, setVertical] = useState(() => loadView().vertical);
  const [preview, setPreview] = useState(false);
  // 編集面とプレビューを行き来しても同じ行を出す（lib/viewAnchor.ts）。
  // プレビューへは開くときに渡し、編集面へは戻った直後（下の useLayoutEffect）に合わせる
  const [previewAnchor, setPreviewAnchor] = useState<ViewAnchor | null>(null);
  const editorAnchor = useRef<ViewAnchor | null>(null);
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const [formatId, setFormatId] = useState(() => loadView().formatId);
  // 編集面の 1 行を判型の字数で抑えるか。既定は固定。記憶は好みなので原稿とは別
  const [lineFixed, setLineFixed] = useState(loadLineFixed);
  // 編集面を紙のページに見せるか（継ぎ目と机の色）。書字方向ごとに覚え、既定は縦書きが区切る・
  // 横書きがつなげる（lib/pageBreaksPref.ts）。記憶は好みなので原稿とは別
  const [pageBreaks, setPageBreaks] = useState(() => loadPageBreaks(loadView().vertical));
  // プレビューの「空行 詰める／そのまま」（lib/previewLines.ts）。表示だけで、ファイルは変えない
  const [collapseBlank, setCollapseBlank] = useState(() => loadCollapseBlank());
  // 自動保存か手動保存か。手動でも話・フォルダを替える前と窓を閉じる前の扱いは同じ。記憶は好みなので原稿とは別
  const [saveMode, setSaveMode] = useState<SaveMode>(loadSaveMode);
  // 見やすさ（文字の大きさ・行間・コントラスト・動き）。lib/displayPrefs.ts。記憶は好みなので原稿とは別
  const [display, setDisplay] = useState<DisplayPrefs>(loadDisplayPrefs);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 「Word に書き出す」の画面（components/ExportDocxDialog.tsx）
  const [exportOpen, setExportOpen] = useState(false);
  // 検索と置換（components/SearchBar.tsx）。pos は「ここから後ろの最初の一致」がいまの一致になる位置
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTick, setSearchTick] = useState(0);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [searchPos, setSearchPos] = useState(0);
  const matches = useMemo(() => (searchOpen ? findAll(text, query) : []), [searchOpen, text, query]);
  const matchIndex = matchFrom(matches, searchPos);
  // 戻る・進む（lib/editHistory.ts）。meta は一括の操作の前に見ていた所
  const history = useRef(new EditHistory<ViewAnchor>());
  const [travelable, setTravelable] = useState({ undo: false, redo: false });
  /** これから入る字の、入る前の選択範囲と変換の番号（beforeinput で取る） */
  const typing = useRef<{ before: Selection; composition?: number; alone?: boolean } | null>(null);
  const compositionNo = useRef(0);
  // 保存できない話の本文を、写しとして別の場所へ逃がしたときの本文。これと同じなら、離れても失わない
  const rescued = useRef<string | null>(null);
  // 開いている話のファイルが無くなっているとき、そのパス
  const [gone, setGone] = useState<string | null>(null);
  // 保存とは別の知らせ（開けなかった・落とされた）
  const [notice, setNotice] = useState<Notice | null>(null);
  // 新しい版の案内。話やフォルダを開くと notice は消えるので分ける——取り込み中の知らせが消えると、突然閉じたように見える
  const [updateNotice, setUpdateNotice] = useState<Notice | null>(null);
  const syncHistory = useCallback(() => {
    const { canUndo: undo, canRedo: redo } = history.current;
    setTravelable((t) => (t.undo === undo && t.redo === redo ? t : { undo, redo }));
  }, []);
  /** 本文を読み込む（打ったのではない差し替え）。戻る・進むの履歴はここで切れる。 */
  const loadText = useCallback((next: string) => {
    history.current.reset(next);
    syncHistory();
    rescued.current = null;
    setText(next);
  }, [syncHistory]);
  // 「前の版」の画面（components/HistoryDialog.tsx）
  const [historyOpen, setHistoryOpen] = useState(false);
  const changeDisplay = (next: DisplayPrefs) => {
    setDisplay(next);
    saveDisplayPrefs(next);
  };
  useEffect(() => {
    applyDisplayPrefs(display);
  }, [display]);
  // Ctrl＋＋ / Ctrl＋－ / Ctrl＋0：文字の大きさ。ブラウザ版では拡大縮小の既定の動きを止めて、こちらで変える
  // （デスクトップ版は既定の拡大縮小が無い）。リスナーは一度だけ張り、最新の値は ref 越しに読む
  const displayRef = useRef(display);
  useEffect(() => {
    displayRef.current = display;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dir = textSizeKey(e);
      if (dir === null) return;
      e.preventDefault();
      const prev = displayRef.current;
      const medium = TEXT_SIZE_PRESETS.find((p) => p.id === "medium")!;
      const next = dir === 0 ? withPreset(prev, medium) : { ...prev, uiScale: stepUiScale(prev.uiScale, dir) };
      setDisplay(next);
      saveDisplayPrefs(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // 書体と太さ。編集面とプレビューの両方に効く。記憶は好みなので原稿とは別
  const [font, setFont] = useState(loadFont);
  const [fontWeight, setFontWeight] = useState(loadFontWeight);
  // 編集面が報告する「3／12ページ」。編集面が出ていないときは null
  const [pageInfo, setPageInfo] = useState<PageInfo | null>(null);
  const format = formatOf(formatId, vertical);
  // 閉じたときと同じ向き・判型で開く
  useEffect(() => {
    saveView({ vertical, formatId });
  }, [vertical, formatId]);
  const [loading, setLoading] = useState(false);
  // デスクトップ版で前回のフォルダを自動で開いている間。開始画面を一瞬でも見せない
  const [booting, setBooting] = useState(hasRememberedFolder);
  const bootStarted = useRef(false);
  // 最近開いたフォルダ（新しい順）と、そのうちいま開いているもの。▾ のメニューと開始画面が使う
  const [recents, setRecents] = useState<RecentFolder[]>([]);
  const [recentId, setRecentId] = useState<string | null>(null);
  // 読み直しが重なったとき、最後に頼んだものだけを画面に反映する（遅れて戻った古い一覧で上書きしない）
  const recentsSeq = useRef(0);
  const refreshRecents = useCallback(async () => {
    const seq = ++recentsSeq.current;
    const items = await listRecent();
    if (seq === recentsSeq.current) setRecents(items);
  }, []);
  // 開始画面に並べるため、起動したら一度読む
  useEffect(() => {
    void refreshRecents();
  }, [refreshRecents]);

  // 保存の対象を ref で持つ。setTimeout の中から「いまの」値を読むため。
  const pending = useRef<{ path: string; text: string; eol: Eol } | null>(null);
  // 読んだファイルの改行。書くときに戻す（画面の本文は LF のまま持つ）。
  const eol = useRef<Eol>("\n");
  const timer = useRef<number | undefined>(undefined);
  // 書き込みの最中のもの。save は書く前に pending を空にするので、
  // 窓を閉じるときに「書いている最中」を見分けるにはこれが要る
  const writing = useRef<Promise<void> | null>(null);
  // 直近の保存失敗の理由。窓を閉じるときの確認の文に使う（state の message は ref で読めない）
  const saveError = useRef<string | undefined>(undefined);
  // フォルダ選択の窓が開いている間の二度押しを止める（窓は一つしか開けない）
  const switching = useRef(false);
  // 書いている最中の保存そのもの。二つ目の save は新しく書き始めず、これの結果を待つ
  // （書く前の stat の await で、打鍵のタイマーや Ctrl+S が重なっても二重に書かない）
  const inflight = useRef<Promise<boolean> | null>(null);
  // 開いている話を読み込んだ・保存したときの更新時刻と大きさ。外で書き換えられたかの目印。
  // 取れなかったとき（stat の失敗）は null：判断できないので書き込みは止めない。
  const loadedMark = useRef<(FileMark & { path: string }) | null>(null);
  // 最後に読んだ・書いたときの**ディスク上の本文そのまま**（改行も読んだ・書いたとおり）。
  // 更新時刻が変わっていても中身が同じなら「外の変更」ではない（OneDrive が時刻だけ触ることがある）。
  // 比べる相手は生の本文：LF に揃えた画面の本文と比べると、CRLF の原稿が毎回「変わった」になる。
  // null は覚えていない（比べられない＝変わったものとして扱う）。
  const lastDiskText = useRef<string | null>(null);
  // 外で変更されて保存を止めている間 true。state の "conflict" と同じ事実を、ref で読めるように持つ
  // （保存・窓を閉じる番人は ref 経由でしか最新を読めない）。pending は残してある。
  const conflict = useRef(false);
  // 自分の書き込みが途中で止まり、ディスクのファイルが欠けている話のパス。ディスクが変わったのは
  // 自分のせいなので、「外で変更された」とは扱わない（欠けた版を読み直させない）
  const broken = useRef<string | null>(null);
  // 一覧・本文の読み込み中（select / create）。state の loading は ref で読めないので写す。
  const loadingRef = useRef(false);
  // 外での変更の確認が重ならないように
  const checking = useRef(false);
  // 開いている話の名前と、いま開いているフォルダ。非同期の戻りが古い画面に当たらないよう確かめる用
  const currentRef = useRef<string | null>(null);
  const folderRef = useRef<{ vault: Vault | null; dir: string }>({ vault: null, dir: "" });
  /**
   * 開いている話を替えるとき、本文や目印（lastDiskText・loadedMark）と**同時に**写しも替える。
   * 描画のあとの写し（下の効果）だけだと、その隙間に届いた前の話の読み直しが、次の話に当たる。
   */
  const nowOpen = (v: Vault, dir: string, file: string | null) => {
    folderRef.current = { vault: v, dir };
    currentRef.current = file;
  };
  const stillOpen = (v: Vault, path: string) => isStillOpen({ ...folderRef.current, file: currentRef.current }, v, path);
  // 本文を差し替えたあとに戻すキャレットの位置（描画のあとで textarea に当てる）
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const caretAfterReload = useRef<number | null>(null);
  // 話を開いたあとに戻す「前回閉じた場所」（lib/lastPlace.ts）。focus は起動・フォルダ替えのとき
  const placeToRestore = useRef<{ place: FilePlace | null; focus: boolean } | null>(null);
  // 編集面が出ているのは、話を開いていて、読み込み中でも、プレビューでもないとき
  const selectedCount = useSelectionCount(textareaRef, text, current !== null && !loading && !preview);

  /** 目印を取る。取れなければ null（その話は外の変更を判断できない。書き込みは止めない）。 */
  const markOf = useCallback(
    (path: string) => (vault ? statMark(vault, path) : Promise.resolve(null)),
    [vault]
  );

  /** 衝突に入る。未保存の本文（pending）は残す——窓を閉じる番人がこれを頼りにする。 */
  const enterConflict = useCallback(() => {
    window.clearTimeout(timer.current);
    conflict.current = true;
    saveError.current = CONFLICT_MESSAGE();
    setState("conflict");
    setMessage(CONFLICT_MESSAGE());
  }, []);

  /**
   * 書けたら true。書くものが無い・失敗・書いている間に打たれた・外で変更されていた、は false。
   *
   * **書く直前に、必ずファイルの更新時刻を確かめる**（force のときだけ省く）。
   * 自動保存は人の知らないところで書く。読み込んだあとに外（Claude Code・OneDrive）が
   * 書き換えていたら、黙って上書きすれば外の版が消える。違っていたら書かずに衝突にし、
   * pending は残す（窓を閉じる番人が頼るので、捨てない）。
   */
  const save = useCallback(
    (opts?: { force?: boolean }): Promise<boolean> => {
      if (inflight.current) return inflight.current;
      const force = opts?.force === true;
      const run = async (): Promise<boolean> => {
        let job = pending.current;
        if (!job || !vault) return false;
        if (conflict.current && !force) {
          // 止めている理由をもう一度見せる（Ctrl+S・保存ボタン・移動の前の保存が来ても書かない）
          setMessage(CONFLICT_MESSAGE());
          return false;
        }
        const retry = broken.current === job.path;
        if (!force && !retry) {
          const loaded = loadedMark.current;
          if (loaded && loaded.path === job.path) {
            const disk = await markOf(job.path);
            // stat できなければ判断しない。無い・許可が無いなら、write が同じ理由で断る
            if (
              disk &&
              decideExternalChange({ loaded, disk, hasUnsavedEdits: true }) === "conflict"
            ) {
              // 時刻だけ変わって中身が同じなら外の変更ではない：目印を新しくして、そのまま書く。
              // 読めないときは衝突に倒す（確かめられないまま上書きしない）
              let diskText: string | null = null;
              try {
                diskText = await vault.read(job.path);
              } catch {
                diskText = null;
              }
              const verdict =
                diskText === null
                  ? "conflict"
                  : classifyDiskText({ diskText, lastDiskText: lastDiskText.current, hasUnsavedEdits: true });
              if (verdict === "conflict") {
                enterConflict();
                return false;
              }
              loadedMark.current = disk;
            }
          }
        }
        conflict.current = false;
        // stat を待つ間に打たれた分を含めて、最新の本文を書く
        job = pending.current;
        if (!job) return false;
        pending.current = null;
        setNote(undefined);
        setState("saving");
        try {
          const raw = applyEol(job.text, job.eol);
          if (force || retry) {
            // 外の版（か、書きかけて欠けた版）を上書きする。消える側を控えに残す
            const outside = await vault.read(job.path).catch(() => null);
            if (outside !== null) await tryBackup(backups.keep(vault, job.path, outside, retry ? "欠けたファイル" : "上書きした外の版"));
          }
          const kept = await tryBackup(backups.beforeWrite(vault, job.path, lastDiskText.current, raw));
          try {
            await writeVerified(vault, job.path, raw);
            broken.current = null;
          } catch (e) {
            // ディスクの中身が、最後に読んだ・書いたものと違っていれば、この書き込みが壊した
            const now = await vault.read(job.path).catch(() => null);
            if (now !== null && now !== lastDiskText.current) broken.current = job.path;
            throw e;
          }
          void tryBackup(backups.clearDraft(vault, job.path));
          lastDiskText.current = raw;
          // 書いた直後の目印を覚える。覚えないと、次の保存が自分の書き込みを「外の変更」と取り違える
          loadedMark.current = await markOf(job.path);
          saveError.current = undefined;
          setGone(null);
          // 書いている間に打たれた分が残っているなら「保存済み」ではない。
          // dirty のままにしておけば、打鍵が仕掛けたタイマーがそのまま生きる。
          if (pending.current) { setState("dirty"); setRearm((n) => n + 1); return false; }
          setState("saved");
          setMessage(kept ? undefined : BACKUP_FAILED());
          return true;
        } catch (e) {
          // **やり残しを捨てない。** ここで空のままにすると再試行の機会が無くなり、
          // 窓を閉じるときの引き止めも効かなくなる（原稿を失う経路になる）。
          // 書いている間に打たれた新しい job があるならそちらを残す
          if (!pending.current) pending.current = job;
          // 失敗を黙らせない。「保存済み」に戻さない。
          setState("error");
          saveError.current = describe(e);
          setMessage(describe(e));
          // 無くなったのなら「この名前で作り直す」を出す
          const cut = job.path.lastIndexOf("/");
          const names = await vault.list(cut < 0 ? "" : job.path.slice(0, cut)).catch(() => null);
          setGone(names !== null && !names.includes(job.path.slice(cut + 1)) ? job.path : null);
          return false;
        }
      };
      const p = run().finally(() => { inflight.current = null; });
      inflight.current = p;
      // 窓を閉じるときに「書いている最中」を見分ける。stat の待ちも含めて覆う
      writing.current = p.then(() => {}, () => {});
      return p;
    },
    [vault, markOf, enterConflict]
  );

  /**
   * 保存を試みたあと、離れると本文を失うか。写しに逃がした本文と同じなら失わないので、
   * 未保存の扱いを解いて false を返す。
   */
  const stillUnsaved = useCallback((): boolean => {
    if (!pending.current) return false;
    if (pending.current.text !== rescued.current) return true;
    pending.current = null;
    conflict.current = false;
    saveError.current = undefined;
    return false;
  }, []);

  const stillUnsavedRef = useRef(stillUnsaved);
  useEffect(() => {
    stillUnsavedRef.current = stillUnsaved;
  });

  // 押された保存。自動保存のタイマーが控えていても、ここで止めてから書く。
  // 止めないと、書いている最中にタイマーが鳴って二重に書き始める筋が残る。
  // （書き終えて saved になれば、下の useEffect は dirty でないのでタイマーを張り直さない）
  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (await save()) setNote(savedNote(new Date()));
  }, [save]);

  // Ctrl+S / Cmd+S。ブラウザの「ページを保存」を出さない。
  // リスナーは一度だけ張り、ref 経由で「いまの」saveNow を呼ぶ（古い vault を掴まない）。
  const saveNowRef = useRef(saveNow);
  const canSaveRef = useRef(false);
  useEffect(() => {
    saveNowRef.current = saveNow;
    canSaveRef.current = canSaveNow(state, current) && !loading;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s") return;
      // 押せないときも既定の動作は止める。原稿のエディタで「ページを保存」の窓が出るのは邪魔でしかない
      e.preventDefault();
      if (e.repeat || !canSaveRef.current) return;
      void saveNowRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 入力欄を開く（「新規作成」ボタンと Ctrl+N が使う）。開いていれば題の欄へ焦点を戻すだけ。
  const openCreate = () => {
    setCreating(true);
    setCreateFocusTick((n) => n + 1);
  };

  // Ctrl+N / Cmd+N：「新規作成」。Ctrl+S と同じく、リスナーは一度だけ張って ref 越しに呼ぶ。
  // 窓の外（ブラウザ版のタブ）では OS が先に取ることがあり、そのときは届かない。
  const openCreateRef = useRef(openCreate);
  const canCreateRef = useRef(false);
  useEffect(() => {
    openCreateRef.current = openCreate;
    canCreateRef.current = vault !== null;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "n") return;
      // 日本語入力の変換中は IME のもの
      if (e.isComposing || e.keyCode === 229) return;
      // 既定の「新しい窓」は出さない。押せないとき・押しっぱなしでも止める
      e.preventDefault();
      if (e.repeat || !canCreateRef.current) return;
      openCreateRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 手が止まったら書く（自動保存のときだけ）。
  // 手動保存では張らず、dirty のまま 保存 / Ctrl+S を待つ。
  // saveMode を依存に入れてあるので、自動→手動に替えた瞬間に前の cleanup が
  // 張ってあったタイマーを消し、手動→自動に替えたときは dirty なら張り直す
  // （溜まっていた本文が 1.5 秒で書かれる）。
  useEffect(() => {
    if (!shouldArmAutosave(state, saveMode)) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer.current);
  }, [state, text, save, saveMode, rearm]);

  /** いまのカーソルと見ている所を覚える（lib/lastPlace.ts）。編集面が出ていなければ何もしない。 */
  const rememberPlace = () => {
    const ta = textareaRef.current;
    const cur = currentRef.current;
    const { vault: v, dir } = folderRef.current;
    if (!ta || !v || cur === null || loadingRef.current) return;
    const seen = readEditorAnchor(ta);
    if (seen) saveFilePlace(v, episodePath(dir, cur), { caret: ta.selectionStart, ...seen });
  };
  const rememberPlaceRef = useRef(rememberPlace);
  useEffect(() => {
    rememberPlaceRef.current = rememberPlace;
  });

  // 保存できていない本文を書きかけに置く（lib/backup.ts）。手動保存や、保存に失敗しているときのため。
  // 自動保存が効いていれば、その前に保存されて片づく
  const draftSince = useRef<number | null>(null);
  useEffect(() => {
    if (state !== "dirty" && state !== "error" && state !== "conflict") {
      draftSince.current = null;
      return;
    }
    draftSince.current ??= Date.now();
    const wait = Math.min(DRAFT_DELAY_MS, Math.max(0, draftSince.current + DRAFT_MAX_MS - Date.now()));
    const t = window.setTimeout(() => {
      draftSince.current = Date.now();
      const job = pending.current;
      if (vault && job) void tryBackup(backups.saveDraft(vault, job.path, applyEol(job.text, job.eol)));
    }, wait);
    return () => window.clearTimeout(t);
  }, [state, text, vault]);

  // Tauri の窓の ✕ は beforeunload を起こさない（WebView2 は窓をそのまま壊す）ので、
  // 閉じる要求を受けて先に保存する。手動保存では本文が dirty のまま残るため、
  // これが無いと黙って消える。リスナーは一度だけ張り、ref 経由で「いまの」save を呼ぶ。
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    registerCloseGuard({
      isDirty: () => pending.current !== null,
      waitWriting: async () => { rememberPlaceRef.current(); await writing.current; },
      flush: async () => { await saveNowRef.current(); stillUnsaved(); },
      lastError: () => saveError.current,
      isConflict: () => conflict.current && pending.current?.text !== rescued.current,
    }).then(
      (off) => { if (disposed) off(); else unlisten = off; },
      () => { /* 番人が付けられなくても編集は続けられる。ブラウザ版と同じ扱いに戻るだけ */ },
    );
    return () => { disposed = true; unlisten?.(); };
  }, [stillUnsaved]);

  // 窓を閉じるときに未保存があれば引き止める（ブラウザ版。Tauri は上の番人）
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (pending.current && pending.current.text !== rescued.current) {
        e.preventDefault();
        e.returnValue = true; // 古いブラウザはこちらしか見ない
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  // 手が止まるたびに覚える（落ちても戻れるように）。閉じる直前は番人と pagehide で覚える
  useEffect(() => {
    let t: number | undefined;
    const later = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => rememberPlaceRef.current(), PLACE_DELAY_MS);
    };
    const onMove = (e: Event) => {
      if (e.target === textareaRef.current || document.activeElement === textareaRef.current) later();
    };
    const now = () => rememberPlaceRef.current();
    // scroll は泡立たないので capture で受ける
    document.addEventListener("scroll", onMove, true);
    document.addEventListener("selectionchange", onMove);
    window.addEventListener("pagehide", now);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("scroll", onMove, true);
      document.removeEventListener("selectionchange", onMove);
      window.removeEventListener("pagehide", now);
    };
  }, []);

  // 開いた話を、前回閉じた場所に合わせる（描く前に）
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    const r = placeToRestore.current;
    if (!r || !ta || loading) return;
    placeToRestore.current = null;
    if (r.place) {
      const at = clampCaret(r.place.caret, ta.value.length);
      ta.setSelectionRange(at, at);
    }
    if (r.focus) ta.focus({ preventScroll: true });
    if (r.place) applyEditorAnchor(ta, r.place, false);
  }, [current, text, loading, preview, vertical]);

  /**
   * 話を読んで開く。**今の話を保存し終えてから呼ぶこと。** フォルダを開いた直後は state の
   * vault がまだ前のものなので、引数で受け取る。focus なら本文にカーソルを置く。
   */
  const readEpisode = async (v: Vault, dir: string, fileName: string, focus: boolean) => {
    setNote(undefined);
    loadingRef.current = true;
    setLoading(true);
    try {
      const path = episodePath(dir, fileName);
      // 目印は読む**前**に取る。読む間に外で書き換えられたら、次の確認で「変わった」と分かる
      const mark = await statMark(v, path);
      const body = await v.read(path);
      if (looksUndecodable(body)) {
        setNotice(await legacyNotice(v, dir, fileName));
        return;
      }
      setNotice(null);
      setGone(null);
      broken.current = null;
      // 改行の種類を覚えてから、画面の本文は LF に揃える（textarea に合わせる）
      eol.current = detectEol(body);
      loadedMark.current = mark;
      lastDiskText.current = body;
      conflict.current = false;
      const place = loadFilePlace(v, path);
      if (preview) setPreviewAnchor(place);
      else placeToRestore.current = { place, focus };
      saveLastOpened(v, dir, fileName);
      nowOpen(v, dir, fileName);
      setCurrent(fileName);
      loadText(body.replace(/\r\n/g, "\n"));
      setState("saved");
      setMessage(undefined);
      // 前回、保存できないまま落ちていたら知らせる。本文は勝手に差し替えない
      void backups.recoverDraft(v, path, body).then(
        (found) => {
          if (found && stillOpen(v, path)) setMessage(DRAFT_FOUND());
        },
        () => { /* 控えが読めなくても編集はできる */ },
      );
    } catch (e) {
      // 保存の失敗ではない。いま開いている話の「保存済み」を「保存できませんでした」に変えない
      setNotice({ text: L(`開けませんでした — ${describe(e)}`, `Could not open the file — ${describe(e)}`) });
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  /** UTF-8 でない話の知らせ。読めそうなら冒頭を見せて、UTF-8 の写しを作る道を出す。元のファイルは変えない。 */
  const legacyNotice = async (v: Vault, dir: string, fileName: string): Promise<Notice> => {
    const why = L(`${fileName} は文字コードが UTF-8 ではないので、そのままでは開けません。`, `${fileName} is not UTF-8 text, so it cannot be opened as is. `);
    const bytes = new Uint8Array(await (await v.readBlob(episodePath(dir, fileName))).arrayBuffer());
    const found = decodeLegacy(bytes);
    if (!found) return { text: L(`${why}元のソフトで開き、文字コードを「UTF-8」にして保存し直してください`, `${why}Open it in the app it came from and save it again with the encoding set to “UTF-8”.`) };
    const head = [...found.text.replace(/\s+/g, " ").trim()].slice(0, 24).join("");
    return {
      text: L(`${why}${found.encoding} として読むと、冒頭は「${head}」です。正しく読めていれば、写しを作って開けます（元のファイルはそのまま残ります）`, `${why}Read as ${found.encoding}, it begins with “${head}”. If that looks right, you can make a copy and open it (the original file is left untouched).`),
      action: { label: L("UTF-8 の写しを作って開く", "Make a UTF-8 copy and open it"), run: () => void openAsUtf8Ref.current(v, dir, fileName, found.text) },
    };
  };

  const openAsUtf8 = async (v: Vault, dir: string, fileName: string, body: string) => {
    // 知らせが出たあとでフォルダを替えていたら、別の場所に作らない
    if (folderRef.current.vault !== v || folderRef.current.dir !== dir) { setNotice(null); return; }
    if (loading || state === "saving") return;
    rememberPlace();
    window.clearTimeout(timer.current);
    await save();
    if (stillUnsaved()) return;
    try {
      const name = utf8CopyName(fileName, await v.list(dir));
      await v.create(episodePath(dir, name), body);
      setList(await loadEpisodeList(v, dir));
      await readEpisode(v, dir, name, true);
    } catch (e) {
      setNotice({ text: L(`写しを作れませんでした — ${describe(e)}`, `Could not make a copy — ${describe(e)}`) });
    }
  };
  // 知らせのボタンは、出したときより後に押される。ref 経由で「いまの」保存と状態を使う
  const openAsUtf8Ref = useRef(openAsUtf8);
  useEffect(() => {
    openAsUtf8Ref.current = openAsUtf8;
  });

  /** 開いている話の本文を、保存の窓で選んだ場所に書く。保存できないときの逃がし先も兼ねる。 */
  const copying = useRef(false);
  const saveCopy = async () => {
    if (!vault || current === null || copying.current) return;
    copying.current = true;
    const v = vault;
    const dir = episodesDir;
    const path = episodePath(dir, current);
    const body = text;
    const stuck = state === "error" || state === "conflict" || gone === path;
    try {
      const root = "rootPath" in v && typeof v.rootPath === "string" ? [v.rootPath, ...dir.split("/").filter(Boolean)].join("\\") : undefined;
      const saved = await saveTextCopy(applyEol(body, eol.current), copyNameOf(current), root);
      if (saved === null) return;
      // 待つ間に別の話へ移っていたら、画面には触らない
      if (folderRef.current.vault !== v || folderRef.current.dir !== dir || currentRef.current !== current) return;
      const inside = (await v.locate?.(saved.ref).catch(() => null)) ?? null;
      const fresh = await loadEpisodeList(v, dir).catch(() => null);
      if (fresh) setList(fresh);
      if (!stuck) { setNote(L(`写しを保存しました（${saved.label}）`, `Copy saved (${saved.label})`)); return; }
      rescued.current = body;
      const name = fresh && [...fresh.numbered, ...fresh.unnumbered].find((f) => episodePath(dir, f.fileName) === inside)?.fileName;
      window.clearTimeout(timer.current);
      if (name && !inflight.current && !stillUnsaved()) {
        // 同じフォルダに保存したなら、続きはそちらで書く
        await readEpisode(v, dir, name, true);
        setNote(L(`${name} に保存しました。続きはこのファイルに書きます`, `Saved to ${name}. From now on you are writing in this file.`));
      } else {
        setMessage(L(`写しを ${saved.label} に保存しました。元の場所にはまだ保存できていませんが、別の話へ移れます`, `Copy saved to ${saved.label}. The original location is still not saved, but you can now move to another chapter.`));
      }
    } catch (e) {
      setNotice({ text: L(`写しを保存できませんでした — ${describe(e)}`, `Could not save the copy — ${describe(e)}`) });
    } finally {
      copying.current = false;
    }
  };

  /** 無くなった話を、いまの本文で同じ名前に作り直す。同じ名前が戻っていたら create が断る。 */
  const recreate = async () => {
    if (!vault || current === null || inflight.current || loadingRef.current) return;
    const path = episodePath(episodesDir, current);
    const body = text;
    const raw = applyEol(body, eol.current);
    window.clearTimeout(timer.current);
    try {
      await vault.create(path, raw);
    } catch (e) {
      setNotice({ text: L(`作り直せませんでした — ${describe(e)}`, `Could not recreate the file — ${describe(e)}`) });
      return;
    }
    const mark = await markOf(path);
    // 作る間に別の話へ移っていたら、いまの話の目印を替えない
    if (!stillOpen(vault, path)) { await refreshList(false); return; }
    loadedMark.current = mark;
    lastDiskText.current = raw;
    conflict.current = false;
    saveError.current = undefined;
    // 作る間に打たれた分があれば、未保存のまま残して自動保存に任せる
    const typed = pending.current !== null && pending.current.text !== body;
    if (!typed) pending.current = null;
    setState(typed ? "dirty" : "saved");
    setGone(null);
    setNotice(null);
    setMessage(undefined);
    setNote(L("作り直しました", "File recreated"));
    await refreshList(false);
  };

  // 起動したら、新しい版があるかを一度だけ確かめる（デスクトップ版）。入れ替えるのは作者が押したときだけ
  const updateAsked = useRef(false);
  useEffect(() => {
    if (updateAsked.current) return;
    updateAsked.current = true;
    void checkForUpdate().then((u) => {
      if (!u) return;
      /** 取り込みが済んだあとの入れ替え。保存できてから。 */
      const finish = async () => {
        window.clearTimeout(timer.current);
        await saveNowRef.current();
        if (stillUnsavedRef.current()) return;
        rememberPlaceRef.current();
        try {
          await u.install();
        } catch (e) {
          setUpdateNotice({ text: L(`更新できませんでした（いまの版のまま使えます） — ${describe(e)}`, `Could not update (you can keep using the current version) — ${describe(e)}`) });
        }
      };
      const run = async () => {
        // 入れ替えの前に書く。書けないまま閉じると本文を失う
        window.clearTimeout(timer.current);
        await saveNowRef.current();
        if (stillUnsavedRef.current()) {
          setUpdateNotice({ text: L("保存できていない本文があるので、更新をやめました。保存できてから、開き直すともう一度案内が出ます", "The update was stopped because some text has not been saved. Once it is saved, restart the app and you will be asked again.") });
          return;
        }
        rememberPlaceRef.current();
        setUpdateNotice({ text: L(`版 ${u.version} を取り込んでいます。終わると、いったん閉じて入れ替わります…`, `Downloading version ${u.version}. When it is done, the app will close once to be replaced…`) });
        try {
          await u.download();
          // 取り込みを待つ間も書ける。入れ替えは窓を閉じる番人を通らずにアプリを落とすので、
          // ここでもう一度書き、書けたと分かってから入れ替える
          window.clearTimeout(timer.current);
          await saveNowRef.current();
          if (stillUnsavedRef.current()) {
            setUpdateNotice({
              text: L("新しい版は取り込みましたが、保存できていない本文があるので、入れ替えを止めています", "The new version is downloaded, but the replacement is on hold because some text has not been saved."),
              action: { label: L("保存して入れ替える", "Save and replace"), run: () => void finish() },
            });
            return;
          }
          rememberPlaceRef.current();
          await u.install();
        } catch (e) {
          setUpdateNotice({ text: L(`更新できませんでした（いまの版のまま使えます） — ${describe(e)}`, `Could not update (you can keep using the current version) — ${describe(e)}`) });
        }
      };
      setUpdateNotice({
        text: L(`新しい版（${u.version}）があります。更新すると、保存してからいったん閉じて入れ替わります`, `A new version (${u.version}) is available. Updating saves your text, then closes the app once to replace it.`),
        action: { label: L("保存して更新する", "Save and update"), run: () => void run() },
      });
    });
  }, []);

  // ファイルを落とされたら案内を出す。止めないと、窓がそのファイルの表示に替わって編集画面が消える
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setNotice({ text: dropMessage([...(e.dataTransfer?.files ?? [])].map((f) => f.name)) });
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);

  /**
   * フォルダ選択の窓を出して、選ばれたフォルダを開く。開始画面とツールバーで共有する。
   *
   * keepCurrentOnFailure は、すでに開いているフォルダがあるときの振る舞い。
   * - 原稿が見つからない・読めないなら、**開いている方を捨てない。** 捨てると、
   *   間違えて選んだだけで今の原稿の画面ごと開始画面に落ちる。理由だけ出して今のまま。
   * - 開始画面（開いているものが無い）では、従来どおり選ぶ画面に留めて赤で理由を出す。
   */
  const openFolder = async (keepCurrentOnFailure: boolean, source: () => Promise<Vault> = openVault) => {
    if (switching.current) return;
    switching.current = true;
    try {
      const v = await source();
      // 作者が選ぶのは、原稿の根とは限らない。.txt / .md が並ぶフォルダ自身でも、その下の
      // どこかに原稿があるフォルダでも開ける（下は左の階層をたどって行く）。
      // 最初に開く場所：前回そこにいたフォルダが残っていればそこ。無ければ episodes/、それも
      // 無ければ根（resolveEpisodesDir）。
      let root = makeRoot(v.name);
      let dir: string | null = null;
      const remembered = loadLastDir(v.name);
      if (remembered !== null) {
        try {
          const r = await revealDir(v, root, remembered);
          if (r.found) {
            dir = remembered;
            root = r.tree;
          }
        } catch {
          // 読めなかったら記憶は使わない（下の既定の開き方へ）
        }
      }
      if (dir === null) {
        // 根にも episodes/ にも原稿が無ければ、根を開く。サブフォルダがあればたどって探せるし、
        // 何も無ければ、これから書き始める人のフォルダ。断ると最初の一話が作れない
        dir = (await resolveEpisodesDir(v)) ?? "";
        root = (await revealDir(v, root, dir)).tree;
      }
      // 一覧は画面を切り替える前に読む。読めなかったら今の画面のまま（下の catch へ）
      const nextList = await loadEpisodeList(v, dir);
      // 次のフォルダを読むのを待つ間に打たれた分を書く。書けなければ替えない（今の画面のまま）
      if (pending.current) {
        window.clearTimeout(timer.current);
        await save();
        if (pending.current || conflict.current) return;
      }
      window.clearTimeout(timer.current);
      pending.current = null;
      conflict.current = false;
      loadedMark.current = null;
      lastDiskText.current = null;
      eol.current = "\n";
      nowOpen(v, dir, null);
      setVault(v);
      // 原稿が見つかって一覧まで読めてから覚える（間違えて選んだフォルダを覚えない）
      rememberVault(v);
      saveLastDir(v.name, dir);
      // 最近開いたフォルダの先頭へ。覚えた項目が「いま開いているもの」の目印になる
      void rememberRecent(v).then((id) => {
        setRecentId(id);
        return refreshRecents();
      });
      setTree(root);
      setEpisodesDir(dir);
      setList(nextList);
      // 話もフォルダも無いところを開いたら、最初の話を作る欄を出しておく
      setCreateDir(dir);
      setCreating(
        nextList.numbered.length + nextList.unnumbered.length === 0 &&
          (findNode(root, dir)?.children ?? []).length === 0
      );
      setOpenedNo((n) => n + 1);
      setNotice(null);
      setCurrent(null);
      loadText("");
      setPageInfo(null);
      setNote(undefined);
      setState("saved");
      setMessage(undefined);
      // 前回このフォルダで開いていた話が残っていれば、それを同じ場所で開く
      const last = loadLastOpened(v);
      const file = last !== null && last.dir === dir ? last.file : null;
      if (file !== null && [...nextList.numbered, ...nextList.unnumbered].some((f) => f.fileName === file)) {
        await readEpisode(v, dir, file, true);
      }
    } catch (e) {
      // 取り消しは失敗ではない
      if (e instanceof PickerCancelled) return;
      if (e instanceof RecentUnavailable) {
        // 記憶は引いてある。文面はそのまま見せ（前置きを付けない）、メニューと開始画面の一覧から外す。
        // 選び直しは ▾ の「別のフォルダを選ぶ…」・「フォルダを変える」・開始画面の「フォルダを選ぶ」から
        void refreshRecents();
        if (!keepCurrentOnFailure) setState("error");
        setMessage(e.message);
        return;
      }
      if (keepCurrentOnFailure) {
        setMessage(L(`フォルダは変えていません: ${describe(e)}`, `The folder was not changed: ${describe(e)}`));
        return;
      }
      setState("error");
      setMessage(describe(e));
    } finally {
      switching.current = false;
    }
  };


  const pick = () => openFolder(false);

  // デスクトップ版は、起動したら前回のフォルダを窓なしで開く（開始画面を飛ばす）。
  // 開けなければ（消えた・動かした・許可が切れた）開始画面のまま。ref で一度きりにする
  // （StrictMode は開発中に効果を二度走らせ、二度目が booting を先に落とすため）。
  useEffect(() => {
    if (!booting || bootStarted.current) return;
    bootStarted.current = true;
    const remembered = async () => {
      const v = await openRememberedVault();
      // 開けなかった合図。PickerCancelled は openFolder が黙って戻す（赤を出さない）
      if (v === null) throw new PickerCancelled();
      return v;
    };
    void openFolder(false, remembered).finally(() => setBooting(false));
  }, [booting]);

  // 窓の題。開いている話と、未保存かどうか（保存に失敗したままも未保存）を映す
  useEffect(() => {
    void applyWindowTitle(windowTitle(current, state === "dirty" || state === "error" || state === "conflict"));
  }, [current, state]);

  // 非同期の戻りが「いまの画面」に当たるかを確かめるための写し
  useEffect(() => {
    currentRef.current = current;
    folderRef.current = { vault, dir: episodesDir };
  });

  /**
   * 開いたあとにフォルダを替える。窓を出す前に今の原稿を書く。
   * source は「どうやって次のフォルダを得るか」。省くとダイアログで選ぶ。
   * 最近のフォルダを選んだときは openRecent を渡す——保存の番人は同じ道を通る。
   */
  const changeFolder = async (source?: () => Promise<Vault>) => {
    if (!vault || switching.current) return;
    // 黙って何もしないのが一番悪い（create と同じ）
    if (state === "saving") { setMessage(L("保存中です。終わってからもう一度押してください", "Saving. Please try again when it is done.")); return; }
    if (loading) { setMessage(L("読み込み中です。終わってからもう一度押してください", "Loading. Please try again when it is done.")); return; }
    // 替える前に今の話を保存する。訊かずに捨てるのは原稿の紛失そのもの。
    rememberPlace();
    window.clearTimeout(timer.current);
    await save();
    // 保存できていないなら窓を出さない。error と理由は出たまま残す。
    if (stillUnsaved()) return;
    await openFolder(true, source);
  };

  // 木の最新を非同期の戻りから読む用（更新が古い木を上書きしないように）
  const treeRef = useRef<TreeNode | null>(null);
  useEffect(() => {
    treeRef.current = tree;
  });

  /** 節を開く。子を読んでいなければ一段だけ読む。読めなければ理由を出して閉じたまま。 */
  const expandFolder = async (path: string) => {
    const v = vault;
    const node = treeRef.current ? findNode(treeRef.current, path) : null;
    if (!v || !node) return;
    try {
      const names = node.children === undefined ? await v.listDirs(path) : null;
      // 待つ間に別の原稿フォルダへ替わっていたら、古い結果を載せない
      if (folderRef.current.vault !== v) return;
      setTree((t) => (t ? toggleNode(names ? setChildren(t, path, names) : t, path, true) : t));
    } catch (e) {
      setMessage(L(`フォルダを読めません: ${describe(e)}`, `Could not read the folder: ${describe(e)}`));
    }
  };

  /** ▸ ▾ を押したとき。開いていれば閉じ、閉じていれば開く。 */
  const toggleFolder = (path: string) => {
    const node = tree ? findNode(tree, path) : null;
    if (!node) return;
    if (node.expanded) setTree((t) => (t ? toggleNode(t, path, false) : t));
    else void expandFolder(path);
  };

  /**
   * 開くフォルダを替える。**話を替えるのと同じ番人**を通す：今の話を先に保存し、
   * 保存できなければ移らない（訊かずに捨てるのは原稿の紛失そのもの）。
   * 一覧を読めてから画面を替える——読めなければ今の画面のまま。
   * 監視（vault.watch）は episodesDir を見ている効果が張り直す。
   */
  const goFolder = async (dir: string) => {
    if (!vault || switching.current) return;
    // 同じフォルダを押したときは話を閉じない。閉じていた節だけ開く
    if (dir === episodesDir) { void expandFolder(dir); return; }
    // 黙って何もしないのが一番悪い（create と同じ）
    if (state === "saving") { setMessage(L("保存中です。終わってからもう一度押してください", "Saving. Please try again when it is done.")); return; }
    if (loading) { setMessage(L("読み込み中です。終わってからもう一度押してください", "Loading. Please try again when it is done.")); return; }
    rememberPlace();
    window.clearTimeout(timer.current);
    await save();
    // 保存できていないなら移らない。error と理由は出たまま残す。
    if (stillUnsaved()) return;
    setNote(undefined);
    loadingRef.current = true;
    setLoading(true);
    try {
      const nextList = await loadEpisodeList(vault, dir);
      window.clearTimeout(timer.current);
      pending.current = null;
      conflict.current = false;
      loadedMark.current = null;
      lastDiskText.current = null;
      saveError.current = undefined;
      eol.current = "\n";
      nowOpen(vault, dir, null);
      setEpisodesDir(dir);
      setList(nextList);
      setCurrent(null);
      loadText("");
      setPageInfo(null);
      setState("saved");
      setMessage(undefined);
      saveLastDir(vault.name, dir);
      saveLastOpened(vault, dir, null);
      void expandFolder(dir);
    } catch (e) {
      setMessage(L(`フォルダを開けません: ${describe(e)}`, `Could not open the folder: ${describe(e)}`));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  /** 新しい作品のフォルダを作って開く。返すのは NameDialog の約束（null・理由・取り消しは ""）。 */
  const startWork = async (name: string): Promise<string | null> => {
    // 作ってから「保存中なので開けません」にならないよう、先に確かめる
    if (state === "saving" || loading) return L("保存か読み込みの途中です。もう一度押してください", "Still saving or loading. Please try again.");
    let made: Vault;
    try {
      made = await createWork(name);
    } catch (e) {
      return e instanceof PickerCancelled ? "" : describe(e);
    }
    const source = () => Promise.resolve(made);
    void (vault ? changeFolder(source) : openFolder(false, source));
    return null;
  };

  /** いまのフォルダの中に新しいフォルダを作り、そこへ移る。 */
  const createFolder = async (name: string): Promise<string | null> => {
    const v = vault;
    if (!v) return L("フォルダが開いていません", "No folder is open");
    const parent = episodesDir;
    const path = joinTreePath(parent, name);
    try {
      await v.createDir(path);
      const names = await v.listDirs(parent);
      setTree((t) => (t ? toggleNode(setChildren(t, parent, names), parent, true) : t));
    } catch (e) {
      return describe(e);
    }
    void goFolder(path);
    return null;
  };

  const nameDialog =
    naming === null ? null : (
      <NameDialog
        key={naming}
        title={naming === "work" ? L("新しい作品を始める", "Start a new work") : L("新しいフォルダを作る", "Create a new folder")}
        label={naming === "work" ? L("作品の名前（フォルダの名前になります）", "Title of the work (used as the folder name)") : L("フォルダの名前", "Folder name")}
        note={
          naming === "work"
            ? L("次に、置く場所を選びます。その中にこの名前のフォルダを作り、話を .txt か .md で保存していきます。", "Next, choose where to put it. A folder with this name is created there, and your chapters are saved in it as .txt or .md files.")
            : L(`「${episodesDir.split("/").pop() || vault?.name}」の中に作ります。章や部ごとに話を分けたいときに使います。`, `It is created inside “${episodesDir.split("/").pop() || vault?.name}”. Useful for grouping chapters by part.`)
        }
        submitLabel={naming === "work" ? L("場所を選んで作る", "Choose a location and create") : L("作る", "Create")}
        validate={(name) =>
          validateFolderName(
            name,
            naming === "folder" && tree ? (findNode(tree, episodesDir)?.children ?? []).map((c) => c.name) : []
          )
        }
        onSubmit={naming === "work" ? startWork : createFolder}
        onClose={() => setNaming(null)}
      />
    );

  const select = async (fileName: string) => {
    // 保存中は移らない。移ると、失敗したときの復元先が別のファイルになる。
    if (!vault || loading || state === "saving" || fileName === current) return;
    // 移る前に保存する。訊かずに捨てるのは原稿の紛失そのもの。
    rememberPlace();
    window.clearTimeout(timer.current);
    await save();
    // 保存できていないなら移らない。error と理由は出たまま残す。
    if (stillUnsaved()) return;
    await readEpisode(vault, episodesDir, fileName, false);
  };

  /**
   * 新しいファイルを作って開く。作って開けたら ok（フォームを閉じる合図）。
   * no が null なら話数なし（題.txt）。
   */
  const create = async (no: number | null, title: string, ext: ManuscriptExt): Promise<CreateResult> => {
    if (!vault) return { ok: false };
    // 黙って何もしないのが一番悪い。押したのに何も起きないと、作者は壊れたと思う。
    if (state === "saving") {
      return { ok: false, reason: L("保存中です。終わってからもう一度押してください", "Saving. Please try again when it is done.") };
    }
    if (loading) {
      return { ok: false, reason: L("読み込み中です。終わってからもう一度押してください", "Loading. Please try again when it is done.") };
    }
    // 開く前に今の話を保存する。訊かずに捨てるのは原稿の紛失そのもの。
    rememberPlace();
    window.clearTimeout(timer.current);
    await save();
    // 保存できていないなら移らない。error と理由は出たまま残す。
    if (stillUnsaved()) return { ok: false };
    setNote(undefined);
    loadingRef.current = true;
    setLoading(true);
    try {
      // **作る直前の一覧で確かめ直す。** 画面の一覧は開いた時点のもので、OneDrive の同期で
      // 他の端末の話が増えていることがある。古い一覧で通すと、同じ話数の別ファイルを作る。
      const fresh = await loadEpisodeList(vault, episodesDir);
      setList(fresh);
      const fileName = no === null ? plainFileName(title, ext) : newEpisodeFileName(no, title, ext, namingStyle(fresh));
      const invalid =
        no === null
          ? validatePlainFile(title, [...fresh.numbered, ...fresh.unnumbered].map((f) => f.fileName), ext)
          : validateNewEpisode(no, title, fresh);
      if (invalid !== null) return { ok: false, reason: invalid };

      // 改行は作る前の一覧から決める。空のファイルは detectEol で LF になってしまう
      const newEol = await eolForNewEpisode(vault, episodesDir, fresh);
      // 中身は空。既にあれば vault.create が断る（上書きしない）
      await vault.create(episodePath(episodesDir, fileName), "");

      // **作れたら必ず開く。** ここから先の失敗（一覧の読み直し）で開かずに戻ると、
      // フォームが残ったまま「作る」をもう一度押され、作ったばかりのファイルに当たる。
      let reloadError: unknown;
      try {
        setList(await loadEpisodeList(vault, episodesDir));
      } catch (e) {
        reloadError = e;
        // 読み直せなくても、いま作ったファイルは一覧に載せる（開く先が一覧に無くなる）
        const names = [...fresh.numbered, ...fresh.unnumbered].map((f) => f.fileName);
        setList(buildEpisodeList([...names, fileName]));
      }
      const mark = await markOf(episodePath(episodesDir, fileName));
      eol.current = newEol;
      loadedMark.current = mark;
      lastDiskText.current = ""; // 空で作った（vault.create に渡した本文）
      saveLastOpened(vault, episodesDir, fileName);
      conflict.current = false;
      // そのまま打ち始められるように、編集面を出してカーソルを置く
      setPreview(false);
      placeToRestore.current = { place: null, focus: true };
      nowOpen(vault, episodesDir, fileName);
      setCurrent(fileName);
      loadText("");
      // 保存の失敗ではないので、状態は saved のまま。読み直せなかったときだけ理由を見せる
      setState("saved");
      setMessage(
        reloadError === undefined
          ? undefined
          : L(`作りました。一覧は読み直せませんでした: ${describe(reloadError)}`, `Created, but the list could not be reloaded: ${describe(reloadError)}`)
      );
      return { ok: true };
    } catch (e) {
      // 理由は入力欄の下に出す。いま開いている話の保存の状態は変えない
      return { ok: false, reason: describe(e) };
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  /** 名前を変えたり消したりしてよいか。だめなら理由。開いている話なら、先に保存も済ませる。 */
  const readyToMove = async (fileName: string): Promise<string | null> => {
    if (state === "saving" || inflight.current) return L("保存中です。終わってからもう一度押してください", "Saving. Please try again when it is done.");
    if (loading) return L("読み込み中です。終わってからもう一度押してください", "Loading. Please try again when it is done.");
    if (fileName !== current) return null;
    rememberPlace();
    window.clearTimeout(timer.current);
    await save();
    return pending.current ? L("いまの本文を保存できないので、そのままにしました", "The current text could not be saved, so nothing was changed.") : null;
  };

  /** 一覧を読み直す。読めなければ、分かっている変化だけ反映する。 */
  const reloadList = async (fallback: (names: string[]) => string[]) => {
    if (!vault) return;
    try {
      setList(await loadEpisodeList(vault, episodesDir));
    } catch {
      setList((l) => buildEpisodeList(fallback([...l.numbered, ...l.unnumbered].map((f) => f.fileName))));
    }
  };

  const renameFile = async (fileName: string, next: string): Promise<string | null> => {
    if (!vault) return L("フォルダが開いていません", "No folder is open");
    const wait = await readyToMove(fileName);
    if (wait !== null) return wait;
    const from = episodePath(episodesDir, fileName);
    const to = episodePath(episodesDir, next);
    try {
      await vault.rename(from, to);
    } catch (e) {
      return describe(e);
    }
    moveFilePlace(vault, from, to);
    if (currentRef.current === fileName) {
      // 開いたまま、保存の行き先と目印を新しい名前に替える（元に戻す履歴も残る）
      currentRef.current = next;
      setCurrent(next);
      saveLastOpened(vault, episodesDir, next);
      // 名前を変える間に自動保存が前の名前へ書きに行っていたら、終わるのを待って新しい名前で書き直させる
      if (inflight.current) await inflight.current;
      if (pending.current?.path === from) {
        pending.current = { ...pending.current, path: to };
        if (!conflict.current) { setState("dirty"); setRearm((n) => n + 1); }
      }
      saveError.current = conflict.current ? saveError.current : undefined;
      setGone(null);
      const mark = await markOf(to);
      if (stillOpen(vault, to) && !inflight.current) loadedMark.current = mark;
    }
    const kept = await tryBackup(backups.move(vault, from, to));
    await reloadList((names) => names.map((n) => (n === fileName ? next : n)));
    setMessage(kept ? undefined : L("名前は変えましたが、控え（前の版）は前の名前のままです", "Renamed, but the backups (earlier versions) are still under the old name."));
    setNote(L("名前を変えました", "Renamed"));
    return null;
  };

  // 削除の確認を出している話。null なら出していない
  const [deleting, setDeleting] = useState<string | null>(null);
  const deleteFile = async () => {
    const fileName = deleting;
    setDeleting(null);
    if (!vault || fileName === null) return;
    const wait = await readyToMove(fileName);
    if (wait !== null) { setMessage(wait); return; }
    const path = episodePath(episodesDir, fileName);
    try {
      if (isTauri()) {
        // ごみ箱へ移すので、控えに失敗しても戻せる
        const body = await vault.read(path).catch(() => null);
        if (body !== null) await tryBackup(backups.keep(vault, path, body, "削除の前"));
      } else {
        // ブラウザ版は元に戻せない。控えが読めると確かめてから消す
        const refused = await guardPermanentDelete(backups, vault, path);
        if (refused !== null) { setMessage(`${fileName}: ${refused}`); return; }
      }
      await vault.remove(path);
    } catch (e) {
      setMessage(describe(e));
      return;
    }
    if (currentRef.current === fileName) {
      window.clearTimeout(timer.current);
      // 消すのを待つ間に打たれた分は、画面から消える前に控えへ
      const typed = pending.current;
      if (typed) void tryBackup(backups.keep(vault, path, applyEol(typed.text, typed.eol), "削除の前"));
      currentRef.current = null;
      pending.current = null;
      conflict.current = false;
      loadedMark.current = null;
      lastDiskText.current = null;
      setCurrent(null);
      loadText("");
      setPageInfo(null);
      setState("saved");
      saveLastOpened(vault, episodesDir, null);
    }
    await reloadList((names) => names.filter((n) => n !== fileName));
    setMessage(isTauri() ? L(`${fileName} をごみ箱に移しました`, `${fileName} was moved to the Recycle Bin`) : L(`${fileName} を削除しました`, `${fileName} was deleted`));
  };

  const chooseLineFixed = (fixed: boolean) => {
    setLineFixed(fixed);
    saveLineFixed(fixed);
  };

  // 投稿サイトを選んだら行幅も固定にする。可変のままだと幅が変わらず、選んでも何も起きない
  const chooseFormat = (id: string) => {
    setFormatId(id);
    if (formatOf(id, vertical).site && !lineFixed) chooseLineFixed(true);
  };

  const chooseSaveMode = (next: SaveMode) => {
    setSaveMode(next);
    saveSaveMode(next);
  };

  const chooseFont = (next: FontId) => {
    setFont(next);
    saveFont(next);
  };

  const chooseFontWeight = (next: FontWeightId) => {
    setFontWeight(next);
    saveFontWeight(next);
  };

  const chooseCollapseBlank = (collapse: boolean) => {
    setCollapseBlank(collapse);
    saveCollapseBlank(collapse);
  };

  const choosePageBreaks = (breaks: boolean) => {
    setPageBreaks(breaks);
    savePageBreaks(vertical, breaks);
  };

  // 書字方向を替えたら、その方向の記憶（無ければ既定）に切り替える。縦書きで区切っていても
  // 横書きは素の紙、という既定を、切り替えのたびに効かせるため
  const chooseVertical = (next: boolean) => {
    if (next === vertical) return;
    // 向きを替えても、見ていた行を出したままにする（スクロールの軸が替わり、放っておくと先頭へ飛ぶ）
    const ta = textareaRef.current;
    const seen = ta ? readEditorAnchor(ta) : null;
    if (ta && seen) placeToRestore.current = { place: { caret: ta.selectionStart, ...seen }, focus: false };
    setVertical(next);
    // 投稿サイトの幅は横書きだけ。縦書きにしたら「指定なし」に戻る
    setFormatId(formatOf(formatId, next).id);
    setPageBreaks(loadPageBreaks(next));
  };

  /** 編集面で打った字。戻る・進むの履歴に載せてから反映する。 */
  const typed = (next: string) => {
    const ta = textareaRef.current;
    const how = typing.current;
    typing.current = null;
    history.current.record(text, next, {
      before: how?.before,
      after: ta?.selectionStart ?? next.length,
      now: clock(),
      composition: how?.composition,
      alone: how === null || how.alone,
    });
    syncHistory();
    change(next);
  };

  /** 一括の書き換え。名前を付けて、履歴に一つとして載せる。 */
  const bulkEdit = (next: string, label: string, seen: ViewAnchor | null) => {
    const ta = textareaRef.current;
    const caret = ta?.selectionStart ?? 0;
    history.current.record(text, next, {
      before: [caret, ta?.selectionEnd ?? caret],
      after: clampCaret(caret, next.length),
      now: clock(),
      label,
      meta: seen ?? undefined,
    });
    syncHistory();
    change(next);
  };

  const change = (next: string) => {
    setText(next);
    if (!current) return;
    // 行き先は写しから取る：名前を変えた直後は、描き直すまで current が前の名前のまま
    const { vault: v, dir } = folderRef.current;
    if (v !== vault || dir !== episodesDir || currentRef.current === null) return;
    pending.current = { path: episodePath(dir, currentRef.current), text: next, eol: eol.current };
    setNote(undefined);
    // 衝突中に打っても衝突のまま：dirty に戻すと自動保存が動き出し、止めている意味がなくなる
    setState(conflict.current ? "conflict" : "dirty");
  };

  /**
   * 外で書き換えられた本文に差し替える。成功したら true。
   *
   * 目印（stat）は本文を読む**前**に取る：読む間にさらに書き換えられても、次の確認で
   * 「変わった」と分かる（後に取ると、読んでいない版の目印を覚えてしまう）。
   * 差し替える前に、読んでいる間に打たれていないかを見る——打たれていたら
   * 差し替えず衝突にする（打ったばかりの文字を黙って消さない）。
   * discard が true（衝突で「外の版を読み直す」を選んだ）のときだけ、未保存の本文を捨てる。
   */
  const reloadFromDisk = async (path: string, discard: boolean): Promise<boolean> => {
    if (!vault) return false;
    try {
      const mark = await markOf(path);
      const body = await vault.read(path);
      if (looksUndecodable(body)) {
        throw new VaultError(L("UTF-8 として読めません（文字コードが違う可能性）。このファイルは開きません", "This file cannot be read as UTF-8 (it may use another encoding), so it was not opened."), path);
      }
      // 待つ間に別の話・別のフォルダへ移っていたら、何もしない
      if (loadingRef.current || !stillOpen(vault, path)) return false;
      if (!discard && pending.current !== null) {
        enterConflict();
        return false;
      }
      // 画面にあった版（最後に読んだ・書いた中身）を控えに残す。外の版が古い・空でも戻せるように
      const before = lastDiskText.current;
      if (before !== null && before !== body) {
        void tryBackup(backups.keep(vault, path, before, "外で書き換えられる前"));
      }
      window.clearTimeout(timer.current);
      pending.current = null;
      conflict.current = false;
      broken.current = null;
      saveError.current = undefined;
      eol.current = detectEol(body);
      loadedMark.current = mark;
      lastDiskText.current = body;
      // 差し替えると textarea のキャレットは末尾へ飛ぶ。覚えておいて、描画のあとに戻す
      caretAfterReload.current = textareaRef.current?.selectionStart ?? null;
      loadText(body.replace(/\r\n/g, "\n"));
      setState("saved");
      setMessage(undefined);
      return true;
    } catch (e) {
      // 読めなかったら今の画面を変えない（本文は残す）。理由だけ出す（移ったあとなら、いまの話の理由ではない）
      if (stillOpen(vault, path)) setMessage(describe(e));
      return false;
    }
  };

  const togglePreview = () => {
    if (!preview) {
      const ta = textareaRef.current;
      setPreviewAnchor(ta ? readEditorAnchor(ta) : null);
      setPreview(true);
      return;
    }
    const box = previewBoxRef.current;
    const pitch = box ? measureLinePitch(box) : null;
    editorAnchor.current = box && pitch ? readPreviewAnchor(box, pitch) : null;
    setPreview(false);
  };

  // プレビューから戻った編集面を、プレビューで見ていた所に合わせる（描く前に）
  useLayoutEffect(() => {
    if (preview) return;
    const a = editorAnchor.current;
    const ta = textareaRef.current;
    if (!a || !ta) return;
    editorAnchor.current = null;
    applyEditorAnchor(ta, a);
  }, [preview]);

  /**
   * 編集面の「空行を詰める」（lib/compactBlankLines.ts）。**ファイルの空行を実際に消す。**
   *
   * 戻すのは「戻る」（Ctrl+Z。lib/editHistory.ts）。
   */
  /** いまの本文を控えに残す（一括で書き換える前）。 */
  const keepCurrent = (why: string) => {
    if (!vault || current === null) return;
    void tryBackup(backups.keep(vault, episodePath(episodesDir, current), applyEol(text, eol.current), why)).then((ok) => {
      if (!ok) setMessage(L("控え（前の版）を残せませんでした", "A backup (earlier version) could not be kept"));
    });
  };

  /** 「前の版」から戻す。いまの本文を控えに残してから、編集面の本文を差し替える（ふつうの編集と同じく保存される）。 */
  const restoreVersion = (next: string) => {
    setHistoryOpen(false);
    if (next === text) { setNote(L("いまの本文と同じ版です", "This version is the same as the current text")); return; }
    keepCurrent("前の版に戻す前");
    const ta = textareaRef.current;
    caretAfterReload.current = ta?.selectionStart ?? null;
    bulkEdit(next, L("前の版に戻す", "Restore earlier version"), ta ? readEditorAnchor(ta) : null);
    requestAnimationFrame(() => textareaRef.current?.focus());
    setNote(L("前の版に戻しました（「戻る」で取り消せます）", "Restored the earlier version (Undo takes it back)"));
  };
  const compactBlank = () => {
    const ta = textareaRef.current;
    if (!ta || preview || loading || current === null) return;
    const before = ta.value;
    const r = compactBlankLines(before);
    if (r.text === before) {
      setNote(L("詰める空行はありません", "There are no blank lines to remove"));
      return;
    }
    keepCurrent("空行を詰める前");
    const caret = lineColOf(before, ta.selectionStart);
    const seen = readEditorAnchor(ta);
    bulkEdit(r.text, L("空行を詰める", "Remove blank lines"), seen);
    // 差し替えるとカーソルが末尾へ飛ぶ。いた行（詰めたあとの番号）へ戻し、見ていた所を出し直す
    requestAnimationFrame(() => {
      const pos = offsetOf(r.text, r.lineMap[caret.line] ?? 0, caret.col);
      ta.focus();
      ta.setSelectionRange(pos, pos);
      if (seen) applyEditorAnchor(ta, { line: r.lineMap[seen.line] ?? 0, k: seen.k }, false);
    });
    const how = r.removed > 0 ? L(`空行を ${r.removed} 行詰めました`, `Removed ${count(r.removed, "blank line")}`) : L("空行を応募用の並びに直しました", "Rearranged blank lines for submission");
    setNote(L(`${how}（「戻る」で取り消せます）`, `${how} (Undo takes it back)`));
  };

  /** 戻る（-1）・進む（1）。動いた所を見せ、一括の操作なら前に見ていた所へ戻す。 */
  const travel = (step: -1 | 1) => {
    const ta = textareaRef.current;
    if (!ta || preview || loading || current === null) return;
    const r = step === -1 ? history.current.undo(ta.value) : history.current.redo(ta.value);
    syncHistory();
    if (!r) return;
    // キーの受け口は React の外なので、描き直しを先に済ませてから位置を戻す
    flushSync(() => change(r.text));
    // いったん焦点を外して戻すと、ブラウザがカーソルの見える所まで動かす
    ta.blur();
    ta.focus();
    ta.setSelectionRange(r.select[0], r.select[1]);
    ta.blur();
    ta.focus();
    if (step === -1 && r.edit.meta) applyEditorAnchor(ta, r.edit.meta, false);
    if (r.edit.label) setNote(L(`「${r.edit.label}」を${step === -1 ? "取り消しました" : "やり直しました"}`, `${step === -1 ? "Undid" : "Redid"} “${r.edit.label}”`));
  };
  /** 検索の帯を開く。本文で一行の中を選んでいれば、それを探す字にする。 */
  const openSearch = () => {
    if (current === null || loading) return;
    const ta = textareaRef.current;
    if (preview) togglePreview();
    if (ta) {
      const picked = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      if (picked !== "" && !picked.includes("\n")) setQuery(picked);
      if (!searchOpen || document.activeElement === ta) setSearchPos(ta.selectionStart);
    }
    setSearchOpen(true);
    setSearchTick((n) => n + 1);
  };

  const stepSearch = (step: 1 | -1) => {
    const i = stepMatch(matches.length, matchIndex, step);
    if (i !== -1) setSearchPos(matches[i]);
  };

  /** 閉じる。いまの一致を選んだ状態で本文に戻るので、そのまま書き直せる。 */
  const closeSearch = () => {
    setSearchOpen(false);
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus({ preventScroll: true });
    if (matchIndex !== -1) ta.setSelectionRange(matches[matchIndex], matches[matchIndex] + query.length);
  };

  /** いまの一致を一つ置き換え、次へ。textarea への打ち込みとして入れるので、本文の Ctrl+Z で戻せる。 */
  const replaceOne = () => {
    const ta = textareaRef.current;
    if (!ta || matchIndex === -1) return;
    const at = matches[matchIndex];
    const back = document.activeElement as HTMLElement | null;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(at, at + query.length);
    typing.current = { before: [at, at + query.length], alone: true };
    if (replacement === "") document.execCommand("delete");
    else document.execCommand("insertText", false, replacement);
    back?.focus({ preventScroll: true });
    setSearchPos(at + replacement.length);
  };

  const replaceEvery = () => {
    const ta = textareaRef.current;
    if (!ta || matches.length === 0) return;
    const before = ta.value;
    const after = replaceAll(before, query, replacement);
    if (after === before) { setNote(L("置き換える前と後が同じ字です", "The replacement is the same as the search text")); return; }
    keepCurrent("すべて置換の前");
    const caret = ta.selectionStart;
    const seen = readEditorAnchor(ta);
    bulkEdit(after, L("すべて置換", "Replace all"), seen);
    requestAnimationFrame(() => {
      ta.focus({ preventScroll: true });
      const at = clampCaret(caret, after.length);
      ta.setSelectionRange(at, at);
      if (seen) applyEditorAnchor(ta, seen, false);
    });
    setNote(L(`${matches.length} か所を置き換えました（「戻る」で取り消せます）`, `Replaced ${count(matches.length, "match", "matches")} (Undo takes it back)`));
  };

  // Ctrl+F・Ctrl+H で開き、F3・Shift+F3 で次・前へ。ブラウザの「ページ内を検索」は出さない
  // （画面に見えている字しか探せず、置換もできない）
  const searchKeys = useRef({ openSearch, stepSearch, searchOpen });
  useEffect(() => {
    searchKeys.current = { openSearch, stepSearch, searchOpen };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || document.querySelector("dialog[open]")) return;
      const k = searchKeys.current;
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if (ctrl && (e.key.toLowerCase() === "f" || e.key.toLowerCase() === "h")) {
        e.preventDefault();
        if (!e.repeat) k.openSearch();
      } else if (e.key === "F3" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        if (k.searchOpen) k.stepSearch(e.shiftKey ? -1 : 1);
        else k.openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ctrl+Z で戻る、Ctrl+Y・Ctrl+Shift+Z で進む。キーの受け口は一度だけ張り、最新の travel を
  // ref 越しに呼ぶ（Ctrl+S と同じ）。ブラウザ自身の履歴は使わせない——二つの履歴が混ざると、
  // 戻した本文と食い違う
  const travelRef = useRef(travel);
  useEffect(() => {
    travelRef.current = travel;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.activeElement !== textareaRef.current) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && !(key === "y" && !e.shiftKey)) return;
      // 変換中は日本語入力のもの
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      travelRef.current(key === "z" && !e.shiftKey ? -1 : 1);
    };
    const onBeforeInput = (e: InputEvent) => {
      const ta = textareaRef.current;
      if (!ta || e.target !== ta) return;
      // 右クリックの「元に戻す」
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        e.preventDefault();
        travelRef.current(e.inputType === "historyUndo" ? -1 : 1);
        return;
      }
      typing.current = {
        before: [ta.selectionStart, ta.selectionEnd],
        composition: e.isComposing || e.inputType === "insertCompositionText" ? compositionNo.current : undefined,
      };
    };
    const onCompositionStart = () => { compositionNo.current++; };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("beforeinput", onBeforeInput, true);
    window.addEventListener("compositionstart", onCompositionStart, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeinput", onBeforeInput, true);
      window.removeEventListener("compositionstart", onCompositionStart, true);
    };
  }, []);

  useLayoutEffect(() => {
    const pos = caretAfterReload.current;
    if (pos === null) return;
    caretAfterReload.current = null;
    const el = textareaRef.current;
    if (!el) return;
    const at = clampCaret(pos, el.value.length);
    el.setSelectionRange(at, at);
  }, [text]);

  /**
   * 開いている話が外で書き換えられていないかを見て、振り分ける
   * （決め方は lib/externalChange.ts。ここは状況を集めて、結果どおりに動かす）。
   * 保存の最中・読み込みの最中は見ない（自分の書き込みを外の変更と取り違える）。
   */
  const checkExternal = async () => {
    const path = currentRef.current === null ? null : episodePath(folderRef.current.dir, currentRef.current);
    if (!vault || path === null || checking.current) return;
    if (inflight.current || loadingRef.current || conflict.current || broken.current === path) return;
    const loaded = loadedMark.current;
    if (!loaded || loaded.path !== path) return;
    checking.current = true;
    try {
      const hasUnsavedEdits = pending.current !== null;
      const disk = await markOf(path);
      if (!disk) return; // 消えた・読めない。一覧の更新が「無くなりました」を出す
      // 目印が違うときだけ本文を読む（一致するなら読まない：通知は自分の保存でも来る）。
      // 目印は読む**前**に取ってある。読む間にさらに書き換えられても、次の確認で「変わった」と分かる
      let diskText: string | null = null;
      if (decideExternalChange({ loaded, disk, hasUnsavedEdits }) !== "none") {
        try {
          diskText = await vault.read(path);
        } catch {
          return; // 同期の最中などで読めない。次の契機に任せる
        }
      }
      // 待つ間に状況が動いていたら、この判定は古い。次の契機に任せる
      if (inflight.current || loadingRef.current || !stillOpen(vault, path)) return;
      if ((pending.current !== null) !== hasUnsavedEdits) return;
      if (loadedMark.current !== loaded) return;
      let verdict: ExternalChange = decideExternalChange({ loaded: loadedMark.current, disk, hasUnsavedEdits });
      if (verdict !== "none" && diskText !== null) {
        verdict = classifyDiskText({ diskText, lastDiskText: lastDiskText.current, hasUnsavedEdits });
        // 時刻だけ触られた（OneDrive など）：中身は同じなので、目印だけ新しくして静かに終える
        if (verdict === "none") loadedMark.current = disk;
      }
      if (verdict === "conflict") {
        enterConflict();
      } else if (verdict === "reload") {
        if (await reloadFromDisk(path, false)) setNote(externalReloadNote(new Date()));
      }
    } finally {
      checking.current = false;
    }
  };

  /**
   * 一覧を読み直す。いま開いている話が残っていれば開いたまま。
   * **消えていても本文は画面に残す**（改名・削除・同期の入れ替わりの途中かもしれない）。
   * 保存は write が「ファイルがありません」で断る——作らない契約なので、これでよい。
   * manual は 更新 ボタン：失敗を見せる。自動（通知・窓に戻ったとき）の失敗は黙る
   * （同期の最中に読めないことはある。次の契機でまた見に行く）。
   */
  const refreshList = async (manual: boolean) => {
    const v = vault;
    const dir = episodesDir;
    if (!v) return;
    try {
      const next = await loadEpisodeList(v, dir);
      // 待つ間にフォルダが替わっていたら、古い一覧を載せない
      if (folderRef.current.vault !== v || folderRef.current.dir !== dir) return;
      setList(next);
      const cur = currentRef.current;
      const exists = cur !== null && [...next.numbered, ...next.unnumbered].some((e) => e.fileName === cur);
      if (cur !== null && !exists) {
        // 衝突の理由の方が重い。上書きしない
        if (!conflict.current) setMessage(VANISHED_MESSAGE());
        setGone(episodePath(dir, cur));
        // 画面の本文は打たなければ未保存にならない。そのまま別の話へ移っても戻せるよう、控えに残す
        if (lastDiskText.current !== null) {
          void tryBackup(backups.keep(v, episodePath(dir, cur), lastDiskText.current, "フォルダから無くなった話"));
        }
      } else {
        setGone(null);
        setMessage((m) => (isVanishedMessage(m) ? undefined : m));
        if (manual) setNote(L(`一覧を更新しました（${new Date().toTimeString().slice(0, 5)}）`, `List refreshed (${new Date().toTimeString().slice(0, 5)})`));
      }
    } catch (e) {
      if (manual) setMessage(L(`一覧を更新できませんでした: ${describe(e)}`, `Could not refresh the list: ${describe(e)}`));
    }
  };

  /**
   * フォルダの階層の、開いている節を読み直す（外で足された・消されたフォルダを反映）。
   * 読む間に木が動いていたら（▸ を押した等）この結果は捨てる——古い木で上書きしない。次の契機で追いつく。
   */
  const refreshFolders = async (manual: boolean) => {
    const v = vault;
    const before = treeRef.current;
    if (!v || !before) return;
    try {
      const next = await refreshTree(v, before);
      if (folderRef.current.vault !== v || treeRef.current !== before) return;
      setTree(next);
    } catch (e) {
      if (manual) setMessage(L(`フォルダの階層を更新できませんでした: ${describe(e)}`, `Could not refresh the folder tree: ${describe(e)}`));
    }
  };

  /** 更新ボタン・通知・窓に戻ったとき。一覧・フォルダの階層・開いている話を見る。 */
  const refreshAll = async (manual: boolean) => {
    await refreshList(manual);
    await refreshFolders(manual);
    await checkExternal();
  };
  // 通知・focus のリスナーは一度だけ張るので、ref 経由で「いまの」関数を呼ぶ
  const refreshAllRef = useRef(refreshAll);
  useEffect(() => {
    refreshAllRef.current = refreshAll;
  });

  // フォルダの変化に追従する。
  //  - 通知（vault.watch。Tauri）：500 ms 落ち着いてから一度だけ。自分の保存でも来るが、
  //    目印が一致するので何も起きない。
  //  - 窓に戻ったとき（focus / visibilitychange）：ブラウザ版はこれしか無い。Tauri も保険として張る
  //    （通知が付けられない・取りこぼしたときに、窓に戻れば追いつく）。2 秒に一度まで。
  useEffect(() => {
    if (!vault) return;
    let disposed = false;
    let off: (() => void) | undefined;
    let debounce: number | undefined;
    let last = 0;
    const onChange = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => { void refreshAllRef.current(false); }, WATCH_DEBOUNCE_MS);
    };
    const onFocus = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - last < FOCUS_REFRESH_MIN_MS) return;
      last = now;
      void refreshAllRef.current(false);
    };
    if (vault.watch) {
      vault.watch(episodesDir, onChange).then(
        (stop) => { if (disposed) stop(); else off = stop; },
        () => { /* 見張れなくても使える。窓に戻ったときと 更新 ボタンで追いつく */ },
      );
    }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      disposed = true;
      window.clearTimeout(debounce);
      off?.();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [vault, episodesDir]);

  /** 衝突：外の版を読み直す。自分の未保存の本文は捨てる。 */
  const takeExternal = async () => {
    if (!current) return;
    if (!vault || inflight.current || loadingRef.current) return;
    // 捨てる本文が控えに残ったと分かってから読み直す。残せないまま差し替えると、戻す手が無くなる
    const kept = await tryBackup(backups.keep(vault, episodePath(episodesDir, current), applyEol(text, eol.current), "捨てた自分の版"));
    if (!kept) {
      setMessage(L("いまの本文を控えに残せなかったので、読み直しをやめました。先に「別の名前で保存…」で本文を逃がしてください", "Reloading was stopped because the current text could not be backed up. First keep your text with “Save under another name…”."));
      return;
    }
    if (await reloadFromDisk(episodePath(episodesDir, current), true)) {
      if (vault) void tryBackup(backups.clearDraft(vault, episodePath(episodesDir, current)));
      setNote(externalTakenNote(new Date()));
    }
  };

  /** 衝突：自分の版で上書き保存する。更新時刻の確認を、この一回だけ省く。 */
  const overwrite = async () => {
    window.clearTimeout(timer.current);
    if (await save({ force: true })) setNote(savedNote(new Date()));
  };

  /** 書き出す範囲ごとの題の初めの案。開いている話は先頭行（題らしければ）→ファイル名、全部はフォルダ名。 */
  const exportTitleFor = (scope: ExportScope): string => {
    if (scope === "current" && current !== null) {
      const f = parseEpisodeFileName(current);
      return guessTitle(text, f.title || current.replace(/\.[^.]+$/, ""));
    }
    return vault?.name ?? "";
  };

  /**
   * 応募用の .docx を作って保存する。原稿は読むだけ（書き込みは保存の窓で選んだ .docx だけ）。
   * 開いている話は画面の本文を使う——保存前の打ち込みも入る。
   */
  const exportDocx = async (req: ExportRequest): Promise<ExportOutcome> => {
    if (!vault) return { ok: false, message: L("フォルダが開いていません", "No folder is open") };
    try {
      let texts: string[];
      if (req.scope === "current") {
        if (current === null) return { ok: false, message: L("話を開いてください", "Please open a chapter") };
        texts = [text];
      } else {
        // 画面の一覧は古いことがある（OneDrive の同期など）。書き出す直前に読み直す
        const fresh = await loadEpisodeList(vault, episodesDir);
        const r = await readFolderTexts(vault, episodesDir, fresh, current === null ? null : { fileName: current, text });
        if (r.files.length === 0) return { ok: false, message: L("このフォルダに話数の付いた原稿がありません", "This folder has no numbered chapters") };
        texts = r.texts;
      }
      const out = exportManuscript(
        texts,
        { title: req.title, penName: req.penName.trim(), coverPage: req.coverPage, fullWidth: req.fullWidth },
        req.layout
      );
      const root = "rootPath" in vault && typeof vault.rootPath === "string" ? vault.rootPath : undefined;
      const where = await saveDocxFile(out.bytes, docxFileName(req.title), root);
      if (where === null) return { ok: false };
      const s = out.stats;
      setNote(L(`Word に書き出しました（${new Date().toTimeString().slice(0, 5)}）`, `Exported to Word (${new Date().toTimeString().slice(0, 5)})`));
      return {
        ok: true,
        message: L(`保存しました：${where}（本文 ${s.chars.toLocaleString()} 字・ルビ ${s.rubies.toLocaleString()} 個）`, `Saved: ${where} (${count(s.chars, "character")}, ${count(s.rubies, "ruby reading")})`),
        notes: out.notes,
      };
    } catch (e) {
      return { ok: false, message: L(`書き出せませんでした: ${describe(e)}`, `Could not export: ${describe(e)}`) };
    }
  };

  const isGone = current !== null && gone === episodePath(episodesDir, current);

  if (!vault && booting) {
    return (
      <div style={{ padding: 48, fontSize: "0.8125rem", color: "#57544d" }}>
        {L("前回のフォルダを開いています…", "Opening the last folder…")}
      </div>
    );
  }

  if (!vault) {
    return (
      <main style={{ padding: 48 }}>
        <h1 style={{ fontSize: "1.25rem", fontWeight: 500 }}>Leadsman</h1>
        <div style={{ fontSize: "0.8125rem" }}><LanguageSwitch /></div>
        <p style={{ fontSize: "0.8125rem", color: "#57544d" }}>
          {L("作品ごとに一つのフォルダを使い、話を .txt か .md で保存します。", "Each work lives in one folder, with its chapters saved as .txt or .md files.")}{isTauri() ? null : L(" Edge か Chrome で動きます。", " Works in Edge or Chrome.")}
        </p>
        <div className="start-actions">
          <button onClick={() => setNaming("work")}>
            <b>{L("新しい作品を始める", "Start a new work")}</b>
            {L("これから書くとき", "When you are about to write")}
          </button>
          <button onClick={pick}>
            <b>{L("フォルダを選ぶ", "Choose a folder")}</b>
            {L("原稿がすでにあるとき", "When you already have a manuscript")}
          </button>
        </div>
        {nameDialog}
        {recents.length > 0 ? (
          <div style={{ marginTop: 24 }}>
            <h2 style={{ fontSize: "0.75rem", fontWeight: 400, color: "#57544d", margin: "0 0 6px" }}>{L("最近開いたフォルダ", "Recent folders")}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
              {recents.map((r) => (
                <button
                  key={r.id}
                  title={r.title || undefined}
                  onClick={() => void openFolder(false, () => openRecent(r.id))}
                  style={{ fontSize: "0.8125rem", textAlign: "left" }}
                >
                  {recentText(r)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {message ? <p role="alert" style={{ color: "#a32d2d", fontSize: "0.8125rem" }}>{message}</p> : null}
        <NoticeBar notice={updateNotice} onClose={() => setUpdateNotice(null)} />
        <NoticeBar notice={notice} onClose={() => setNotice(null)} />
        <StartGuide />
      </main>
    );
  }

  return (
    <div
      style={{
        height: "100vh", boxSizing: "border-box", padding: 16,
        display: "flex", flexDirection: "column", gap: 10, background: "#faf9f7",
      }}
    >
      <header className="app-toolbar" aria-label={L("操作", "Actions")}>
        <span style={{ color: "#57544d" }}>{vault.name}</span>
        <RecentFolderMenu
          recents={recents}
          currentId={recentId}
          onChange={() => void changeFolder()}
          onChoose={(id) => void changeFolder(() => openRecent(id))}
          onNewWork={() => setNaming("work")}
          onOpen={() => void refreshRecents()}
        />
        <button onClick={openCreate} title={L("このフォルダに新しい話を作る（Ctrl+N）", "Create a new chapter in this folder (Ctrl+N)")}>{L("新規作成", "New")}</button>
        <button type="button" onClick={() => setExportOpen(true)} aria-haspopup="dialog" title={L("応募用の Word（.docx）を作って保存する", "Create a Word (.docx) file for submission")}>
          {L("Word に書き出す", "Export to Word")}
        </button>
        <span style={{ flex: 1 }} />
        {/*
          二択はスイッチ（components/ToggleSwitch.tsx）。押すたびに反対側へ切り替わり、
          両側の名前をいつも出して、いまの側につまみを載せる（2026-09-20 の取り違えの教訓）
        */}
        <ToggleSwitch label={L("向き", "Layout")} options={[L("縦書き", "Vertical"), L("横書き", "Horizontal")]} first={vertical} onToggle={() => chooseVertical(!vertical)} />
        {/* 「いま書いてほしい」ときの保存。自動保存のときも使える */}
        <button
          onClick={saveNow}
          disabled={!canSaveNow(state, current) || loading}
          title={L("いま保存する（Ctrl+S）", "Save now (Ctrl+S)")}
        >
          {L("保存", "Save")}
        </button>
        <button onClick={togglePreview} disabled={current === null && !preview}>{preview ? L("編集に戻る", "Back to editing") : L("プレビュー", "Preview")}</button>
        <select aria-label={L("判型", "Page format")} title={L("判型", "Page format")} value={formatId} onChange={(e) => chooseFormat(e.target.value)}>
          {formatsFor(vertical).map((f) => (
            <option key={f.id} value={f.id}>{f.label}</option>
          ))}
        </select>
        <span role="group" aria-label={L("編集のやり直し", "Undo and redo")} style={{ display: "inline-flex", gap: 2 }}>
          <button type="button" onClick={() => travel(-1)} disabled={!travelable.undo || preview || loading} title={L("一つ前に戻す（Ctrl+Z）", "Undo (Ctrl+Z)")}>
            <span aria-hidden>↶ </span>{L("戻る", "Undo")}
          </button>
          <button type="button" onClick={() => travel(1)} disabled={!travelable.redo || preview || loading} title={L("戻したものをやり直す（Ctrl+Y）", "Redo (Ctrl+Y)")}>
            <span aria-hidden>↷ </span>{L("進む", "Redo")}
          </button>
        </span>
        <button
          type="button"
          onClick={() => (searchOpen ? closeSearch() : openSearch())}
          disabled={loading || current === null}
          aria-expanded={searchOpen}
          title={L("この話の中を検索・置換する（Ctrl+F）", "Find and replace in this chapter (Ctrl+F)")}
        >
          {L("検索・置換", "Find / Replace")}
        </button>
        {/* プレビューの空行の見せ方は、見ている間だけ帯に出す（ファイルは変えない） */}
        {preview ? (
          <ToggleSwitch label={L("空行", "Blank lines")} options={[L("詰める", "Collapse"), L("そのまま", "Keep")]} first={collapseBlank} onToggle={() => chooseCollapseBlank(!collapseBlank)} />
        ) : null}
        <MoreMenu>
          {/* 文字の大きさ。帯を特大でも二段に収めるため箱へ（2026-12-29）。細かくは設定画面 */}
          <TextSizePicker uiScale={display.uiScale} onChoose={(p) => changeDisplay(withPreset(display, p))} />
          <ToggleSwitch label={L("行幅", "Line width")} options={[L("固定", "Fixed"), L("可変", "Fluid")]} first={lineFixed} onToggle={() => chooseLineFixed(!lineFixed)} />
          <ToggleSwitch label={L("ページ", "Pages")} options={[L("区切る", "Split"), L("つなげる", "Continuous")]} first={pageBreaks} onToggle={() => choosePageBreaks(!pageBreaks)} />
          <ToggleSwitch
            label={L("保存", "Saving")}
            options={[L("自動", "Auto"), L("手動", "Manual")]}
            first={saveMode === "auto"}
            onToggle={() => chooseSaveMode(saveMode === "auto" ? "manual" : "auto")}
          />
          <button type="button" onClick={() => setHistoryOpen(true)} disabled={loading || current === null} aria-haspopup="dialog">
            {L("前の版を見る・戻す", "View / restore earlier versions")}
          </button>
          <button
            type="button"
            onClick={compactBlank}
            disabled={loading || current === null || preview}
          >
            {L("応募用に空行を消す", "Remove blank lines for submission")}
          </button>
          <p>{L("空行を消すと、この話のファイルが変わります（「戻る」で取り消せます）。空行で間を取る Web 小説では押さないでください。", "Removing blank lines changes the file of this chapter (Undo takes it back). Do not use this for web fiction that uses blank lines for pacing.")}</p>
        </MoreMenu>
        <button type="button" onClick={() => setSettingsOpen(true)} aria-haspopup="dialog" title={L("文字の大きさ・行間・見やすさの設定", "Text size, line spacing, readability and language")}>
          {L("⚙ 設定", "⚙ Settings")}
        </button>
      </header>
      {searchOpen && current !== null && !preview ? (
        <SearchBar
          query={query}
          replacement={replacement}
          count={matches.length}
          current={matchIndex}
          focusTick={searchTick}
          onQuery={setQuery}
          onReplacement={setReplacement}
          onStep={stepSearch}
          onReplace={replaceOne}
          onReplaceAll={replaceEvery}
          onClose={closeSearch}
        />
      ) : null}
      <SettingsDialog
        open={settingsOpen}
        prefs={display}
        onChange={changeDisplay}
        font={font}
        fontWeight={fontWeight}
        onFont={chooseFont}
        onFontWeight={chooseFontWeight}
        onClose={() => setSettingsOpen(false)}
        backups={backups}
        backupTarget={vault && current !== null ? { vault, path: episodePath(episodesDir, current), label: current } : null}
      />
      {nameDialog}
      <DeleteDialog
        fileName={deleting}
        toTrash={isTauri()}
        onDelete={() => void deleteFile()}
        onClose={() => setDeleting(null)}
      />
      <HistoryDialog
        open={historyOpen}
        fileName={current}
        load={() => backups.list(vault, episodePath(episodesDir, current ?? ""))}
        read={(name) => backups.read(vault, episodePath(episodesDir, current ?? ""), name)}
        onRestore={restoreVersion}
        onClose={() => setHistoryOpen(false)}
      />
      <ExportDocxDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onExport={exportDocx}
        currentLabel={current}
        folderCount={list.numbered.length}
        titleFor={exportTitleFor}
      />

      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `${sidebarWidth}px 6px minmax(0,1fr)`, columnGap: 3 }}>
        <nav aria-label={L("フォルダと原稿", "Folders and chapters")} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
          <FolderTree
            tree={tree ?? makeRoot(vault.name)}
            current={episodesDir}
            onSelect={goFolder}
            onToggle={toggleFolder}
          />
          {/* フォルダを替えたら、作りかけの「新しい話」の入力は捨てる（別のフォルダの一覧で作ってしまわない） */}
          <EpisodeList
            key={`${openedNo}:${episodesDir}`}
            list={list}
            current={current}
            onSelect={select}
            onCreate={create}
            creating={creating}
            onCreatingChange={setCreating}
            focusTick={createFocusTick}
            onRefresh={() => { void refreshAll(true); }}
            onNewFolder={() => setNaming("folder")}
            onRename={renameFile}
            onSaveCopy={() => void saveCopy()}
          onDelete={setDeleting}
          />
        </nav>
        {/* 6px + 前後の余白 3px ずつ = 以前の列の間隔 12px のまま */}
        <SidebarSplitter
          width={sidebarWidth}
          onChange={setSidebarWidth}
          onCommit={saveSidebarWidth}
          onReset={() => { setSidebarWidth(SIDEBAR_DEFAULT_PX); saveSidebarWidth(SIDEBAR_DEFAULT_PX); }}
          restoreFocusRef={textareaRef}
        />
        <main aria-label={L("本文", "Text")} style={{ minHeight: 0 }}>
          {loading ? (
            // 読み込み中に打てると、読み終わった中身で上書きされて消える
            <div role="status" style={{ padding: 24, color: "#5f5c55", fontSize: "0.8125rem" }}>{L("読み込み中…", "Loading…")}</div>
          ) : current === null ? (
            // 話数を選ぶ前に打てると、その本文は保存の対象にならないまま消える
            <div style={{ padding: 24, color: "#5f5c55", fontSize: "0.8125rem" }}>
              {list.numbered.length + list.unnumbered.length > 0 ? (
                L("左の一覧から話を選んでください", "Choose a chapter from the list on the left")
              ) : (
                <>
                  <p style={{ margin: "0 0 0.75rem" }}>
                    {L("このフォルダにはまだ話がありません。左の欄で題を入れて「作る」を押すと、書き始められます。", "There are no chapters in this folder yet. Enter a title on the left and press “Create” to start writing.")}
                  </p>
                  {creating ? null : <button onClick={openCreate}>{L("最初の話を作る", "Create the first chapter")}</button>}
                </>
              )}
            </div>
          ) : preview ? (
            <Preview
              text={text}
              vertical={vertical}
              font={font}
              fontWeight={fontWeight}
              formatId={formatId}
              vault={vault}
              episodesDir={episodesDir}
              collapseBlank={collapseBlank}
              pageBreaks={pageBreaks}
              onPageInfo={setPageInfo}
              scrollerRef={previewBoxRef}
              initialAnchor={previewAnchor}
              basePx={format.site ? format.site.fontPx * display.uiScale : bodyPxOf(display)}
            />
          ) : (
            <Editor
              value={text}
              vertical={vertical}
              font={font}
              fontWeight={fontWeight}
              format={format}
              lineFixed={lineFixed}
              pageBreaks={pageBreaks}
              onPageInfo={setPageInfo}
              onChange={typed}
              textareaRef={textareaRef}
              fontPx={format.site ? format.site.fontPx * display.uiScale : bodyPxOf(display)}
              lineHeight={format.site?.lineHeight ?? display.lineHeight}
              search={searchOpen && query !== "" ? { starts: matches, length: query.length, current: matchIndex } : null}
            />
          )}
        </main>
      </div>

      <NoticeBar notice={updateNotice} onClose={() => setUpdateNotice(null)} />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <StatusBar
        path={current ? episodePath(episodesDir, current) : ""}
        charCount={countChars(text)}
        selectedCount={selectedCount}
        state={state}
        saveMode={saveMode}
        message={message ?? note}
        pages={!loading && current !== null && pageBreaks ? pageInfo : null}
        onReloadExternal={takeExternal}
        onOverwrite={overwrite}
        onRecreate={isGone ? recreate : undefined}
        onSaveCopy={isGone || state === "error" || state === "conflict" ? saveCopy : undefined}
      />
    </div>
  );
}
