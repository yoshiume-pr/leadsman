import { describe, expect, it } from "vitest";
import { localImageCandidates, parseIllustrationLine } from "./illustration";

describe("parseIllustrationLine: なろうのタグ", () => {
  it("<i画像ID|ユーザID> を読み、画像の URL を作る", () => {
    expect(parseIllustrationLine("<i1261752|51376>")).toEqual({
      kind: "narou",
      imageId: "1261752",
      userId: "51376",
      src: "https://51376.mitemin.net/userpageimage/viewimage/icode/i1261752/",
    });
  });

  it("前後の空白・全角空白は無視する", () => {
    expect(parseIllustrationLine("　<i1261752|51376>  ")).toMatchObject({ kind: "narou", imageId: "1261752" });
  });

  it("全角の山括弧・縦棒・数字も読む", () => {
    expect(parseIllustrationLine("＜i１２６１７５２｜５１３７６＞")).toMatchObject({
      kind: "narou",
      imageId: "1261752",
      userId: "51376",
    });
    expect(parseIllustrationLine("<i1261752｜51376>")).toMatchObject({ kind: "narou" });
  });

  it("文中の <i> は挿絵にしない", () => {
    expect(parseIllustrationLine("彼は<i>と書いた。")).toBeNull();
    expect(parseIllustrationLine("前置き<i1261752|51376>")).toBeNull();
    expect(parseIllustrationLine("<i1261752|51376>後ろ")).toBeNull();
  });

  it("形が崩れたタグは挿絵にしない", () => {
    expect(parseIllustrationLine("<i>")).toBeNull();
    expect(parseIllustrationLine("<i1261752>")).toBeNull();
    expect(parseIllustrationLine("<i1261752|>")).toBeNull();
    expect(parseIllustrationLine("<iabc|51376>")).toBeNull();
    expect(parseIllustrationLine("<i1261752|51376")).toBeNull();
  });
});

describe("parseIllustrationLine: 青空文庫の注記", () => {
  it("ファイル名だけの注記を読む", () => {
    expect(parseIllustrationLine("［＃挿絵（第139話_1枚目_西部戦線広域図.jpg）入る］")).toEqual({
      kind: "local",
      path: "第139話_1枚目_西部戦線広域図.jpg",
    });
  });

  it("括弧の手前の「」を alt にし、'、' 以降の付記はパスに含めない", () => {
    expect(parseIllustrationLine("［＃「西部戦線」の挿絵（images/a.png、横640×縦480）入る］")).toEqual({
      kind: "local",
      path: "images/a.png",
      alt: "西部戦線",
    });
  });

  it("「」のない見出し語も alt にする。「挿絵」だけなら alt にしない", () => {
    expect(parseIllustrationLine("［＃西部戦線の挿絵（a.png）入る］")).toMatchObject({ alt: "西部戦線" });
    expect(parseIllustrationLine("［＃挿絵（a.png）入る］")).not.toHaveProperty("alt");
    expect(parseIllustrationLine("［＃（a.png）入る］")).not.toHaveProperty("alt");
  });

  it("前後の空白を無視し、パスの空白と円記号を整える", () => {
    expect(parseIllustrationLine(" 　［＃挿絵（ images\\a.png ）入る］ ")).toMatchObject({
      path: "images/a.png",
    });
  });

  it("拡張子の大文字小文字を問わない", () => {
    expect(parseIllustrationLine("［＃挿絵（A.JPG）入る］")).toMatchObject({ kind: "local" });
  });

  it("画像でない注記や、半角の括弧は挿絵にしない", () => {
    expect(parseIllustrationLine("［＃（ママ）入る］")).toBeNull();
    expect(parseIllustrationLine("［＃挿絵（メモ.txt）入る］")).toBeNull();
    expect(parseIllustrationLine("［＃挿絵(a.png)入る］")).toBeNull();
    expect(parseIllustrationLine("[#挿絵（a.png）入る]")).toBeNull();
    expect(parseIllustrationLine("［＃挿絵（）入る］")).toBeNull();
  });

  it("文中に埋まった注記は挿絵にしない", () => {
    expect(parseIllustrationLine("見よ。［＃挿絵（a.png）入る］")).toBeNull();
    expect(parseIllustrationLine("［＃挿絵（a.png）入る］見よ。")).toBeNull();
  });
});

describe("parseIllustrationLine: ふつうの行", () => {
  it("本文・空行・ルビの行は null", () => {
    expect(parseIllustrationLine("")).toBeNull();
    expect(parseIllustrationLine("   ")).toBeNull();
    expect(parseIllustrationLine("　|糧秣《りょうまつ》を運んだ。")).toBeNull();
    expect(parseIllustrationLine("熾《おこ》る火。")).toBeNull();
    expect(parseIllustrationLine("［＃ここから二字下げ］")).toBeNull();
  });
});

describe("localImageCandidates", () => {
  it("ファイル名だけなら images/投稿用 → images → 話数のフォルダ", () => {
    expect(localImageCandidates("a.jpg", "episodes")).toEqual([
      "images/投稿用/a.jpg",
      "images/a.jpg",
      "episodes/a.jpg",
    ]);
  });

  it("話数のフォルダが根自身（空）なら、根のファイル名がそのまま最後の候補", () => {
    expect(localImageCandidates("a.jpg", "")).toEqual(["images/投稿用/a.jpg", "images/a.jpg", "a.jpg"]);
  });

  it("'/' を含むパスは根からの相対で、そこだけを見る", () => {
    expect(localImageCandidates("images/a.png", "episodes")).toEqual(["images/a.png"]);
    expect(localImageCandidates("./images/投稿用/a.png", "episodes")).toEqual(["images/投稿用/a.png"]);
    expect(localImageCandidates("images\\a.png", "episodes")).toEqual(["images/a.png"]);
  });

  it("根の外へ出るパス・絶対パスは候補にしない", () => {
    expect(localImageCandidates("../a.png", "episodes")).toEqual([]);
    expect(localImageCandidates("images/../../a.png", "episodes")).toEqual([]);
    expect(localImageCandidates("/etc/a.png", "episodes")).toEqual([]);
    expect(localImageCandidates("C:/a.png", "episodes")).toEqual([]);
    expect(localImageCandidates("images//a.png", "episodes")).toEqual([]);
    expect(localImageCandidates("", "episodes")).toEqual([]);
  });
});
