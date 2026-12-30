import { forgetLastFolder, loadLastFolder } from "./lastFolder";
import { createWork as createWorkBrowser, openVault as openVaultBrowser } from "./fsAccess";
import { createWorkTauri, isTauri, openVaultTauri, openVaultTauriAt } from "./tauriVault";
import type { Vault } from "./vault";

/**
 * フォルダを開く入口（画面はここだけを見る）。
 * Tauri の窓の中ならデスクトップ版、そうでなければ File System Access API（ブラウザ版）。
 *
 * **利用者の操作（ボタン）の中から呼ぶ。** 取り消されたら PickerCancelled を投げる
 * （失敗ではない。呼ぶ側は赤を出さずに黙って戻る）。
 */
export function openVault(): Promise<Vault> {
  return isTauri() ? openVaultTauri() : openVaultBrowser();
}

/** 新しい作品のフォルダを作って開く。openVault と同じく、ボタンの中から呼び、取り消しは PickerCancelled。 */
export function createWork(name: string): Promise<Vault> {
  return isTauri() ? createWorkTauri(name) : createWorkBrowser(name);
}

/** 起動時に前回のフォルダを自動で開く対象か（デスクトップ版で、記憶がある）。 */
export function hasRememberedFolder(): boolean {
  return isTauri() && loadLastFolder() !== null;
}

/**
 * 前回のフォルダを、窓を出さずに開く。デスクトップ版だけ。
 * 開けなければ null（消えた・動かした・許可が切れた）。そのときは記憶を捨てる——
 * 残すと、起動のたびに開けないフォルダを試す。
 */
export async function openRememberedVault(): Promise<Vault | null> {
  if (!isTauri()) return null;
  const path = loadLastFolder();
  if (path === null) return null;
  const vault = await openVaultTauriAt(path);
  if (vault === null) forgetLastFolder();
  return vault;
}
