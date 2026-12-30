import { describe, expect, it } from "vitest";
import { episodeLabel, parseEpisodeFileName, parseEpisodeNo } from "./episodeNo";

describe("parseEpisodeNo", () => {
  it("算用数字を読む", () => {
    expect(parseEpisodeNo("第01話_地下書庫の爆弾.txt")).toBe(1);
    expect(parseEpisodeNo("第115話_終章.txt")).toBe(115);
  });

  it("全角の算用数字を読む", () => {
    expect(parseEpisodeNo("第１２話_泥.txt")).toBe(12);
  });

  it("位取りの漢数字を読む", () => {
    expect(parseEpisodeNo("第一話_始まり.txt")).toBe(1);
    expect(parseEpisodeNo("第十話_十番目.txt")).toBe(10);
    expect(parseEpisodeNo("第二十九話_暗黒街.txt")).toBe(29);
    expect(parseEpisodeNo("第百話_百番目.txt")).toBe(100);
    expect(parseEpisodeNo("第九十九話_ネルソン.txt")).toBe(99);
  });

  it("桁を連ねた略記を読む", () => {
    // カクヨムの掲載タイトルに現れる書き方（第八五話 = 85話）
    expect(parseEpisodeNo("第八五話_経理局.txt")).toBe(85);
    expect(parseEpisodeNo("第一一五話_終章.txt")).toBe(115);
  });

  it("〇 を含む並びは読まない（推測しない）", () => {
    // 一〇〇 を 100 と読む実装は、位取りの百と衝突して黙って話数を狂わせる
    expect(parseEpisodeNo("第一〇〇話_百番目.txt")).toBeNull();
    expect(parseEpisodeNo("第一〇話_十番目.txt")).toBeNull();
  });

  it("話数が無いファイルは null", () => {
    expect(parseEpisodeNo("解説_上海租界とはどんな場所か.txt")).toBeNull();
    expect(parseEpisodeNo("メモ.txt")).toBeNull();
  });

  it("0 は話数として認めない", () => {
    expect(parseEpisodeNo("第0話_序.txt")).toBeNull();
    expect(parseEpisodeNo("第零話_序.txt")).toBeNull();
  });

  it("先頭の話数を採る（最大ではない）", () => {
    // max を採ると 99 になり、並び順が壊れる
    expect(parseEpisodeNo("第五話_第九十九話への布石.txt")).toBe(5);
  });
});

describe("parseEpisodeFileName", () => {
  it("話数とタイトルに分ける", () => {
    expect(parseEpisodeFileName("第01話_地下書庫の爆弾.txt")).toEqual({
      fileName: "第01話_地下書庫の爆弾.txt",
      episodeNo: 1,
      title: "地下書庫の爆弾",
    });
  });

  it("話数が無いときはファイル名から拡張子だけを落とす", () => {
    expect(parseEpisodeFileName("解説_上海租界とはどんな場所か.txt")).toEqual({
      fileName: "解説_上海租界とはどんな場所か.txt",
      episodeNo: null,
      title: "解説_上海租界とはどんな場所か",
    });
  });

  it("区切りの _ が無くても落ちない", () => {
    expect(parseEpisodeFileName("第7話.txt")).toEqual({
      fileName: "第7話.txt",
      episodeNo: 7,
      title: "",
    });
  });
});

describe("パートN・序章（話数の語を持たない原稿）", () => {
  it("パートN を N 話として読む（半角・全角）", () => {
    expect(parseEpisodeNo("パート1.md")).toBe(1);
    expect(parseEpisodeNo("パート７.md")).toBe(7);
    expect(parseEpisodeNo("パート12.md")).toBe(12);
    expect(parseEpisodeNo("パート3_埠頭.md")).toBe(3);
  });

  it("先頭の パートN だけが効く（タイトルの中の パートN は並びを上書きしない）", () => {
    expect(parseEpisodeNo("パート6_素材_旧パート5.md")).toBe(6);
    expect(parseEpisodeNo("素材_パート5.md")).toBeNull();
  });

  it("序章・プロローグは 0", () => {
    expect(parseEpisodeNo("序章.md")).toBe(0);
    expect(parseEpisodeNo("プロローグ.md")).toBe(0);
    expect(parseEpisodeNo("序章_雨の前.md")).toBe(0);
  });

  it("推測しない：続きの文字が付いたもの・パート0 は読まない", () => {
    expect(parseEpisodeNo("パート1あ.md")).toBeNull();
    expect(parseEpisodeNo("パート.md")).toBeNull();
    expect(parseEpisodeNo("パート0.md")).toBeNull();
    expect(parseEpisodeNo("序章の続き.md")).toBeNull();
    expect(parseEpisodeNo("パートナー.md")).toBeNull();
  });

  it("第N話の規則は今までどおり（第0話は読まない）", () => {
    expect(parseEpisodeNo("第0話_序.txt")).toBeNull();
    expect(parseEpisodeNo("第3話_パート2.txt")).toBe(3);
  });

  it("タイトルは最初の _ より後ろ。無ければ空", () => {
    expect(parseEpisodeFileName("パート6_素材_旧パート5.md")).toEqual({
      fileName: "パート6_素材_旧パート5.md",
      episodeNo: 6,
      title: "素材_旧パート5",
    });
    expect(parseEpisodeFileName("パート1.md")).toEqual({
      fileName: "パート1.md",
      episodeNo: 1,
      title: "",
    });
    expect(parseEpisodeFileName("序章.md")).toEqual({
      fileName: "序章.md",
      episodeNo: 0,
      title: "",
    });
  });
});

describe("episodeLabel", () => {
  it("序章（0）は第0話ではなくファイル名の幹を出す", () => {
    expect(episodeLabel(parseEpisodeFileName("序章.md"))).toBe("序章");
    expect(episodeLabel(parseEpisodeFileName("プロローグ_雨.md"))).toBe("プロローグ_雨");
  });

  it("話数のあるものは 第N話 題", () => {
    expect(episodeLabel(parseEpisodeFileName("第01話_雨.txt"))).toBe("第1話 雨");
    expect(episodeLabel(parseEpisodeFileName("パート6_素材_旧パート5.md"))).toBe(
      "第6話 素材_旧パート5"
    );
  });

  it("話数なしは幹そのまま", () => {
    expect(episodeLabel(parseEpisodeFileName("解説_上海.txt"))).toBe("解説_上海");
  });
});
