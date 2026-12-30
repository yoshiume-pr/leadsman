import { describe, expect, it } from "vitest";
import { buildEpisodeList } from "./episodeList";
import {
  eolForNewEpisode,
  newEpisodeFileName,
  nextEpisodeNo,
  plainFileName,
  splitExt,
  validateRename,
  validateFolderName,
  validateNewEpisode,
  validatePlainFile,
} from "./newEpisode";
import { FakeVault } from "./vault";

describe("nextEpisodeNo", () => {
  it("話数が無ければ 1", () => {
    expect(nextEpisodeNo(buildEpisodeList([]))).toBe(1);
  });

  it("解説回だけでも 1（話数なしは数えない）", () => {
    expect(nextEpisodeNo(buildEpisodeList(["解説_租界.txt"]))).toBe(1);
  });

  it("序章（0）だけなら 1、パートN があれば N+1", () => {
    expect(nextEpisodeNo(buildEpisodeList(["序章.md"]))).toBe(1);
    expect(nextEpisodeNo(buildEpisodeList(["序章.md", "パート6_素材.md"]))).toBe(7);
  });

  it("最大の話数に 1 足す", () => {
    const list = buildEpisodeList(["第01話_雨.txt", "第02話_霧.txt", "第10話_風.txt"]);
    expect(nextEpisodeNo(list)).toBe(11);
  });

  it("件数ではなく最大値で決める（欠番・解説回があってもずれない）", () => {
    const list = buildEpisodeList(["第01話_雨.txt", "第05話_霧.txt", "解説_租界.txt"]);
    expect(nextEpisodeNo(list)).toBe(6);
  });
});

describe("newEpisodeFileName", () => {
  it("1〜9 は 2 桁に揃える", () => {
    expect(newEpisodeFileName(1, "雨")).toBe("第01話_雨.txt");
    expect(newEpisodeFileName(9, "雨")).toBe("第09話_雨.txt");
  });

  it("10 以上は桁を足さない", () => {
    expect(newEpisodeFileName(10, "雨")).toBe("第10話_雨.txt");
    expect(newEpisodeFileName(145, "霧")).toBe("第145話_霧.txt");
  });

  it("タイトルの前後の空白は落とす（全角も）", () => {
    expect(newEpisodeFileName(3, "  雨 ")).toBe("第03話_雨.txt");
    expect(newEpisodeFileName(3, "　雨　")).toBe("第03話_雨.txt");
  });

  it("タイトルが空なら _ も付けない", () => {
    expect(newEpisodeFileName(3, "")).toBe("第03話.txt");
    expect(newEpisodeFileName(12, "   ")).toBe("第12話.txt");
  });

  it("作ったファイル名は一覧が同じ話数に読み戻す", () => {
    const list = buildEpisodeList([newEpisodeFileName(7, "雨"), newEpisodeFileName(145, "霧")]);
    expect(list.numbered.map((e) => [e.episodeNo, e.title])).toEqual([
      [7, "雨"],
      [145, "霧"],
    ]);
  });
});

describe("validateNewEpisode", () => {
  const list = buildEpisodeList(["第01話_雨.txt", "第02話_霧.txt"]);

  it("正しい入力なら null", () => {
    expect(validateNewEpisode(3, "風", list)).toBeNull();
  });

  it("タイトルが空でもよい", () => {
    expect(validateNewEpisode(3, "", list)).toBeNull();
  });

  it("整数でない・1 未満の話数は断る", () => {
    for (const no of [0, -1, 1.5, NaN, Infinity]) {
      expect(validateNewEpisode(no, "風", list)).not.toBeNull();
    }
  });

  it("1〜9999 の整数だけ通す（1e21 のような巨大な数は断る）", () => {
    expect(validateNewEpisode(9999, "風", list)).toBeNull();
    for (const no of [10000, 1e21, Number.MAX_SAFE_INTEGER, Number("1e21")]) {
      expect(validateNewEpisode(no, "風", list)).toContain("9999");
    }
  });

  it("既にある話数は断り、既存のファイル名を言う", () => {
    const msg = validateNewEpisode(2, "別の題", list);
    expect(msg).toContain("第02話_霧.txt");
  });

  it("使えない文字を含むタイトルは断る", () => {
    for (const ch of ["\\", "/", ":", "*", "?", '"', "<", ">", "|", "\n", "\t", "\u0000"]) {
      expect(validateNewEpisode(3, `あ${ch}い`, list)).not.toBeNull();
    }
  });

  it("60 文字までは通り、61 文字は断る", () => {
    expect(validateNewEpisode(3, "あ".repeat(60), list)).toBeNull();
    expect(validateNewEpisode(3, "あ".repeat(61), list)).not.toBeNull();
  });

  it("前後の空白は長さに数えない", () => {
    expect(validateNewEpisode(3, ` ${"あ".repeat(60)} `, list)).toBeNull();
  });
});

describe("plainFileName", () => {
  it("題に .txt を付けるだけ（話数も _ も付けない）", () => {
    expect(plainFileName("メモ")).toBe("メモ.txt");
  });

  it("前後の空白は落とす（全角も）", () => {
    expect(plainFileName("  メモ ")).toBe("メモ.txt");
    expect(plainFileName("　メモ　")).toBe("メモ.txt");
  });

  it("作ったファイル名は一覧で「話数なし」に入る", () => {
    const list = buildEpisodeList([plainFileName("メモ"), plainFileName("取材ノート")]);
    expect(list.numbered).toEqual([]);
    expect(list.unnumbered.map((e) => e.fileName).sort()).toEqual(["メモ.txt", "取材ノート.txt"]);
  });
});

describe("validatePlainFile", () => {
  const existing = ["第01話_雨.txt", "解説_租界.txt", "Memo.txt"];

  it("正しい入力なら null", () => {
    expect(validatePlainFile("メモ", existing)).toBeNull();
  });

  it("題は必須（空・空白だけは断る）", () => {
    for (const t of ["", "   ", "　"]) {
      expect(validatePlainFile(t, existing)).not.toBeNull();
    }
  });

  it("使えない文字を含む題は断る（話数つきと同じ規則）", () => {
    for (const ch of ["\\", "/", ":", "*", "?", '"', "<", ">", "|", "\n", "\t", "\u0000"]) {
      expect(validatePlainFile(`あ${ch}い`, existing)).not.toBeNull();
    }
  });

  it("60 文字までは通り、61 文字は断る。前後の空白は数えない", () => {
    expect(validatePlainFile("あ".repeat(60), existing)).toBeNull();
    expect(validatePlainFile(` ${"あ".repeat(60)} `, existing)).toBeNull();
    expect(validatePlainFile("あ".repeat(61), existing)).not.toBeNull();
  });

  it("同じ名前が既にあれば断り、既存のファイル名を言う", () => {
    expect(validatePlainFile("解説_租界", existing)).toContain("解説_租界.txt");
  });

  it("大文字小文字の違いだけでも断る（Windows では同じファイル）", () => {
    const msg = validatePlainFile("memo", existing);
    expect(msg).toContain("Memo.txt");
    expect(validatePlainFile("MEMO", existing)).not.toBeNull();
  });

  it("題が同じでも拡張子が違えば別のファイル（メモ.md があっても メモ.txt は作れる）", () => {
    expect(validatePlainFile("メモ", ["メモ.md"])).toBeNull();
  });

  it("前後の空白を落とした名前で重複を見る", () => {
    expect(validatePlainFile("  解説_租界 ", existing)).not.toBeNull();
  });
});

describe("eolForNewEpisode", () => {
  const vaultOf = async (files: Record<string, string>) => {
    const v = new FakeVault(files);
    return { v, list: buildEpisodeList(await v.list("episodes")) };
  };

  it("話が無ければ CRLF", async () => {
    const { v, list } = await vaultOf({});
    expect(await eolForNewEpisode(v, "episodes", list)).toBe("\r\n");
  });

  it("一番大きい話数のファイルの改行に合わせる", async () => {
    const { v, list } = await vaultOf({
      "episodes/第01話_雨.txt": "あ\r\nい",
      "episodes/第02話_霧.txt": "あ\nい",
    });
    expect(await eolForNewEpisode(v, "episodes", list)).toBe("\n");
  });

  it("古い話が LF でも、最新が CRLF なら CRLF", async () => {
    const { v, list } = await vaultOf({
      "episodes/第01話_雨.txt": "あ\nい",
      "episodes/第02話_霧.txt": "あ\r\nい",
    });
    expect(await eolForNewEpisode(v, "episodes", list)).toBe("\r\n");
  });

  it("最新が空（改行が無い）なら判定できないので CRLF", async () => {
    const { v, list } = await vaultOf({ "episodes/第01話_雨.txt": "" });
    expect(await eolForNewEpisode(v, "episodes", list)).toBe("\r\n");
  });

  it("読めなければ CRLF", async () => {
    const { list } = await vaultOf({ "episodes/第01話_雨.txt": "あ\nい" });
    // 一覧には居るが読めない（消えた・権限切れ）状況
    expect(await eolForNewEpisode(new FakeVault({}), "episodes", list)).toBe("\r\n");
  });
});

describe("validateRename", () => {
  const names = ["第01話_霧.txt", "メモ.md"];
  it("拡張子を付けた名前で重複を見る。自分自身と、大文字小文字だけの変更は通す", () => {
    expect(validateRename("メモ.md", "第01話_霧", names)).toBeNull();
    expect(validateRename("a.txt", "第01話_霧", names)).toContain("既にあります");
    expect(validateRename("memo.txt", "Memo", ["memo.txt"])).toBeNull();
    expect(validateRename("a.txt", "MEMO", ["memo.txt"])).toContain("既にあります");
  });
  it("空・使えない文字・終わりのピリオド・長すぎる名前を断る", () => {
    for (const bad of ["", "　".trim(), "a/b", "a:b", "霧.", "あ".repeat(71)]) {
      expect(validateRename("a.txt", bad, names)).not.toBeNull();
    }
  });
  it("拡張子を分ける", () => {
    expect(splitExt("第1.5話.txt")).toEqual(["第1.5話", ".txt"]);
  });
});

describe("拡張子", () => {
  it(".md でも作れ、名前の重複は拡張子まで見る", () => {
    expect(newEpisodeFileName(3, "港", ".md")).toBe("第03話_港.md");
    expect(plainFileName("メモ", ".md")).toBe("メモ.md");
    expect(validatePlainFile("メモ", ["メモ.txt"], ".md")).toBeNull();
    expect(validatePlainFile("メモ", ["メモ.MD"], ".md")).toContain("既にあります");
  });
  it("改名で拡張子を変えるときも、変えた先の重複を見る", () => {
    expect(validateRename("メモ.txt", "メモ", ["メモ.txt"], ".md")).toBeNull();
    expect(validateRename("メモ.txt", "メモ", ["メモ.txt", "メモ.md"], ".md")).toContain("既にあります");
  });
});

describe("validateFolderName", () => {
  it("ふつうの名前は通す", () => {
    expect(validateFolderName("灯台の町")).toBeNull();
    expect(validateFolderName(" 第二部 ", ["第一部"])).toBeNull();
  });

  it("Windows で使えない名前と、あとで見えなくなる名前を断る", () => {
    for (const bad of ["", " ", "a/b", "a:b", ".hidden", "終わり.", "CON", "nul.txt", "COM1", "node_modules", "あ".repeat(61)]) {
      expect(validateFolderName(bad), bad).not.toBeNull();
    }
  });

  it("大文字小文字だけ違う同名も断る", () => {
    expect(validateFolderName("Part1", ["part1"])).toBe("part1 は既にあります");
  });
});

describe("Windows が使っている名前", () => {
  it("話数なしの題では断る（Windows 10 では NUL.txt に書いた字が残らない）", () => {
    for (const t of ["NUL", "con", "Aux", "COM1", "lpt9", "nul.下書き"]) {
      expect(validatePlainFile(t, [])).not.toBeNull();
    }
    expect(validatePlainFile(".隠し", [])).not.toBeNull();
    // 似ているだけの名前は通す
    expect(validatePlainFile("NULL", [])).toBeNull();
    expect(validatePlainFile("console", [])).toBeNull();
  });
  it("改名でも断る", () => {
    expect(validateRename("メモ.txt", "NUL", ["メモ.txt"])).not.toBeNull();
    expect(validateRename("メモ.txt", "prn", ["メモ.txt"])).not.toBeNull();
    expect(validateRename("メモ.txt", "第1話_NUL", ["メモ.txt"])).toBeNull();
  });
});
