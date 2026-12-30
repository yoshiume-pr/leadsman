import { describe, expect, it } from "vitest";
import { parseRuby } from "./ruby";

describe("parseRuby", () => {
  it("パイプ付きのルビを親文字とルビに分ける", () => {
    expect(parseRuby("|糧秣《りょうまつ》が要る")).toEqual([
      { base: "糧秣", ruby: "りょうまつ" },
      { text: "が要る" },
    ]);
  });

  it("全角の｜も同じ扱い", () => {
    expect(parseRuby("｜牽《ひ》く")).toEqual([{ base: "牽", ruby: "ひ" }, { text: "く" }]);
  });

  it("パイプ無しは直前の漢字だけを親文字にする", () => {
    // 「熾《おこ》った」は「熾」だけがルビの親。地の文まで巻き込んではいけない。
    expect(parseRuby("火が熾《おこ》った")).toEqual([
      { text: "火が" },
      { base: "熾", ruby: "おこ" },
      { text: "った" },
    ]);
  });

  it("パイプ無しで漢字が続く場合はその連なり全部が親文字", () => {
    expect(parseRuby("真崎勇気《まさきゆうき》は")).toEqual([
      { base: "真崎勇気", ruby: "まさきゆうき" },
      { text: "は" },
    ]);
  });

  it("パイプ付きなら漢字以外も親文字にできる", () => {
    // カタカナや記号にルビを振るのがパイプ記法の存在意義。
    expect(parseRuby("|ヴィクトリー《おおふね》")).toEqual([
      { base: "ヴィクトリー", ruby: "おおふね" },
    ]);
  });

  it("1行に複数のルビ", () => {
    expect(parseRuby("|兵站《へいたん》と|宇品《うじな》")).toEqual([
      { base: "兵站", ruby: "へいたん" },
      { text: "と" },
      { base: "宇品", ruby: "うじな" },
    ]);
  });

  it("ルビが無ければそのまま1つの塊", () => {
    expect(parseRuby("ただの地の文")).toEqual([{ text: "ただの地の文" }]);
  });

  it("空文字は空配列", () => {
    expect(parseRuby("")).toEqual([]);
  });

  it("閉じ括弧が無いものはルビとして扱わない", () => {
    // 壊れた記法で本文を食われるほうが、ルビが振られないより悪い。
    expect(parseRuby("|糧秣《りょうまつ")).toEqual([{ text: "|糧秣《りょうまつ" }]);
  });

  it("パイプの直後に《が来たら親文字が無いのでルビにしない", () => {
    expect(parseRuby("|《ルビ》")).toEqual([{ text: "|《ルビ》" }]);
  });

  it("親文字になる漢字が無いパイプ無し記法は素通しする", () => {
    // 「あ《るび》」のような書き方は本文の一部として残す。
    expect(parseRuby("あ《るび》")).toEqual([{ text: "あ《るび》" }]);
  });
});

describe("parseRuby（カクヨムの傍点 《《…》》）", () => {
  it("漢字の直後の傍点をルビと取り違えない", () => {
    // 直す前は「言葉」に「《だけ」というルビが付いていた。
    expect(parseRuby("彼は言葉《《だけ》》を")).toEqual([
      { text: "彼は言葉" },
      { emphasis: "だけ" },
      { text: "を" },
    ]);
  });

  it("ひらがなの直後の傍点", () => {
    expect(parseRuby("それは《《嘘》》だ")).toEqual([
      { text: "それは" },
      { emphasis: "嘘" },
      { text: "だ" },
    ]);
  });

  it("行の頭と終わりの傍点は、空の地の文を作らない", () => {
    expect(parseRuby("《《全部》》")).toEqual([{ emphasis: "全部" }]);
  });

  it("ルビと傍点が同じ行にあっても、それぞれ読む", () => {
    expect(parseRuby("｜糧秣《りょうまつ》は《《無い》》。熾《おこ》せ《《今》》")).toEqual([
      { base: "糧秣", ruby: "りょうまつ" },
      { text: "は" },
      { emphasis: "無い" },
      { text: "。" },
      { base: "熾", ruby: "おこ" },
      { text: "せ" },
      { emphasis: "今" },
    ]);
  });

  it("ルビの直後に傍点が続く", () => {
    expect(parseRuby("熾《おこ》《《った》》")).toEqual([
      { base: "熾", ruby: "おこ" },
      { emphasis: "った" },
    ]);
  });

  it("閉じていない《《はそのまま文字", () => {
    expect(parseRuby("彼は《《だけを")).toEqual([{ text: "彼は《《だけを" }]);
    // 漢字の直後でも、閉じが一つ足りなくても、ルビにして本文を食わない。
    expect(parseRuby("言葉《《だけを")).toEqual([{ text: "言葉《《だけを" }]);
    expect(parseRuby("言葉《《だけ》を")).toEqual([{ text: "言葉《《だけ》を" }]);
  });

  it("空の《《》》はそのまま文字", () => {
    expect(parseRuby("あ《《》》い")).toEqual([{ text: "あ《《》》い" }]);
    expect(parseRuby("言葉《《》》")).toEqual([{ text: "言葉《《》》" }]);
  });

  it("傍点は行をまたがない", () => {
    expect(parseRuby("《《あ\nい》》")).toEqual([{ text: "《《あ\nい》》" }]);
  });

  it("中に《》を含むものは傍点にしない（中のルビは今までどおり読む）", () => {
    expect(parseRuby("《《｜兵站《へいたん》》》")).toEqual([
      { text: "《《" },
      { base: "兵站", ruby: "へいたん" },
      { text: "》》" },
    ]);
  });
});

describe("parseRuby（.md の原稿の書き方）", () => {
  it("全角の｜でも半角の|でも同じ結果になる", () => {
    expect(parseRuby("｜戸田修《とだおさむ》は")).toEqual(parseRuby("|戸田修《とだおさむ》は"));
    expect(parseRuby("｜戸田修《とだおさむ》は")).toEqual([
      { base: "戸田修", ruby: "とだおさむ" },
      { text: "は" },
    ]);
  });

  it("親文字の無い《admin / Kojo2015!》は空のルビにせず、そのままの文字で残す", () => {
    expect(parseRuby("《admin / Kojo2015!》")).toEqual([{ text: "《admin / Kojo2015!》" }]);
    // 前に漢字以外の語があっても同じ
    expect(parseRuby("ID は《admin / Kojo2015!》だ")).toEqual([
      { text: "ID は《admin / Kojo2015!》だ" },
    ]);
  });
});
