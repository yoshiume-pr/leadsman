import { isTauri } from "./tauriVault";
import { L } from "./i18n";

/** 保存した先。label は画面に出す名前、ref は Vault.locate に渡す実体（パスかハンドル）。 */
export interface SavedFile {
  label: string;
  ref: unknown;
}

/**
 * 保存の窓を出し、選ばれた場所に書く。**原稿の書き込み（Vault）とは別の道**で、
 * 開いているフォルダが壊れていても使える。取り消されたら null。
 *
 * - デスクトップ版：dialog の save で選ばせ、fs の writeFile で書く。選ばれたファイルは dialog
 *   プラグインが fs のスコープに加える（plugins/dialog の commands.rs の save：`allow_file(&path)`。
 *   2.8.3 のソースで確認）。要る許可は `dialog:allow-save` と `fs:allow-write-file`。
 * - ブラウザ版：showSaveFilePicker があればそれで、無ければダウンロードとして渡す。
 */
export async function saveFileAs(
  bytes: Uint8Array,
  fileName: string,
  type: { description: string; mime: `${string}/${string}`; ext: string },
  dirHint?: string
): Promise<SavedFile | null> {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      defaultPath: dirHint ? `${dirHint.replace(/[\\/]+$/, "")}\\${fileName}` : fileName,
      filters: [{ name: type.description, extensions: [type.ext] }],
    });
    if (path === null) return null;
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    await writeFile(path, bytes);
    return { label: path, ref: path };
  }

  // ArrayBuffer に写す（SharedArrayBuffer 由来の型を Blob が嫌うため）
  const blob = new Blob([bytes.slice().buffer], { type: type.mime });
  if ("showSaveFilePicker" in window) {
    let handle: FileSystemFileHandle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: type.description, accept: { [type.mime]: [`.${type.ext}`] } }],
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return null;
      throw e;
    }
    const w = await handle.createWritable();
    await w.write(blob);
    await w.close();
    return { label: handle.name, ref: handle };
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { label: fileName, ref: null };
}

/** 本文の写しを .txt / .md として保存する。 */
export function saveTextCopy(text: string, fileName: string, dirHint?: string): Promise<SavedFile | null> {
  const ext = /\.md$/i.test(fileName) ? "md" : "txt";
  const mime = ext === "md" ? "text/markdown" : "text/plain";
  return saveFileAs(new TextEncoder().encode(text), fileName, { description: L("テキスト", "Text"), mime, ext }, dirHint);
}

/** 「第03話_波.txt」→「第03話_波_写し.txt」 */
export function copyNameOf(fileName: string): string {
  return fileName.replace(/(\.[^.]+)?$/, (ext) => L(`_写し${ext}`, `_copy${ext}`));
}
