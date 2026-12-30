import { describe, expect, it } from "vitest";
import { findAll, matchFrom, replaceAll, stepMatch } from "./search";

describe("findAll", () => {
  it("重ならずに左から拾う", () => {
    expect(findAll("ああああ", "ああ")).toEqual([0, 2]);
    expect(findAll("霧の港", "海")).toEqual([]);
    expect(findAll("霧", "")).toEqual([]);
  });
  it("記号も正規表現ではなく字として探す", () => {
    expect(findAll("｜霧《きり》a.c abc", "a.c")).toEqual([6]);
    expect(findAll("ＡA", "A")).toEqual([1]);
  });
});

describe("matchFrom / stepMatch", () => {
  it("カーソルから後ろの最初。無ければ先頭へ", () => {
    expect(matchFrom([3, 9], 4)).toBe(1);
    expect(matchFrom([3, 9], 3)).toBe(0);
    expect(matchFrom([3, 9], 10)).toBe(0);
    expect(matchFrom([], 0)).toBe(-1);
  });
  it("端で反対側へ回る", () => {
    expect(stepMatch(3, 2, 1)).toBe(0);
    expect(stepMatch(3, 0, -1)).toBe(2);
    expect(stepMatch(0, -1, 1)).toBe(-1);
  });
});

describe("replaceAll", () => {
  it("置き換える字の $ を特別扱いしない", () => {
    expect(replaceAll("霧と霧", "霧", "$&")).toBe("$&と$&");
  });
  it("置き換えた結果をもう一度探さない。空なら消す", () => {
    expect(replaceAll("ああ", "あ", "ああ")).toBe("ああああ");
    expect(replaceAll("霧の港", "霧", "")).toBe("の港");
    expect(replaceAll("霧", "", "x")).toBe("霧");
  });
});
