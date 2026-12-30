import { useEffect, useState, type CSSProperties } from "react";
import type { Illustration } from "../lib/illustration";
import type { LocalImageCache, LocalImageResult } from "../lib/localImageCache";
import { LINE_HEIGHT } from "../lib/manuscriptStyle";
import type { PageFormat } from "../lib/pageFormat";
import { L, nativeText } from "../lib/i18n";

const MUTED = "#8a8880";

/** 判型なし（指定なし）のときの挿絵の幅。画面に対する割合で決めるしかない。 */
const FREE_PLATE_WIDTH = "70vw";

/**
 * 挿絵 1 枚ぶん。**本文の段の中に置く「1ページぶんの図版」。**
 *
 * 作者は「このまま組版に回せる見た目」を求めている。だから縦書きでは
 * 段と同じ高さ（= 1 行が伸びる長さ）いっぱいに取り、幅は 1 ページぶん
 * （行数 × 行の厚み）で切る。前後に 1 行ぶんの空きを置いて、独立したページに読ませる。
 *
 * **中身は horizontal-tb に戻す。** 縦書きの中で flex を使うと、row / column が
 * 指す向きが物理軸と入れ替わり、画像と見出しの並びが読みにくくなる。図版は
 * 文字ではなく絵なので、中だけ横書きにしても組みは変わらない。
 *
 * 画像が出ないとき（見つからない・オフライン・壊れている）は、点線の箱に
 * 原稿の行そのものと理由を出す。**描画から投げない**——挿絵が 1 枚欠けただけで
 * プレビュー全体が真っ白になると、作者は本文まで失ったように見える。
 */
export default function IllustrationFigure({
  illustration,
  rawLine,
  cache,
  vertical,
  format,
}: {
  illustration: Illustration;
  rawLine: string;
  cache: LocalImageCache;
  vertical: boolean;
  format: PageFormat;
}) {
  if (illustration.kind === "narou") {
    return (
      <Plate
        src={illustration.src}
        alt={L(`挿絵（なろう ${illustration.imageId}）`, `Illustration (Naro ${illustration.imageId})`)}
        rawLine={rawLine}
        failure={L("なろうの画像を読み込めません（オフライン、または削除された可能性）", "Could not load the image from Naro (you may be offline, or it may have been deleted)")}
        vertical={vertical}
        format={format}
      />
    );
  }
  return <LocalPlate illustration={illustration} rawLine={rawLine} cache={cache} vertical={vertical} format={format} />;
}

function LocalPlate({
  illustration,
  rawLine,
  cache,
  vertical,
  format,
}: {
  illustration: Extract<Illustration, { kind: "local" }>;
  rawLine: string;
  cache: LocalImageCache;
  vertical: boolean;
  format: PageFormat;
}) {
  // どの cache・どの path に対する結果かを一緒に持つ。持たないと、パスが変わった
  // 直後の描画で前の画像が一瞬出る（setState を effect の頭で呼ぶ必要も出る）。
  const [loaded, setLoaded] = useState<{
    cache: LocalImageCache;
    path: string;
    result: LocalImageResult;
  } | null>(null);
  const { path } = illustration;

  useEffect(() => {
    let cancelled = false;
    cache.load(path).then(
      (result) => {
        if (!cancelled) setLoaded({ cache, path, result });
      },
      // load は投げない作りだが、念のため。投げても画面は点線の箱で済ませる
      (e: unknown) => {
        if (!cancelled) {
          setLoaded({ cache, path, result: { ok: false, reason: L(`画像を読めません: ${String(e)}`, `Could not read the image: ${nativeText(String(e))}`) } });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [cache, path]);

  if (!loaded || loaded.cache !== cache || loaded.path !== path) {
    return <p style={{ ...baseText(vertical), margin: 0, color: MUTED }}>{L("挿絵を読み込み中…", "Loading illustration…")}</p>;
  }
  if (!loaded.result.ok) {
    return <Placeholder rawLine={rawLine} reason={loaded.result.reason} vertical={vertical} />;
  }
  return (
    <Plate
      src={loaded.result.url}
      alt={illustration.alt ?? ""}
      caption={illustration.alt}
      rawLine={rawLine}
      failure={L("画像を表示できません（形式が違うか、壊れています）", "Cannot show the image (wrong format or damaged)")}
      vertical={vertical}
      format={format}
    />
  );
}

function baseText(vertical: boolean): CSSProperties {
  // 縦書きの段の中でも読めるよう、読み込み中の一言は横書きにする
  return { writingMode: "horizontal-tb", fontSize: "0.8em", whiteSpace: "nowrap", ...(vertical ? { margin: `0 ${LINE_HEIGHT}em` } : {}) };
}

function Plate({
  src,
  alt,
  caption,
  rawLine,
  failure,
  vertical,
  format,
}: {
  src: string;
  alt: string;
  caption?: string;
  rawLine: string;
  failure: string;
  vertical: boolean;
  format: PageFormat;
}) {
  // 読み込みに失敗した src を覚える。src が変われば（別の画像なら）また試す
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return <Placeholder rawLine={rawLine} reason={failure} vertical={vertical} />;

  // 1 ページの幅。判型があれば 行数 × 行の厚み（本文の 1 ページと同じ幅）。
  // em は図版自身の文字サイズで解ける——Preview が本文に与えた文字サイズと同じ。
  const plateWidth = format.linesPerPage > 0 ? `${format.linesPerPage * LINE_HEIGHT}em` : FREE_PLATE_WIDTH;

  const figure: CSSProperties = vertical
    ? {
        writingMode: "horizontal-tb",
        // 縦書きの段では、行の進む向きは横。前後 1 行ぶんの空きもこの向き
        margin: `0 ${LINE_HEIGHT}em`,
        width: plateWidth,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }
    : {
        margin: `${LINE_HEIGHT}em 0`,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      };

  const img: CSSProperties = vertical
    ? // 残りの高さをすべて使い、はみ出す分は縮めて収める（contain）
      { flex: "1 1 0", minHeight: 0, width: "100%", objectFit: "contain" }
    : { display: "block", maxWidth: "100%", maxHeight: "80vh", objectFit: "contain" };

  return (
    <figure style={figure}>
      <img
        src={src}
        alt={alt}
        // 投稿サイトの画像は referer を付けずに取れることを確かめてある。
        // 付けると弾く配信元があるので、こちらの URL を相手に渡さない
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailedSrc(src)}
        style={img}
      />
      {caption ? (
        <figcaption style={{ flex: "none", margin: "0.5em 0 0", fontSize: "0.75em", lineHeight: 1.4, color: MUTED }}>
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

/** 画像が出せないとき。原稿の行そのものと理由を、点線の箱で見せる。 */
function Placeholder({ rawLine, reason, vertical }: { rawLine: string; reason: string; vertical: boolean }) {
  return (
    <figure
      data-testid="illustration-placeholder"
      style={{
        writingMode: "horizontal-tb",
        boxSizing: "border-box",
        margin: vertical ? `0 ${LINE_HEIGHT}em` : `${LINE_HEIGHT}em 0`,
        width: vertical ? "16em" : "100%",
        padding: "0.75em 1em",
        border: "1px dashed #c9c6bd",
        borderRadius: 4,
        color: MUTED,
        fontSize: "0.8em",
        lineHeight: 1.6,
        overflowWrap: "anywhere",
      }}
    >
      <div>{reason}</div>
      <div style={{ marginTop: "0.4em", opacity: 0.8 }}>{rawLine}</div>
    </figure>
  );
}
