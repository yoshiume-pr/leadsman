import { describe, expect, it } from "vitest";
import { FakeVault } from "../vault";
import { buildEpisodeList } from "../episodeList";
import { buildDocx, docxParts, emphasisRuns, escapeXml, rubyRun, type DocxMeta } from "./build";
import { loadEpisodeList } from "../episodeList";
import { docxFileName, exportManuscript, guessTitle, readFolderTexts } from "./exportManuscript";
import { DEFAULT_DOCX_EXPORT_PREFS, loadDocxExportPrefs, parseDocxExportPrefs, saveDocxExportPrefs } from "./exportPref";
import { SUBARU_LAYOUT, pageGeometry, validateLayout } from "./layout";
import { countHalfWidth, dropLeadingTitle, joinManuscripts, manuscriptToParagraphs, toFullWidth } from "./manuscript";
import { crc32, makeStoredZip, readStoredZip } from "./zip";

// テストの文章はすべてここで作った短い文（どの作品の原稿でもない）

const META: DocxMeta = { title: "雨の駅", penName: "山田花子", coverPage: false, fullWidth: true };
const NOW = new Date("2026-12-20T03:04:05.678Z");

const paras = (text: string) => manuscriptToParagraphs(text).paras;

describe("manuscriptToParagraphs", () => {
  it("空行は詰める。CRLF も BOM も読む", () => {
    expect(paras("\uFEFF　雨が降る。\r\n\r\n\r\n　傘をさす。\r\n")).toEqual(["　雨が降る。", "　傘をさす。"]);
  });

  it("--- は空の段落 1 つ（前後の空行は詰める）", () => {
    expect(paras("　一。\n\n---\n\n　二。")).toEqual(["　一。", "", "　二。"]);
    // 全角のダッシュだけの行は本文
    expect(paras("　一。\n――――\n　二。")).toEqual(["　一。", "――――", "　二。"]);
  });

  it("# 題 は前に空行 1 つ（最初は除く）・頭に二字あけ", () => {
    expect(paras("# 第一章\n　朝。\n# 第二章\n　夜。")).toEqual([
      "　　第一章",
      "　朝。",
      "",
      "　　第二章",
      "　夜。",
    ]);
  });

  it("## 節番号 は前に空行 1 つ・後ろは詰める・二字あけ。見出しの直後と空行の後には足さない", () => {
    expect(paras("# 第一章\n## 一\n\n　朝。\n## 二\n\n　昼。\n---\n## 三\n　夜。")).toEqual([
      "　　第一章",
      "　　一",
      "　朝。",
      "",
      "　　二",
      "　昼。",
      "",
      "　　三",
      "　夜。",
    ]);
  });

  it("挿絵の行は落として数える", () => {
    const r = manuscriptToParagraphs("　一。\n<i123|456>\n［＃挿絵（駅.jpg）入る］\n　二。");
    expect(r.paras).toEqual(["　一。", "　二。"]);
    expect(r.stats.droppedIllustrations).toBe(2);
  });

  it("末尾の --- は残さない", () => {
    expect(paras("　一。\n---\n")).toEqual(["　一。"]);
  });
});

describe("joinManuscripts / dropLeadingTitle", () => {
  it("つなぎ目は ---。次が見出しで始まるなら何も挟まない", () => {
    expect(joinManuscripts(["　一。\r\n", "　二。", "\n# 章\n　三。", "  \n"])).toBe("　一。\n---\n　二。\n# 章\n　三。");
  });

  it("先頭行が題なら外す（# 付きも）。違えば触らない", () => {
    expect(dropLeadingTitle("雨の駅\n　一。", "雨の駅")).toBe("　一。");
    expect(dropLeadingTitle("\n# 雨の駅\n　一。", "雨の駅")).toBe("　一。");
    expect(dropLeadingTitle("　一。", "雨の駅")).toBe("　一。");
  });
});

describe("全角に直す", () => {
  it("半角の英数字・記号を全角に。空白はそのまま", () => {
    expect(toFullWidth("AI 2026!")).toBe("ＡＩ ２０２６！");
    expect(countHalfWidth("AI 2026!")).toBe(7);
  });
});

describe("layout", () => {
  it("すばるの版面：A4 横・40 字×30 行・11pt は公式テンプレートと同じ docGrid になる", () => {
    const g = pageGeometry(SUBARU_LAYOUT);
    expect(g.pageW).toBe(16838);
    expect(g.pageH).toBe(11906);
    expect(g.linePitch).toBe(447);
    expect(g.charSpace).toBe(-2970);
    expect(validateLayout(SUBARU_LAYOUT)).toBeNull();
  });

  it("入りきらない字数・行数は断る", () => {
    expect(validateLayout({ ...SUBARU_LAYOUT, chars: 80, fontPt: 20 })).toMatch(/入りません/);
    expect(validateLayout({ ...SUBARU_LAYOUT, lines: 80 })).toMatch(/入りません/);
    expect(validateLayout({ ...SUBARU_LAYOUT, chars: 40.5 })).toMatch(/整数/);
  });

  it("横組は字が横に並ぶ（縦置き A4 の 20 字×20 行）", () => {
    const g = pageGeometry({ ...SUBARU_LAYOUT, landscape: false, vertical: false, chars: 20, lines: 20 });
    expect(g.pageW).toBe(11906);
    expect(g.linePitch).toBe(Math.floor((16838 - 1985 - 1701) / 20));
  });
});

describe("docx の部品", () => {
  const parts = (text: string, meta: Partial<DocxMeta> = {}) =>
    docxParts(paras(text), { ...META, ...meta }, SUBARU_LAYOUT, NOW).parts;

  it("|漢字《よみ》 は w:ruby になる（11pt で hps 11・hpsRaise 20・hpsBaseText 22）", () => {
    const doc = parts("　|雨傘《あまがさ》と駅《えき》。")["word/document.xml"];
    expect(doc).toContain(
      '<w:r><w:ruby><w:rubyPr><w:rubyAlign w:val="center"/><w:hps w:val="11"/><w:hpsRaise w:val="20"/>' +
        '<w:hpsBaseText w:val="22"/><w:lid w:val="ja-JP"/></w:rubyPr>' +
        '<w:rt><w:r><w:rPr><w:sz w:val="11"/><w:szCs w:val="11"/></w:rPr><w:t>あまがさ</w:t></w:r></w:rt>' +
        "<w:rubyBase><w:r><w:t>雨傘</w:t></w:r></w:rubyBase></w:ruby></w:r>"
    );
    expect(doc).toContain("<w:t>駅</w:t>");
    expect(doc).not.toContain("《");
    expect(doc).not.toContain("|");
  });

  it("《《傍点》》 は w:em（傍点）の run になる。漢字の直後でもルビにしない", () => {
    const doc = parts("　彼は言葉《《だけ》》を。")["word/document.xml"];
    expect(doc).toContain(
      '<w:p><w:r><w:t xml:space="preserve">　彼は言葉</w:t></w:r>' +
        '<w:r><w:rPr><w:em w:val="comma"/></w:rPr><w:t xml:space="preserve">だけ</w:t></w:r>' +
        '<w:r><w:t xml:space="preserve">を。</w:t></w:r></w:p>'
    );
    expect(doc).not.toContain("w:ruby");
    expect(doc).not.toContain("《");
    expect(doc).not.toContain("》");
  });

  it("ルビと傍点が同じ段落にあれば、両方出る", () => {
    const doc = parts("　|雨傘《あまがさ》を《《忘れた》》。")["word/document.xml"];
    expect(doc).toContain("<w:rubyBase><w:r><w:t>雨傘</w:t></w:r></w:rubyBase>");
    expect(doc).toContain('<w:r><w:rPr><w:em w:val="comma"/></w:rPr><w:t xml:space="preserve">忘れた</w:t></w:r>');
    expect(doc).not.toContain("《");
  });

  it("傍点の中身も全角に直し（切れば そのまま）、XML の特殊文字を逃がし、字数に数える", () => {
    expect(parts("　《《A&B》》")["word/document.xml"]).toContain(
      '<w:rPr><w:em w:val="comma"/></w:rPr><w:t xml:space="preserve">Ａ＆Ｂ</w:t>'
    );
    expect(parts("　《《A&B》》", { fullWidth: false })["word/document.xml"]).toContain(
      '<w:rPr><w:em w:val="comma"/></w:rPr><w:t xml:space="preserve">A&amp;B</w:t>'
    );
    // 「（全角の空白）彼は」3 字＋「だけ」2 字。記法の括弧は数えない
    const { stats } = docxParts(paras("　彼は《《だけ》》"), META, SUBARU_LAYOUT, NOW);
    expect(stats.chars).toBe(5);
    expect(stats.rubies).toBe(0);
    expect(docxParts(paras("　《《A1》》"), META, SUBARU_LAYOUT, NOW).stats.halfWidth).toBe(2);
  });

  it("閉じていない《《と空の《《》》は、文字のまま出る", () => {
    const doc = parts("　言葉《《だけ。\n　空《《》》。")["word/document.xml"];
    expect(doc).toContain('<w:t xml:space="preserve">　言葉《《だけ。</w:t>');
    expect(doc).toContain('<w:t xml:space="preserve">　空《《》》。</w:t>');
    expect(doc).not.toContain("w:em");
    expect(doc).not.toContain("w:ruby");
  });

  it("傍点の rPr は run の先頭（w:t より前）にあり、w:em だけを持つ", () => {
    expect(emphasisRuns("だけ")).toBe('<w:r><w:rPr><w:em w:val="comma"/></w:rPr><w:t xml:space="preserve">だけ</w:t></w:r>');
  });

  it("空の段落は <w:p/>", () => {
    expect(parts("　一。\n---\n　二。")["word/document.xml"]).toContain(
      '<w:p><w:r><w:t xml:space="preserve">　一。</w:t></w:r></w:p><w:p/><w:p><w:r><w:t xml:space="preserve">　二。</w:t></w:r></w:p>'
    );
  });

  it("版面：縦組・A4 横・40×30 の docGrid", () => {
    const doc = parts("　一。")["word/document.xml"];
    expect(doc).toContain('<w:textDirection w:val="tbRl"/>');
    expect(doc).toContain('<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>');
    expect(doc).toContain('<w:docGrid w:type="linesAndChars" w:linePitch="447" w:charSpace="-2970"/>');
    expect(doc).toContain('<w:footerReference w:type="default" r:id="rIdFooter1"/>');
    expect(parts("　一。")["word/styles.xml"]).toContain('<w:sz w:val="22"/>');
    expect(parts("　一。")["word/styles.xml"]).toContain('w:eastAsia="ＭＳ 明朝"');
  });

  it("ページ番号：フッターの真ん中に PAGE フィールド。rels と Content_Types がつながっている", () => {
    const p = parts("　一。");
    expect(p["word/footer1.xml"]).toContain('<w:jc w:val="center"/>');
    expect(p["word/footer1.xml"]).toContain("<w:instrText xml:space=\"preserve\"> PAGE </w:instrText>");
    expect(p["word/_rels/document.xml.rels"]).toContain('Id="rIdFooter1"');
    expect(p["word/_rels/document.xml.rels"]).toContain('Target="footer1.xml"');
    expect(p["[Content_Types].xml"]).toContain('PartName="/word/footer1.xml"');
  });

  it("core.xml の作成者・最終更新者は筆名。日時は秒まで", () => {
    const core = parts("　一。")["docProps/core.xml"];
    expect(core).toContain("<dc:creator>山田花子</dc:creator>");
    expect(core).toContain("<cp:lastModifiedBy>山田花子</cp:lastModifiedBy>");
    expect(core).toContain("<dc:title>雨の駅</dc:title>");
    expect(core).toContain(">2026-12-20T03:04:05Z<");
  });

  it("表紙：題と筆名、本文の最初の段落で改ページ", () => {
    const doc = parts("　一。\n　二。", { coverPage: true })["word/document.xml"];
    expect(doc).toContain('<w:t xml:space="preserve">　　雨の駅</w:t>');
    expect(doc).toContain('<w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">山田花子</w:t></w:r></w:p>');
    expect(doc).toContain('<w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t xml:space="preserve">　一。</w:t></w:r></w:p>');
    expect(doc.match(/pageBreakBefore/g)).toHaveLength(1);
    expect(parts("　一。")["word/document.xml"]).not.toContain("pageBreakBefore");
  });

  it("半角は全角に直す（切れば そのまま）。XML の特殊文字は逃がす", () => {
    expect(parts("　AとB&C")["word/document.xml"]).toContain("　ＡとＢ＆Ｃ");
    expect(parts("　A<B&C", { fullWidth: false })["word/document.xml"]).toContain("　A&lt;B&amp;C");
    expect(escapeXml('a"\x01b')).toBe("a&quot;b");
  });

  it("ルビは文字の大きさに比例する（10.5pt）", () => {
    expect(rubyRun("駅", "えき", 10.5)).toContain('<w:hps w:val="11"/><w:hpsRaise w:val="19"/><w:hpsBaseText w:val="21"/>');
  });
});

describe("zip", () => {
  it("書いた zip を読み戻せる（UTF-8 の名前・CRC）", () => {
    const enc = new TextEncoder();
    const z = makeStoredZip([
      { name: "a.xml", data: enc.encode("<a/>") },
      { name: "日本語/b.txt", data: enc.encode("雨") },
    ]);
    const m = readStoredZip(z);
    expect(new TextDecoder().decode(m.get("a.xml"))).toBe("<a/>");
    expect(new TextDecoder().decode(m.get("日本語/b.txt"))).toBe("雨");
  });

  it("crc32 の既知の値", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("buildDocx の中身は docxParts と同じ部品", () => {
    const { bytes, stats } = buildDocx(paras("　|雨《あめ》。\n---\n　B。"), META, SUBARU_LAYOUT, NOW);
    const m = readStoredZip(bytes);
    expect([...m.keys()][0]).toBe("[Content_Types].xml");
    expect([...m.keys()].sort()).toEqual(
      [
        "[Content_Types].xml",
        "_rels/.rels",
        "docProps/core.xml",
        "word/_rels/document.xml.rels",
        "word/document.xml",
        "word/footer1.xml",
        "word/settings.xml",
        "word/styles.xml",
      ].sort()
    );
    expect(stats).toEqual({ paragraphs: 3, chars: 6, rubies: 1, halfWidth: 1 });
  });
});

describe("exportManuscript", () => {
  it("表紙ありなら原稿の頭の題を外し、知らせることを返す", () => {
    const r = exportManuscript(["雨の駅\n　ABC。\n<i1|2>"], { ...META, coverPage: true }, SUBARU_LAYOUT, NOW);
    const doc = new TextDecoder().decode(readStoredZip(r.bytes).get("word/document.xml"));
    expect(doc.match(/雨の駅/g)).toHaveLength(1);
    expect(r.notes).toEqual(["半角の英数字・記号 3 字を全角に直しました", "挿絵の行 1 行は入れていません"]);
  });

  it("本文が無い・版面が変なら断る", () => {
    expect(() => exportManuscript(["\n\n"], META, SUBARU_LAYOUT)).toThrow("書き出す本文がありません");
    expect(() => exportManuscript(["　一。"], META, { ...SUBARU_LAYOUT, chars: 3 })).toThrow(/字数/);
  });

  it("フォルダ：話数の順に読み、開いている話は画面の本文を使う。話数なしは入れない", async () => {
    const v = new FakeVault({
      "ep/第2話_b.txt": "　二。",
      "ep/第1話_a.txt": "　一（古い）。",
      "ep/解説.txt": "　解説。",
    });
    const list = buildEpisodeList(await v.list("ep"));
    const r = await readFolderTexts(v, "ep", list, { fileName: "第1話_a.txt", text: "　一（新しい）。" });
    expect(r.files).toEqual(["第1話_a.txt", "第2話_b.txt"]);
    expect(r.texts).toEqual(["　一（新しい）。", "　二。"]);
  });

  it("文字コードの違う話が混ざっていたら、化けたまま書き出さずに断る", async () => {
    const v = new FakeVault({ "ep/第1話_a.txt": new Uint8Array([0x8a, 0x43]) });
    const list = await loadEpisodeList(v, "ep");
    await expect(readFolderTexts(v, "ep", list, null)).rejects.toThrow("第1話_a.txt は文字コード");
  });

  it("ファイル名に使えない字は全角に", () => {
    expect(docxFileName("雨/駅?")).toBe("雨／駅？.docx");
    expect(docxFileName("  ")).toBe("原稿.docx");
  });
});

describe("guessTitle", () => {
  it("先頭行が短く字下げが無ければ題とみる", () => {
    expect(guessTitle("雨の駅\r\n　一。", "ファイル")).toBe("雨の駅");
    expect(guessTitle("# 雨の駅\n　一。", "ファイル")).toBe("雨の駅");
    expect(guessTitle("　雨が降る。", "ファイル")).toBe("ファイル");
    expect(guessTitle("「行こう」", "ファイル")).toBe("ファイル");
    expect(guessTitle("## 一\n　一。", "ファイル")).toBe("ファイル");
    expect(guessTitle("", "ファイル")).toBe("ファイル");
  });
});

describe("exportPref", () => {
  it("壊れた値・範囲外は既定に倒す", () => {
    expect(parseDocxExportPrefs("{bad")).toEqual(DEFAULT_DOCX_EXPORT_PREFS);
    const p = parseDocxExportPrefs(JSON.stringify({ penName: "花子", scope: "folder", layout: { chars: 999, lines: 20, paper: "B5", fontPt: 10.5 } }));
    expect(p.penName).toBe("花子");
    expect(p.scope).toBe("folder");
    expect(p.layout).toEqual({ ...SUBARU_LAYOUT, chars: 40, lines: 20, paper: "B5", fontPt: 10.5 });
  });

  it("書いて読み戻せる", () => {
    const m = new Map<string, string>();
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const prefs = { ...DEFAULT_DOCX_EXPORT_PREFS, penName: "花子", coverPage: false };
    saveDocxExportPrefs(prefs, st);
    expect(loadDocxExportPrefs(st)).toEqual(prefs);
  });
});
