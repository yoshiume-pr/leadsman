import { describe, expect, it } from "vitest";
import { closeAskMessage, decideOnClose, handleCloseRequest, type CloseDeps } from "./closeGuard";

describe("窓を閉じるときの判断", () => {
  it("未保存が無ければ閉じる", () => {
    expect(decideOnClose({ pending: false })).toBe("close");
  });
  it("未保存があって、まだ書いていなければ先に保存する", () => {
    expect(decideOnClose({ pending: true })).toBe("save");
  });
  it("書けたら閉じる、失敗したら訊く", () => {
    expect(decideOnClose({ pending: true, saveOk: true })).toBe("close");
    expect(decideOnClose({ pending: true, saveOk: false })).toBe("ask");
  });
});

describe("確認の文", () => {
  it("理由と問いを出す", () => {
    expect(closeAskMessage("第01話.txt: 書けません")).toBe(
      "保存できませんでした: 第01話.txt: 書けません\n保存せずに閉じますか？",
    );
  });
  it("理由が無くても文になる", () => {
    expect(closeAskMessage(undefined)).toContain("保存せずに閉じますか？");
  });
});

// 偽の環境。calls に呼ばれた順を残す
function setup(opts: {
  dirty: boolean;
  saveWorks?: boolean;
  confirm?: boolean;
  writing?: boolean;
  conflict?: boolean;
}) {
  const calls: string[] = [];
  let dirty = opts.dirty;
  const deps: CloseDeps = {
    isDirty: () => dirty,
    waitWriting: async () => { calls.push("wait"); },
    flush: async () => { calls.push("flush"); if (opts.saveWorks) dirty = false; },
    lastError: () => "書けません",
    isConflict: () => opts.conflict ?? false,
    confirmClose: async (m) => { calls.push(`ask:${m}`); return opts.confirm ?? false; },
    destroy: async () => { calls.push("destroy"); },
  };
  const event = { preventDefault: () => { calls.push("prevent"); } };
  return { calls, deps, event };
}

describe("closeRequested の処理", () => {
  it("未保存が無ければ保存せず閉じる", async () => {
    const { calls, deps, event } = setup({ dirty: false });
    await handleCloseRequest(event, deps);
    expect(calls).toEqual(["prevent", "wait", "destroy"]);
  });

  it("未保存は先に書いてから閉じる（訊かない）", async () => {
    const { calls, deps, event } = setup({ dirty: true, saveWorks: true });
    await handleCloseRequest(event, deps);
    expect(calls).toEqual(["prevent", "wait", "flush", "destroy"]);
  });

  it("書けなくて「閉じる」を選べば閉じる", async () => {
    const { calls, deps, event } = setup({ dirty: true, saveWorks: false, confirm: true });
    await handleCloseRequest(event, deps);
    expect(calls).toEqual([
      "prevent", "wait", "flush",
      "ask:保存できませんでした: 書けません\n保存せずに閉じますか？",
      "destroy",
    ]);
  });

  it("書けなくて「戻る」を選べば閉じない", async () => {
    const { calls, deps, event } = setup({ dirty: true, saveWorks: false, confirm: false });
    await handleCloseRequest(event, deps);
    expect(calls).not.toContain("destroy");
  });

  it("外で変更されて保存を止めているときは、書こうとせずに訊く", async () => {
    const { calls, deps, event } = setup({ dirty: true, saveWorks: true, conflict: true, confirm: true });
    await handleCloseRequest(event, deps);
    expect(calls).toEqual([
      "prevent", "wait",
      "ask:外で変更されたファイルに未保存の本文があります。保存せずに閉じますか？",
      "destroy",
    ]);
  });

  it("衝突中に「戻る」を選べば閉じない（未保存の本文を守る）", async () => {
    const { calls, deps, event } = setup({ dirty: true, conflict: true, confirm: false });
    await handleCloseRequest(event, deps);
    expect(calls).not.toContain("flush");
    expect(calls).not.toContain("destroy");
  });

  it("未保存が無ければ、衝突の印が残っていても閉じる", async () => {
    const { calls, deps, event } = setup({ dirty: false, conflict: true });
    await handleCloseRequest(event, deps);
    expect(calls).toEqual(["prevent", "wait", "destroy"]);
  });
});
