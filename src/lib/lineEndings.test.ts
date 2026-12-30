import { describe, expect, it } from "vitest";
import { applyEol, detectEol } from "./lineEndings";

describe("detectEol", () => {
  it("CRLF のファイルは CRLF", () => {
    expect(detectEol("一行目\r\n二行目\r\n")).toBe("\r\n");
  });
  it("LF のファイルは LF", () => {
    expect(detectEol("一行目\n二行目\n")).toBe("\n");
  });
  it("改行が無ければ LF（新規に近い状態。後で他のファイルと揃える）", () => {
    expect(detectEol("一行だけ")).toBe("\n");
  });
  it("混在していれば CRLF に寄せる（作者の原稿は全部 CRLF）", () => {
    expect(detectEol("一\r\n二\n三")).toBe("\r\n");
  });
});

describe("applyEol", () => {
  it("textarea が LF に揃えた本文を、元の CRLF に戻す", () => {
    expect(applyEol("一\n二\n", "\r\n")).toBe("一\r\n二\r\n");
  });
  it("LF のファイルには何もしない", () => {
    expect(applyEol("一\n二\n", "\n")).toBe("一\n二\n");
  });
  it("既に CRLF の行を二重にしない", () => {
    expect(applyEol("一\r\n二\n", "\r\n")).toBe("一\r\n二\r\n");
  });
  it("記法には触れない", () => {
    expect(applyEol("　|舷側《げんそく》\n", "\r\n")).toBe("　|舷側《げんそく》\r\n");
  });
});

describe(".md など LF のファイルの保存", () => {
  it("LF のまま読んで、書き戻しても LF のまま（CRLF を持ち込まない）", () => {
    const onDisk = "# 序章\n\n｜戸田修《とだおさむ》は笑った。\n";
    // 読み込み時の判定を保存時に使う（App.tsx と同じ流れ）。textarea は LF に揃える
    const eol = detectEol(onDisk);
    const saved = applyEol(onDisk, eol);

    expect(eol).toBe("\n");
    expect(saved).toBe(onDisk);
    expect(saved).not.toContain("\r");
  });
});
