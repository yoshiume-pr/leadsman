/**
 * （別の道具から写した。2026-09-19。
 *  写しであって共有ではない。こちらで自由に変えてよい。）
 */

/**
 * 小説投稿サイトのルビ記法を解釈する。GCSにもFirestoreにも触れない純粋関数。
 *
 * この作品の原稿は2つの書き方を混ぜて使っている（実測: パイプ付き556件・
 * パイプ無し51件）:
 *
 *   |糧秣《りょうまつ》   パイプで親文字の範囲を明示する。カタカナや記号にも振れる。
 *   熾《おこ》            パイプ無し。直前の**漢字の連なり**だけが親文字になる。
 *
 * プレビューを「本番と同じ見た目」にするために要る。記法のまま出すと、
 * 作者は投稿後の姿を確かめられない。
 *
 * カクヨムの傍点 `《《強調》》` もここで読む。括弧が同じ《》なので、ルビと別の
 * 場所で読むと「言葉《《だけ》》」の「言葉」に「《だけ」というルビが付く。
 */

export type RubySegment =
  | { text: string }
  | { base: string; ruby: string }
  | { emphasis: string };

/** パイプ付き: `|親《ルビ》` / `｜親《ルビ》`。親文字に《と｜は含めない。 */
const PIPED = /[|｜]([^|｜《》\n]+)《([^《》\n]+)》/;
/** パイプ無し: 直前の漢字の連なりが親文字。々〆ヶも漢字の並びとして扱う。 */
const BARE = /([一-龥々〆ヶ]+)《([^《》\n]+)》/;
// ルビの読みにも《を含めない。含めると、閉じが足りない「言葉《《だけ》」や
// 空の「言葉《《》》」が「《だけ」「《」というルビになって本文を食う。
// 読みに《が要る場面は無いので、壊れた記法は文字のまま残すほうを採る。

/** 傍点: `《《強調》》`。中身は改行と《》を含まない一字以上（空の《《》》は文字のまま）。 */
const EMPHASIS = /《《([^《》\n]+)》》/g;

/**
 * 傍点を先に切り出し、残った地の文だけをルビとして読む。
 *
 * 「先に現れるほうを採る」では足りない。漢字の直後の傍点（言葉《《だけ》》）は、
 * ルビの一致が「言」から始まるので傍点より手前にあり、ルビが勝ってしまう。
 */
export function parseRuby(text: string): RubySegment[] {
  const out: RubySegment[] = [];
  let last = 0;
  for (const m of text.matchAll(EMPHASIS)) {
    out.push(...parseRubyOnly(text.slice(last, m.index)));
    out.push({ emphasis: m[1] });
    last = m.index + m[0].length;
  }
  out.push(...parseRubyOnly(text.slice(last)));
  return out;
}

/** 傍点を含まない文字列から、ルビだけを読む。 */
function parseRubyOnly(text: string): RubySegment[] {
  const out: RubySegment[] = [];
  let rest = text;

  while (rest.length > 0) {
    const piped = PIPED.exec(rest);
    const bare = BARE.exec(rest);

    // どちらの記法も先に現れるほうを採る。パイプ付きを常に優先すると、
    // 手前にあるパイプ無しのルビを飛ばして本文を食う。
    const hit =
      piped && bare
        ? piped.index <= bare.index
          ? { m: piped, piped: true }
          : { m: bare, piped: false }
        : piped
          ? { m: piped, piped: true }
          : bare
            ? { m: bare, piped: false }
            : null;

    if (!hit) {
      out.push({ text: rest });
      break;
    }

    const { m } = hit;
    // パイプ記法の場合、マッチはパイプから始まるので前置きはその手前まで。
    const before = rest.slice(0, m.index);
    if (before) out.push({ text: before });
    out.push({ base: m[1], ruby: m[2] });
    rest = rest.slice(m.index + m[0].length);
  }

  return out;
}
