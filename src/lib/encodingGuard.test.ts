import { describe, expect, it } from "vitest";
import { looksUndecodable } from "./encodingGuard";

describe("looksUndecodable", () => {
  it("置換文字（U+FFFD）が 1 つでもあれば読めなかったと判断する", () => {
    expect(looksUndecodable("霧が�舐めた")).toBe(true);
  });
  it("ふつうの日本語は通す", () => {
    expect(looksUndecodable("　|舷側《げんそく》を霧が舐めた。\r\n")).toBe(false);
  });
  it("空は通す", () => {
    expect(looksUndecodable("")).toBe(false);
  });
});
