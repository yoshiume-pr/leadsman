import { describe, expect, it } from "vitest";
import { handleKeyAction } from "./handleKeys";

const key = (k: string, mods: Partial<{ shiftKey: boolean; ctrlKey: boolean }> = {}) => ({ key: k, shiftKey: false, ...mods });

describe("つかみしろのキー", () => {
  it("横に伸びるものは → で長く、← で短く。Shift で大きく", () => {
    expect(handleKeyAction(key("ArrowRight"), "horizontal", 16, 64)).toEqual({ kind: "step", delta: 16 });
    expect(handleKeyAction(key("ArrowLeft"), "horizontal", 16, 64)).toEqual({ kind: "step", delta: -16 });
    expect(handleKeyAction(key("ArrowRight", { shiftKey: true }), "horizontal", 16, 64)).toEqual({ kind: "step", delta: 64 });
    expect(handleKeyAction(key("ArrowDown"), "horizontal", 16, 64)).toBeNull();
  });
  it("縦に伸びるもの（縦書きの行）は ↓ で長く、↑ で短く", () => {
    expect(handleKeyAction(key("ArrowDown"), "vertical", 1, 5)).toEqual({ kind: "step", delta: 1 });
    expect(handleKeyAction(key("ArrowUp", { shiftKey: true }), "vertical", 1, 5)).toEqual({ kind: "step", delta: -5 });
    expect(handleKeyAction(key("ArrowRight"), "vertical", 1, 5)).toBeNull();
  });
  it("Home で元に戻す。Ctrl つきはほかの操作に譲る", () => {
    expect(handleKeyAction(key("Home"), "vertical", 1, 5)).toEqual({ kind: "reset" });
    expect(handleKeyAction(key("ArrowRight", { ctrlKey: true }), "horizontal", 16, 64)).toBeNull();
  });
});
