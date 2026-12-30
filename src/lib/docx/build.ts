import { parseRuby } from "../ruby";
import { BODY_FONT, MARGINS, pageGeometry, type DocxLayout } from "./layout";
import { countHalfWidth, toFullWidth, type Paragraphs } from "./manuscript";
import { makeStoredZip } from "./zip";

/**
 * 段落の並びから .docx（Office Open XML）を組み立てる。Word は使わない。
 *
 * 部品は最小限：[Content_Types].xml・_rels/.rels・docProps/core.xml・
 * word/document.xml・word/styles.xml・word/settings.xml・word/footer1.xml・
 * word/_rels/document.xml.rels。テーマ・フォント表・app.xml は無くても Word は開く。
 *
 * **文書のプロパティ（core.xml）の作成者・最終更新者は筆名にする。** PC のユーザー名は
 * どこにも入れない（このコードはそもそも知らない）。
 */

export interface DocxMeta {
  /** 作品の題（表紙と core.xml の title）。 */
  title: string;
  /** 筆名（表紙と core.xml の creator / lastModifiedBy）。 */
  penName: string;
  /** 1 ページ目に題と筆名だけの表紙を入れる。 */
  coverPage: boolean;
  /** 半角の英数字・記号を全角に直す（縦組で横に寝るのを防ぐ）。 */
  fullWidth: boolean;
}

export interface DocxStats {
  /** 本文の段落の数（空の段落を含む。表紙は含まない）。 */
  paragraphs: number;
  /** 本文の字数（ルビの読みは数えない。表紙は含まない）。 */
  chars: number;
  /** ルビの数。 */
  rubies: number;
  /** 本文にあった半角の英数字・記号の数（fullWidth なら全角に直した数）。 */
  halfWidth: number;
}

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

/** XML に書けない制御文字（タブ・改行以外）は落とす。Word は壊れたファイルとして断る。 */
export function escapeXml(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 地の文の run。タブは w:tab にする。rPr は run の書式（傍点で使う）。 */
function textRuns(s: string, rPr = ""): string {
  const props = rPr ? `<w:rPr>${rPr}</w:rPr>` : "";
  return s
    .split("\t")
    .map(
      (part, i) =>
        (i > 0 ? "<w:r><w:tab/></w:r>" : "") +
        (part ? `<w:r>${props}<w:t xml:space="preserve">${escapeXml(part)}</w:t></w:r>` : "")
    )
    .join("");
}

/**
 * 傍点（カクヨムの《《…》》）の run。Word の「傍点」（w:em）で出す。形は comma＝ゴマ点（プレビューの sesame と同じ。dot は黒丸）。
 *
 * rPr の中の要素はスキーマ（CT_RPr）の順に並べないと、厳密な読み手に断られる。
 * w:em は w:vertAlign の後・w:lang の前。今は w:em しか入れないが、ここに書式を
 * 足すときはこの順を守る（w:sz・w:szCs は w:em より前）。
 */
export function emphasisRuns(s: string): string {
  return textRuns(s, '<w:em w:val="comma"/>');
}

/**
 * ルビの run。値は応募用の原稿づくりで確かめたもの（11pt 本文で hps 11・hpsRaise 20・hpsBaseText 22・
 * 中央揃え）を、文字の大きさに比例させたもの。
 */
export function rubyRun(base: string, reading: string, fontPt: number): string {
  const baseHps = Math.round(fontPt * 2);
  const hps = Math.round(fontPt);
  const raise = Math.round((baseHps * 20) / 22);
  return (
    "<w:r><w:ruby><w:rubyPr>" +
    `<w:rubyAlign w:val="center"/><w:hps w:val="${hps}"/><w:hpsRaise w:val="${raise}"/>` +
    `<w:hpsBaseText w:val="${baseHps}"/><w:lid w:val="ja-JP"/></w:rubyPr>` +
    `<w:rt><w:r><w:rPr><w:sz w:val="${hps}"/><w:szCs w:val="${hps}"/></w:rPr><w:t>${escapeXml(reading)}</w:t></w:r></w:rt>` +
    `<w:rubyBase><w:r><w:t>${escapeXml(base)}</w:t></w:r></w:rubyBase>` +
    "</w:ruby></w:r>"
  );
}

interface ParaCount {
  chars: number;
  rubies: number;
  halfWidth: number;
}

function paragraphXml(
  text: string,
  fontPt: number,
  fullWidth: boolean,
  pPr = ""
): { xml: string; count: ParaCount } {
  const count: ParaCount = { chars: 0, rubies: 0, halfWidth: 0 };
  const fix = (s: string) => {
    count.halfWidth += countHalfWidth(s);
    return fullWidth ? toFullWidth(s) : s;
  };
  let runs = "";
  for (const seg of parseRuby(text)) {
    if ("ruby" in seg) {
      const base = fix(seg.base);
      runs += rubyRun(base, fix(seg.ruby), fontPt);
      count.chars += [...base].length;
      count.rubies++;
    } else if ("emphasis" in seg) {
      // 傍点の中身も本文の字。全角に直すのも字数に数えるのも地の文と同じ
      const t = fix(seg.emphasis);
      runs += emphasisRuns(t);
      count.chars += [...t].length;
    } else {
      const t = fix(seg.text);
      runs += textRuns(t);
      count.chars += [...t].length;
    }
  }
  const props = pPr ? `<w:pPr>${pPr}</w:pPr>` : "";
  return { xml: runs || props ? `<w:p>${props}${runs}</w:p>` : "<w:p/>", count };
}

function sectPr(l: DocxLayout): string {
  const g = pageGeometry(l);
  const orient = l.landscape ? ' w:orient="landscape"' : "";
  return (
    "<w:sectPr>" +
    '<w:footerReference w:type="default" r:id="rIdFooter1"/>' +
    `<w:pgSz w:w="${g.pageW}" w:h="${g.pageH}"${orient}/>` +
    `<w:pgMar w:top="${MARGINS.top}" w:right="${MARGINS.right}" w:bottom="${MARGINS.bottom}" ` +
    `w:left="${MARGINS.left}" w:header="${MARGINS.header}" w:footer="${MARGINS.footer}" w:gutter="0"/>` +
    '<w:pgNumType w:start="1"/>' +
    '<w:cols w:space="720"/>' +
    (l.vertical ? '<w:textDirection w:val="tbRl"/>' : "") +
    `<w:docGrid w:type="linesAndChars" w:linePitch="${g.linePitch}" w:charSpace="${g.charSpace}"/>` +
    "</w:sectPr>"
  );
}

export function documentXml(paras: Paragraphs, meta: DocxMeta, layout: DocxLayout): { xml: string; stats: DocxStats } {
  const stats: DocxStats = { paragraphs: paras.length, chars: 0, rubies: 0, halfWidth: 0 };
  let body = "";
  if (meta.coverPage) {
    // 表紙：題（二字あけ）・空行・筆名（行末＝縦組では下に寄せる）。本文は次のページから
    body += paragraphXml("　　" + meta.title, layout.fontPt, meta.fullWidth).xml;
    body += "<w:p/>";
    body += paragraphXml(meta.penName, layout.fontPt, meta.fullWidth, '<w:jc w:val="right"/>').xml;
  }
  paras.forEach((t, i) => {
    // 表紙の次は改ページ。改ページだけの段落を置くと、次のページの頭に空行が一つ残るので
    // 本文の最初の段落に「段落の前で改ページ」を付ける
    const pPr = meta.coverPage && i === 0 ? "<w:pageBreakBefore/>" : "";
    const p = paragraphXml(t, layout.fontPt, meta.fullWidth, pPr);
    body += p.xml;
    stats.chars += p.count.chars;
    stats.rubies += p.count.rubies;
    stats.halfWidth += p.count.halfWidth;
  });
  const xml =
    XML_HEAD +
    `<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}"><w:body>` +
    body +
    sectPr(layout) +
    "</w:body></w:document>";
  return { xml, stats };
}

export function stylesXml(layout: DocxLayout): string {
  const sz = Math.round(layout.fontPt * 2);
  const font = escapeXml(BODY_FONT);
  return (
    XML_HEAD +
    `<w:styles xmlns:w="${W_NS}">` +
    "<w:docDefaults>" +
    `<w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:eastAsia="${font}" w:hAnsi="${font}" w:cs="${font}"/>` +
    `<w:kern w:val="2"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` +
    '<w:lang w:val="en-US" w:eastAsia="ja-JP" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>' +
    "<w:pPrDefault/>" +
    "</w:docDefaults>" +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:widowControl w:val="0"/><w:jc w:val="both"/></w:pPr></w:style>' +
    '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:tabs><w:tab w:val="center" w:pos="4252"/><w:tab w:val="right" w:pos="8504"/></w:tabs><w:snapToGrid w:val="0"/></w:pPr></w:style>' +
    "</w:styles>"
  );
}

export function settingsXml(): string {
  return (
    XML_HEAD +
    `<w:settings xmlns:w="${W_NS}">` +
    '<w:zoom w:percent="100"/>' +
    '<w:defaultTabStop w:val="840"/>' +
    // 公式テンプレートと同じ（句読点を詰める）
    '<w:characterSpacingControl w:val="compressPunctuation"/>' +
    "<w:compat><w:balanceSingleByteDoubleByteWidth/><w:useFELayout/>" +
    '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>' +
    "</w:compat>" +
    "</w:settings>"
  );
}

/** ページ番号（下の真ん中。PAGE フィールド）。 */
export function footerXml(): string {
  return (
    XML_HEAD +
    `<w:ftr xmlns:w="${W_NS}" xmlns:r="${R_NS}">` +
    '<w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr>' +
    '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
    '<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
    "<w:r><w:t>1</w:t></w:r>" +
    '<w:r><w:fldChar w:fldCharType="end"/></w:r>' +
    "</w:p></w:ftr>"
  );
}

/** 日時は秒まで・UTC（W3CDTF）。 */
function w3cdtf(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function coreXml(meta: DocxMeta, now: Date): string {
  const pen = escapeXml(meta.penName);
  const when = w3cdtf(now);
  return (
    XML_HEAD +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${escapeXml(meta.title)}</dc:title>` +
    `<dc:creator>${pen}</dc:creator>` +
    `<cp:lastModifiedBy>${pen}</cp:lastModifiedBy>` +
    "<cp:revision>1</cp:revision>" +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified>` +
    "</cp:coreProperties>"
  );
}

const CONTENT_TYPES =
  XML_HEAD +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
  '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  "</Types>";

const ROOT_RELS =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  "</Relationships>";

const DOCUMENT_RELS =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
  '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
  "</Relationships>";

/** zip に入れる部品（パス → XML）。テストはここを見る。 */
export function docxParts(
  paras: Paragraphs,
  meta: DocxMeta,
  layout: DocxLayout,
  now: Date
): { parts: Record<string, string>; stats: DocxStats } {
  const doc = documentXml(paras, meta, layout);
  return {
    parts: {
      "[Content_Types].xml": CONTENT_TYPES,
      "_rels/.rels": ROOT_RELS,
      "docProps/core.xml": coreXml(meta, now),
      "word/document.xml": doc.xml,
      "word/_rels/document.xml.rels": DOCUMENT_RELS,
      "word/styles.xml": stylesXml(layout),
      "word/settings.xml": settingsXml(),
      "word/footer1.xml": footerXml(),
    },
    stats: doc.stats,
  };
}

/** .docx のバイト列を作る。 */
export function buildDocx(
  paras: Paragraphs,
  meta: DocxMeta,
  layout: DocxLayout,
  now: Date = new Date()
): { bytes: Uint8Array; stats: DocxStats } {
  const { parts, stats } = docxParts(paras, meta, layout, now);
  const enc = new TextEncoder();
  // [Content_Types].xml を先頭に置く（決まりではないが、読み手によっては先頭を期待する）
  const bytes = makeStoredZip(
    Object.entries(parts).map(([name, xml]) => ({ name, data: enc.encode(xml) })),
    now
  );
  return { bytes, stats };
}
