import { episodePath } from "./episodeList";

/**
 * 挿絵の行を読む。**単独の行だけ**を対象にする（行を trim したあと全体が記法のとき）。
 *
 * 原稿には挿絵が2通りの形で入る:
 *
 *   <i1261752|51376>
 *       投稿済み。なろうの挿絵タグ `<i{画像ID}|{ユーザID}>`。
 *   ［＃挿絵（第139話_1枚目_西部戦線広域図.jpg）入る］
 *       未投稿。青空文庫の注記の形。作者が選んだ書き方で、画像のファイル名が入る。
 *
 * **文中に混じった `<i>` は挿絵ではない**（地の文に山括弧が出ても画像にしない）。
 * 行全体が記法のときだけ拾う——部分一致にすると、本文の一部が黙って画像に化ける。
 */

export type Illustration =
  | {
      kind: "narou";
      imageId: string;
      userId: string;
      /** そのまま <img src> に使える URL。 */
      src: string;
    }
  | {
      kind: "local";
      /** 注記に書かれたパス（"、" の手前まで）。解決は localImageCandidates で行う。 */
      path: string;
      /** 注記の「」の中身など。無ければ undefined。 */
      alt?: string;
    };

/** 全角の数字を半角に直す。全角の記号に引きずられて入力された ID を救う。 */
function toHalfDigits(s: string): string {
  return s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

/**
 * なろうのタグ。山括弧・縦棒は全角混じりも許す（原稿をIMEで直した行が
 * 全角になっていても、投稿時に半角へ直せば通るものを「画像でない」と言わない）。
 */
const NAROU = /^[<＜]i([0-9０-９]+)[|｜]([0-9０-９]+)[>＞]$/;

/**
 * 青空文庫の挿絵注記。`［＃` と `（…）入る］` で挟まれた括弧の中が実体。
 * 括弧の手前（「西部戦線」の挿絵 など）は alt の手がかりに使う。
 * 括弧の中身には（）を含ませない——入れ子を許すと別の注記まで飲み込む。
 */
const AOZORA = /^［＃([^］（）]*)（([^（）］]*)）入る］$/;

/** 画像として扱う拡張子。これ以外の「入る」注記（例: ［＃（ママ）入る］）は挿絵にしない。 */
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|bmp|svg|avif)$/i;

export function narouImageUrl(userId: string, imageId: string): string {
  // 302 で本物の画像へ飛ぶ（referer 無しで通ることを確認済み）
  return `https://${userId}.mitemin.net/userpageimage/viewimage/icode/i${imageId}/`;
}

/**
 * 括弧の手前から alt を取る。「西部戦線」の挿絵 → 西部戦線。
 * 「挿絵」「図」だけのように中身が無いものは alt にしない（見出しにならない）。
 */
function altFromCaption(caption: string): string | undefined {
  const c = caption.trim();
  if (!c) return undefined;
  const quoted = /「([^」]+)」/.exec(c);
  const text = (quoted ? quoted[1] : c.replace(/の?(?:挿絵|図|写真|画像)$/, "")).trim();
  if (!text || /^(?:挿絵|図|写真|画像)$/.test(text)) return undefined;
  return text;
}

export function parseIllustrationLine(line: string): Illustration | null {
  const t = line.trim();
  if (!t) return null;

  const n = NAROU.exec(t);
  if (n) {
    const imageId = toHalfDigits(n[1]);
    const userId = toHalfDigits(n[2]);
    return { kind: "narou", imageId, userId, src: narouImageUrl(userId, imageId) };
  }

  const a = AOZORA.exec(t);
  if (a) {
    // 「パス、横640×縦480」の "、" 以降は大きさなどの付記。パスだけを使う
    const path = a[2].split("、")[0].trim().replace(/\\/g, "/");
    if (!path || !IMAGE_EXT.test(path)) return null;
    const alt = altFromCaption(a[1]);
    return alt === undefined ? { kind: "local", path } : { kind: "local", path, alt };
  }

  return null;
}

/**
 * ローカルの画像を探す場所を、探す順に返す。
 *
 * - "/" を含むパスは**原稿の根からの相対**。そこだけを見る（書いた通りの場所）。
 * - ファイル名だけなら: images/投稿用/ → images/ → 話数のフォルダ。
 *   作者の配置は episodes/ と images/投稿用/ が根の下に並ぶ形。
 *
 * 根の外へ出るパス（`..`）や絶対パスは候補にしない（空配列）。FSA は辿れないし、
 * 辿れる環境に載せ替えたときに原稿フォルダの外を読ませたくない。
 */
export function localImageCandidates(path: string, episodesDir: string): string[] {
  const p = path.trim().replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
  if (!p) return [];
  const parts = p.split("/");
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p) || parts.some((s) => s === ".." || s === "." || s === "")) return [];

  if (parts.length > 1) return [p];

  const out = [`images/投稿用/${p}`, `images/${p}`, episodePath(episodesDir, p)];
  return out.filter((c, i) => out.indexOf(c) === i);
}
