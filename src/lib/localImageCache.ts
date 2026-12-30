import { localImageCandidates } from "./illustration";
import type { Vault } from "./vault";
import { L } from "./i18n";

/**
 * ローカルの挿絵を Vault から読んで、表示用の URL にする。
 *
 * **同じパスは一度しか読まない。** プレビューは本文が変わるたびに描き直されるが、
 * そのたびに画像を読み直すと、数MBの挿絵がチラつく。結果（Promise）をパスごとに
 * 持ち、再描画では同じ URL を返す。
 *
 * URL は Blob から作るので、**使い終わったら必ず revoke する**（dispose）。
 * dispose のあとも使える作りにしてある——React の StrictMode は開発中に
 * 「消して作り直す」を一度挟むので、使えなくなる作りだと画像が出ない。
 */

export type LocalImageResult =
  | { ok: true; url: string; found: string }
  | { ok: false; reason: string };

/** URL.createObjectURL / revokeObjectURL の差し替え口（テストと、載せ替えのため）。 */
export interface ObjectUrlApi {
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
}

export class LocalImageCache {
  private readonly vault: Vault;
  private readonly episodesDir: string;
  private readonly urls: ObjectUrlApi;
  private entries = new Map<string, Promise<LocalImageResult>>();
  private created = new Set<string>();
  /** dispose のたびに進める。古い世代で読み終わった URL を残さないための目印。 */
  private generation = 0;

  // 引数プロパティは使えない（erasableSyntaxOnly）
  constructor(vault: Vault, episodesDir: string, urls: ObjectUrlApi = URL) {
    this.vault = vault;
    this.episodesDir = episodesDir;
    this.urls = urls;
  }

  load(path: string): Promise<LocalImageResult> {
    const hit = this.entries.get(path);
    if (hit) return hit;
    const p = this.resolve(path, this.generation);
    this.entries.set(path, p);
    return p;
  }

  private async resolve(path: string, generation: number): Promise<LocalImageResult> {
    const candidates = localImageCandidates(path, this.episodesDir);
    if (candidates.length === 0) {
      return { ok: false, reason: L(`画像のパスが読めません: ${path}`, `Cannot read the image path: ${path}`) };
    }
    for (const candidate of candidates) {
      let blob: Blob;
      try {
        blob = await this.vault.readBlob(candidate);
      } catch {
        // 無い場所は次の候補へ。権限切れなどもここへ来るが、全部だめなら
        // 探した場所を並べて見せるので、作者は在処から確かめられる。
        continue;
      }
      // 読んでいる間に dispose された（作り直しが走った）なら、URL を作らない。
      // 作っても revoke する人がいない。
      if (generation !== this.generation) {
        return { ok: false, reason: L("読み込みを取り消しました", "Loading was cancelled") };
      }
      const url = this.urls.createObjectURL(blob);
      this.created.add(url);
      return { ok: true, url, found: candidate };
    }
    return {
      ok: false,
      reason:
        candidates.length === 1
          ? L(`画像が見つかりません: ${candidates[0]}`, `Image not found: ${candidates[0]}`)
          : L(`画像が見つかりません: ${candidates.join(" / ")}`, `Image not found: ${candidates.join(" / ")}`),
    };
  }

  /** 作った URL を全部 revoke し、覚えている結果を捨てる。以後の load は読み直す。 */
  dispose(): void {
    this.generation++;
    for (const url of this.created) this.urls.revokeObjectURL(url);
    this.created.clear();
    this.entries.clear();
  }
}
