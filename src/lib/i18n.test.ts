import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { whyLabel } from "./backup";
import { buildEpisodeList } from "./episodeList";
import { episodeLabel, parseEpisodeFileName, parseEpisodeNo } from "./episodeNo";
import { count, L, nativeText, pickLang, setLang } from "./i18n";
import { namingStyle, newEpisodeFileName } from "./newEpisode";
import { FONT_OPTIONS } from "./manuscriptStyle";
import { PAGE_FORMATS } from "./pageFormat";
import { loadView } from "./viewPref";

const english = () => {
  vi.stubGlobal("window", { localStorage: { setItem: () => {}, getItem: () => null } });
  setLang("en");
};
afterEach(() => {
  setLang("ja");
  vi.unstubAllGlobals();
});

describe("言葉の選び方", () => {
  it("選んだ言葉が先、無ければ OS の言葉", () => {
    expect(pickLang("en", "ja-JP")).toBe("en");
    expect(pickLang("ja", "en-US")).toBe("ja");
    expect(pickLang(null, "ja-JP")).toBe("ja");
    expect(pickLang(null, "en-GB")).toBe("en");
    expect(pickLang(null, "fr")).toBe("en");
    expect(pickLang("壊れた値", "ja")).toBe("ja");
  });
  it("替えると、定数の名前も Rust 側の文も控えの理由もその場で替わる", () => {
    const why = "上書きの前";
    expect([L("保存", "Save"), PAGE_FORMATS[0].label, whyLabel(why)]).toEqual(["保存", "指定なし", why]);
    english();
    expect(L("保存", "Save")).toBe("Save");
    expect(PAGE_FORMATS[0].label).toBe("No page format");
    expect(FONT_OPTIONS[0].label).toBe("Yu Mincho");
    expect(whyLabel(why)).toBe("Before saving over it");
    expect(nativeText("ごみ箱に移せませんでした（0x5）")).toBe("Could not move to the Recycle Bin (0x5)");
    expect(nativeText("知らない文")).toBe("知らない文");
  });
  it("数の後ろの s", () => {
    expect(count(1, "file")).toBe("1 file");
    expect(count(1200, "match", "matches")).toBe("1,200 matches");
  });
  it("英語で初めて開いたら、判型は指定なし", () => {
    english();
    expect(loadView({ getItem: () => null }).formatId).toBe("free");
  });
});

describe("英語の話数つきの名前", () => {
  it("作った名前を、そのまま話数と題に読み戻せる", () => {
    const name = newEpisodeFileName(3, "Harbor", ".txt", "en");
    expect(name).toBe("Chapter 03_Harbor.txt");
    expect(parseEpisodeFileName(name)).toEqual({ fileName: name, episodeNo: 3, title: "Harbor" });
    expect(episodeLabel(parseEpisodeFileName(name))).toBe("Chapter 03 Harbor");
  });
  it("よくある書き方を読み、紛らわしいものは読まない", () => {
    expect(["Chapter 12.txt", "chapter 2 - Storm.md", "Ep. 7 Home.txt", "Episode 4_x.txt", "ch3.txt", "Prologue.txt"].map(parseEpisodeNo)).toEqual([12, 2, 7, 4, 3, 0]);
    for (const n of ["Chapter 1.5.txt", "Chapter 1-2.txt", "Chapter 0.txt", "Chapters 3.txt", "My Chapter 3.txt", "echo 3.txt", "Epilogue 1.txt"]) expect(parseEpisodeNo(n), n).toBeNull();
    expect(parseEpisodeFileName("Chapter 2 - Storm.md").title).toBe("Storm");
  });
  it("日本語の話数の読み方と表示は変わらない", () => {
    expect(episodeLabel(parseEpisodeFileName("第02話_嵐.txt"))).toBe("第2話 嵐");
    expect(parseEpisodeNo("Chapter 1_第5話.txt")).toBe(5);
  });
  it("フォルダの原稿の形に合わせ、空なら画面の言葉に合わせる", () => {
    const ja = buildEpisodeList(["第1話_灯.txt"]);
    const en = buildEpisodeList(["Chapter 01_Light.txt"]);
    const none = buildEpisodeList([]);
    expect([ja, en, none].map(namingStyle)).toEqual(["ja", "en", "ja"]);
    english();
    expect([ja, en, none].map(namingStyle)).toEqual(["ja", "en", "en"]);
  });
});

/** 画面の言葉ではない日本語（ディスクに残る名前、読み取りの規則、Word の中身、見本）。 */
const NOT_UI: Record<string, RegExp> = {
  "App.tsx": /^"(欠けたファイル|上書きした外の版|削除の前|外で書き換えられる前|前の版に戻す前|空行を詰める前|すべて置換の前|フォルダから無くなった話|捨てた自分の版)"$/,
  "lib/safeSave.ts": /^"削除の前"$/,
  // 原稿の書き方の見本
  "components/SettingsDialog.tsx": /《|挿絵/,
  // 縦書きの見本の図
  "components/StartGuide.tsx": /^"(　風が鳴った。|灯台の明かりが|海を照らす。|　扉をたたく|音がした。|。)"$/,
  "lib/docx/layout.ts": /^"ＭＳ 明朝"$/,
  // 言葉の組（L に渡す前に、両方と比べるため定数にしてある）
  "lib/externalChange.ts": /^"開いている話がフォルダから無くなりました/,
  "lib/illustration.ts": /images\/投稿用/,
  "lib/linePitch.ts": /^"あ"$/,
  "lib/newEpisode.ts": /^`第\$\{n\}話`$/,
};
/** 画面に文を出さない（出すものは L を通してある）モジュール。中の日本語は読み書きの規則。 */
const RULES = new Set([
  "lib/backup.ts", "lib/i18n.ts", "components/LanguageSwitch.tsx", "lib/episodeNo.ts",
  // FakeVault（試験用のフォルダ）だけが日本語を持つ
  "lib/vault.ts",
]);

it("日本語だけの文が画面に残っていない", () => {
  const sources = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.ts", "!../dev/**"], { query: "?raw", import: "default", eager: true });
  const found: string[] = [];
  let seen = 0;
  for (const [path, source] of Object.entries(sources)) {
    const file = path.startsWith("./") ? `lib/${path.slice(2)}` : path.replace("../", "");
    if (RULES.has(file)) continue;
    const root = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && n.expression.getText() === "L") {
        seen++;
        return;
      }
      if ((ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || ts.isJsxText(n)) && /[ぁ-んァ-ヶ一-龠]/.test(n.getText()) && !NOT_UI[file]?.test(n.getText())) {
        found.push(`${file}:${root.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText().trim().slice(0, 50)}`);
        return;
      }
      ts.forEachChild(n, visit);
    };
    visit(root);
  }
  expect(seen).toBeGreaterThan(400);
  expect(found).toEqual([]);
});
