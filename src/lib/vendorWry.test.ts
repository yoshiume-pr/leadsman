import { expect, it } from "vitest";
import raw from "../../src-tauri/Cargo.lock?raw";

/**
 * 日本語入力の変換窓の直し（src-tauri/vendor/wry）は、部品を足して tauri の版が上がると
 * **警告だけで黙って外れる**（2026-12-29 に一度起きた）。外れたら Cargo.lock に印が残るので、ここで止める。
 */
it("直した wry が使われている", () => {
  const lock = raw.replaceAll("\r\n", "\n");
  expect(lock).not.toContain("[[patch.unused]]");
  const wry = lock.split("[[package]]").filter((p) => p.includes('\nname = "wry"\n'));
  expect(wry).toHaveLength(1);
  // 手元の部品には取得元（source）が書かれない
  expect(wry[0]).not.toContain("source =");
});
