import { describe, expect, it } from "vitest";
import { isStillOpen } from "./openFile";
import type { Vault } from "./vault";

const a = { name: "作品A" } as Vault;
const b = { name: "作品B" } as Vault;

describe("isStillOpen（待つ間に移っていないか）", () => {
  it("同じフォルダの同じ話なら true", () => {
    expect(isStillOpen({ vault: a, dir: "episodes", file: "第1話.txt" }, a, "episodes/第1話.txt")).toBe(true);
    expect(isStillOpen({ vault: a, dir: "", file: "第1話.txt" }, a, "第1話.txt")).toBe(true);
  });
  it("フォルダが違えば、話の名前が同じでも false", () => {
    expect(isStillOpen({ vault: b, dir: "", file: "第1話.txt" }, a, "第1話.txt")).toBe(false);
  });
  it("話か階層が違えば false", () => {
    expect(isStillOpen({ vault: a, dir: "", file: "第2話.txt" }, a, "第1話.txt")).toBe(false);
    expect(isStillOpen({ vault: a, dir: "第二部", file: "第1話.txt" }, a, "第1話.txt")).toBe(false);
  });
  it("話を開いていなければ false", () => {
    expect(isStillOpen({ vault: a, dir: "", file: null }, a, "第1話.txt")).toBe(false);
  });
});
