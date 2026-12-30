import { describe, expect, it } from "vitest";
import { canSaveNow, savedNote, saveStateLabel, shouldArmAutosave } from "./saveAction";

describe("保存ボタンを押せるか", () => {
  it("何も開いていなければ押せない", () => {
    expect(canSaveNow("dirty", null)).toBe(false);
    expect(canSaveNow("error", null)).toBe(false);
  });

  it("未保存と失敗のときだけ押せる（失敗は再試行になる）", () => {
    expect(canSaveNow("dirty", "第01話_あ.txt")).toBe(true);
    expect(canSaveNow("error", "第01話_あ.txt")).toBe(true);
  });

  it("衝突中も押せる（書かずに、止めている理由をもう一度見せる）", () => {
    expect(canSaveNow("conflict", "第01話_あ.txt")).toBe(true);
    expect(canSaveNow("conflict", null)).toBe(false);
  });

  it("保存済みと保存中は押せない（書くものが無い・二重に書かない）", () => {
    expect(canSaveNow("saved", "第01話_あ.txt")).toBe(false);
    expect(canSaveNow("saving", "第01話_あ.txt")).toBe(false);
  });
});

describe("保存しましたの一言", () => {
  it("時と分を 2 桁で出す", () => {
    expect(savedNote(new Date(2026, 9, 17, 9, 5))).toBe("保存しました（09:05）");
    expect(savedNote(new Date(2026, 9, 17, 23, 59))).toBe("保存しました（23:59）");
    expect(savedNote(new Date(2026, 9, 17, 0, 0))).toBe("保存しました（00:00）");
  });
});

describe("自動保存のタイマーを張るか", () => {
  it("自動保存で未保存のときだけ張る", () => {
    expect(shouldArmAutosave("dirty", "auto")).toBe(true);
    expect(shouldArmAutosave("saved", "auto")).toBe(false);
    expect(shouldArmAutosave("saving", "auto")).toBe(false);
    expect(shouldArmAutosave("error", "auto")).toBe(false);
  });

  it("衝突中は自動保存でも張らない（止めている保存を試し続けない）", () => {
    expect(shouldArmAutosave("conflict", "auto")).toBe(false);
    expect(shouldArmAutosave("conflict", "manual")).toBe(false);
  });

  it("手動保存では、未保存でも張らない", () => {
    expect(shouldArmAutosave("dirty", "manual")).toBe(false);
    expect(shouldArmAutosave("saved", "manual")).toBe(false);
    expect(shouldArmAutosave("saving", "manual")).toBe(false);
    expect(shouldArmAutosave("error", "manual")).toBe(false);
  });
});

describe("状態欄の文言", () => {
  it("自動保存は従来どおり", () => {
    expect(saveStateLabel("saved", "auto")).toBe("保存済み");
    expect(saveStateLabel("dirty", "auto")).toBe("未保存");
    expect(saveStateLabel("saving", "auto")).toBe("保存中");
    expect(saveStateLabel("error", "auto")).toBe("保存できませんでした");
  });

  it("衝突中は、モードによらず保存が止まっていると分かる", () => {
    expect(saveStateLabel("conflict", "auto")).toBe("外で変更あり（保存停止中）");
    expect(saveStateLabel("conflict", "manual")).toBe("外で変更あり（保存停止中）");
  });

  it("手動保存で未保存のときだけ Ctrl+S を案内する", () => {
    expect(saveStateLabel("dirty", "manual")).toBe("未保存（Ctrl+S で保存）");
    expect(saveStateLabel("saved", "manual")).toBe("保存済み");
    expect(saveStateLabel("saving", "manual")).toBe("保存中");
    expect(saveStateLabel("error", "manual")).toBe("保存できませんでした");
  });
});
