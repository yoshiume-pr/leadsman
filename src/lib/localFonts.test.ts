import { describe, expect, it } from "vitest";
import { tidyFonts } from "./localFonts";

describe("tidyFonts", () => {
  it("太さ違いをまとめ、縦書き用の別名と空の名前を除いて並べる", () => {
    const f = (family: string) => ({ family, label: family });
    expect(tidyFonts([f("B"), f("A"), f("A"), f("@A"), f(" ")]).map((x) => x.family)).toEqual(["A", "B"]);
  });
});
