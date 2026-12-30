import { describe, expect, it } from "vitest";
import { loadView } from "./viewPref";

const has = (v: string | null) => ({ getItem: () => v });

describe("loadView", () => {
  it("記憶が無い・壊れているなら横書き・小説家になろう", () => {
    for (const raw of [null, "{", "3", "{}"]) expect(loadView(has(raw))).toEqual({ vertical: false, formatId: "narou" });
  });
  it("覚えた向きと判型で開く", () => {
    expect(loadView(has('{"vertical":false,"formatId":"kakuyomu"}'))).toEqual({ vertical: false, formatId: "kakuyomu" });
  });
  it("縦書きには投稿サイトの幅を残さない", () => {
    expect(loadView(has('{"vertical":true,"formatId":"narou"}'))).toEqual({ vertical: true, formatId: "free" });
  });
});
