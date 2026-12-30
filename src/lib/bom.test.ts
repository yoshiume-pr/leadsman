import { expect, it } from "vitest";
import { keepBom, startsWithBom } from "./bom";

it("BOM つきだったファイルにだけ付け直し、二重には付けない", () => {
  expect(startsWithBom(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe(true);
  expect(startsWithBom(new Uint8Array([0xef, 0xbb]))).toBe(false);
  expect(keepBom("海", true)).toBe("\uFEFF海");
  expect(keepBom("海", false)).toBe("海");
  expect(keepBom("\uFEFF海", true)).toBe("\uFEFF海");
});
