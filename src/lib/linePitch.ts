/**
 * 編集面の**実際の行の送り**（px）を測る。ページの継ぎ目の周期に使う
 * （lib/pagePaper.ts の pageSeamStyle の注記）。
 *
 * 測り方：見えない鏡の要素に、編集面と同じ書体・行高・書字方向で N 行を並べ、
 * 行が積まれる向きの長さを N で割る。getBoundingClientRect は 1/64px の単位まで
 * 返すので、N = 1000 なら 1 行あたりの誤差は 0.00002px 未満。1 行ずつ測ると丸めに
 * 負ける。textarea 自身の scrollWidth は整数にしか丸められないので使わない。
 *
 * ブラウザのズームを変えると送りが変わる（拡大後の画素で丸められる）ので、
 * 画面の倍率（devicePixelRatio）も鍵に入れて測り直す。同じ鍵なら測り直さない。
 *
 * **書体が読み込み終わっていないうちは、測っても覚えない。** 同梱の書体（Fontsource）は
 * 字の範囲ごとに遅れて届く。届く前は代わりの書体で測ることになり、その値を書体の名前の鍵で
 * 覚えると、届いたあとも古い値を返し続けて継ぎ目が字にかかる。読み込み済みかは
 * document.fonts.check で見る。鍵には書体の名前と太さの両方を入れる。
 */
const PROBE_LINES = 1000;
/** 送りの測定に使う字。かなの全角 1 字（これを含む字の範囲が届いていれば測れる）。 */
const PROBE_CHAR = "あ";
const cache = new Map<string, number>();

/** 要素の書体・太さ・大きさを CSS の font 短縮形にする。document.fonts.load / check に渡す。 */
function fontShorthand(cs: CSSStyleDeclaration): string {
  return `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
}

/** 書体が読み込み済み（または読み込む必要が無い）か。調べられなければ済みとみなす。 */
function fontSettled(cs: CSSStyleDeclaration): boolean {
  try {
    return document.fonts.check(fontShorthand(cs), PROBE_CHAR);
  } catch {
    return true;
  }
}

/**
 * 要素の書体が使える状態になるまで待つ（かなの字の範囲を取りに行く）。
 * 書体を切り替えた直後に呼び、終わったら測り直す。失敗しても投げない——
 * 読めなければ代わりの書体で測るだけ。
 */
export async function loadElementFont(el: HTMLElement): Promise<void> {
  try {
    await document.fonts.load(fontShorthand(getComputedStyle(el)), PROBE_CHAR);
  } catch {
    // 待てなかった。次の loadingdone か resize で測り直される
  }
}

export function measureLinePitch(el: HTMLElement): number | null {
  try {
    const cs = getComputedStyle(el);
    const vertical = cs.writingMode.startsWith("vertical");
    const key = [
      cs.fontFamily, cs.fontWeight, cs.fontSize, cs.lineHeight, cs.writingMode, cs.letterSpacing,
      window.devicePixelRatio,
    ].join("|");
    const hit = cache.get(key);
    if (hit !== undefined) return hit;

    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;" +
      "margin:0;padding:0;border:0;white-space:pre;";
    probe.style.fontFamily = cs.fontFamily;
    probe.style.fontWeight = cs.fontWeight;
    probe.style.fontSize = cs.fontSize;
    probe.style.lineHeight = cs.lineHeight;
    probe.style.letterSpacing = cs.letterSpacing;
    probe.style.writingMode = cs.writingMode;
    probe.textContent = Array.from({ length: PROBE_LINES }, () => PROBE_CHAR).join("\n");
    document.body.appendChild(probe);
    const rect = probe.getBoundingClientRect();
    probe.remove();

    // 行が積まれる向き：縦書きは幅、横書きは高さ
    const pitch = (vertical ? rect.width : rect.height) / PROBE_LINES;
    if (!(pitch > 0)) return null;
    // 書体が届いていなければ覚えない（届いたら loadingdone で測り直す）
    if (fontSettled(cs)) cache.set(key, pitch);
    return pitch;
  } catch {
    // 測れなければ継ぎ目を出さない。編集は使える
    return null;
  }
}
