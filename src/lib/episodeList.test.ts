import { describe, expect, it } from "vitest";
import {
  buildEpisodeList,
  episodePath,
  loadEpisodeList,
  resolveEpisodesDir,
} from "./episodeList";
import { episodeLabel } from "./episodeNo";
import { FakeVault } from "./vault";

describe("buildEpisodeList", () => {
  it("話数の順に並べる（ファイル名の並びではなく）", () => {
    const got = buildEpisodeList([
      "第10話_十番目.txt",
      "第2話_二番目.txt",
      "第1話_一番目.txt",
    ]);

    expect(got.numbered.map((e) => e.episodeNo)).toEqual([1, 2, 10]);
  });

  it("話数のないファイルは別枠に出す（捨てない）", () => {
    const got = buildEpisodeList([
      "第01話_雨.txt",
      "解説_上海租界とはどんな場所か.txt",
    ]);

    expect(got.numbered.map((e) => e.title)).toEqual(["雨"]);
    expect(got.unnumbered.map((e) => e.fileName)).toEqual([
      "解説_上海租界とはどんな場所か.txt",
    ]);
  });

  it("話数のない側はファイル名の順に並べる", () => {
    const got = buildEpisodeList(["解説_ろ.txt", "解説_い.txt"]);

    expect(got.unnumbered.map((e) => e.fileName)).toEqual(["解説_い.txt", "解説_ろ.txt"]);
  });

  it(".txt と .md 以外は拾わない", () => {
    const got = buildEpisodeList(["第01話_雨.txt", "設定.docx", ".DS_Store", "メモ.md.bak"]);

    expect(got.numbered).toHaveLength(1);
    expect(got.unnumbered).toHaveLength(0);
  });

  it(".md も拾う（拡張子の大文字小文字は問わない）", () => {
    const got = buildEpisodeList(["パート2.MD", "パート1.md", "第03話_雨.TXT"]);

    expect(got.numbered.map((e) => e.fileName)).toEqual(["パート1.md", "パート2.MD", "第03話_雨.TXT"]);
  });

  it("序章・パートN・素材の並び（序章が先頭、パート6_素材は6）", () => {
    const got = buildEpisodeList([
      "パート6_素材_旧パート5.md",
      "パート1.md",
      "メモ.md",
      "序章.md",
      "パート10.md",
      "パート2.md",
    ]);

    expect(got.numbered.map((e) => e.fileName)).toEqual([
      "序章.md",
      "パート1.md",
      "パート2.md",
      "パート6_素材_旧パート5.md",
      "パート10.md",
    ]);
    expect(got.unnumbered.map((e) => e.fileName)).toEqual(["メモ.md"]);
  });

  it("同じ話数が2つあっても落とさない（作者が気づけるように両方出す）", () => {
    const got = buildEpisodeList(["第01話_雨.txt", "第01話_雨_旧.txt"]);

    expect(got.numbered).toHaveLength(2);
  });
});

describe("loadEpisodeList", () => {
  it("vault の episodes を読んで一覧にする", async () => {
    const vault = new FakeVault({
      "episodes/第02話_霧.txt": "い",
      "episodes/第01話_雨.txt": "あ",
      "afterwords/第01話_あとがき.txt": "う",
    });

    const got = await loadEpisodeList(vault);

    expect(got.numbered.map((e) => e.episodeNo)).toEqual([1, 2]);
  });

  it("episodes が無いフォルダでも落ちない（空の一覧）", async () => {
    const got = await loadEpisodeList(new FakeVault({}));

    expect(got).toEqual({ numbered: [], unnumbered: [] });
  });
});

describe("resolveEpisodesDir", () => {
  it("episodes/ に .txt があれば episodes を使う", async () => {
    const vault = new FakeVault({
      "episodes/第01話_雨.txt": "あ",
      "episodes/第02話_霧.txt": "い",
    });

    expect(await resolveEpisodesDir(vault)).toBe("episodes");
  });

  it("選ばれたフォルダ自身に .txt が並ぶなら、そのフォルダを使う", async () => {
    // 作者が最初に選んだのはこちら。普通は .txt が入っているフォルダを選ぶ
    const vault = new FakeVault({
      "第01話_雨.txt": "あ",
      "第02話_霧.txt": "い",
    });

    expect(await resolveEpisodesDir(vault)).toBe("");
  });

  it("両方に .txt があれば episodes を優先する", async () => {
    const vault = new FakeVault({
      "episodes/第01話_雨.txt": "あ",
      "覚書.txt": "い",
    });

    expect(await resolveEpisodesDir(vault)).toBe("episodes");
  });

  it("どちらにも .txt / .md が無ければ null（呼ぶ側が画面に出す）", async () => {
    const vault = new FakeVault({ "設定.docx": "あ" });

    expect(await resolveEpisodesDir(vault)).toBeNull();
  });
});

describe("episodePath", () => {
  it("話数フォルダの中のパスになる", () => {
    expect(episodePath("episodes", "第01話_雨.txt")).toBe("episodes/第01話_雨.txt");
  });

  it("dir が空なら（選ばれたフォルダ自身なら）ファイル名だけ", () => {
    expect(episodePath("", "第01話_雨.txt")).toBe("第01話_雨.txt");
  });
});

describe("resolveEpisodesDir（.md）", () => {
  it(".md だけが並ぶフォルダ自身を話数のフォルダとして開ける", async () => {
    const vault = new FakeVault({ "序章.md": "# 序章", "パート1.md": "# 一" });

    expect(await resolveEpisodesDir(vault)).toBe("");
  });

  it("episodes/ に .md があればそちらが本命", async () => {
    const vault = new FakeVault({ "episodes/パート1.md": "あ", "メモ.md": "い" });

    expect(await resolveEpisodesDir(vault)).toBe("episodes");
  });
});

describe("「第N話」でない原稿の並び", () => {
  const names = (files: string[]) => {
    const l = buildEpisodeList(files);
    return [l.numbered.map(episodeLabel), l.unnumbered.map((e) => e.fileName)];
  };
  it("先頭の数字・第N章を数の順に並べ、作者の付けた名前で出す", () => {
    expect(names(["10.txt", "2.txt", "1.txt"])).toEqual([["1", "2", "10"], []]);
    expect(names(["第10章_海.txt", "第二章.txt", "第1章.txt", "序章.txt"])).toEqual([["序章", "第1章", "第二章", "第10章_海"], []]);
  });
  it("第N話のあるフォルダでは、番号つきの覚書を話の列に入れない", () => {
    expect(names(["第1話_雨.txt", "01_設定.txt", "10_年表.txt", "2_人物.txt"])).toEqual([["第1話 雨"], ["01_設定.txt", "2_人物.txt", "10_年表.txt"]]);
  });
  it("日付・小数・続きの字があるものは番号と読まない", () => {
    expect(names(["2026_資料.txt", "12-29メモ.txt", "1.5.txt", "100年後.txt"])[0]).toEqual([]);
  });
});
