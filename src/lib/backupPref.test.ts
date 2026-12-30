import { describe, expect, it } from "vitest";
import { KEEP_BACKUPS_KEY, loadKeepBackups, saveKeepBackups } from "./backupPref";

function fakeStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("控えを残すかの記憶", () => {
  it("何も覚えていなければ残す", () => {
    expect(loadKeepBackups(fakeStorage())).toBe(true);
  });

  it("切ったことを覚えていて、次も切れている。戻せば残す", () => {
    const s = fakeStorage();
    saveKeepBackups(false, s);
    expect(loadKeepBackups(s)).toBe(false);
    saveKeepBackups(true, s);
    expect(loadKeepBackups(s)).toBe(true);
  });

  it("知らない値や、読めない置き場では残す側に倒す（戻す手を黙って失わない）", () => {
    expect(loadKeepBackups(fakeStorage({ [KEEP_BACKUPS_KEY]: "???" }))).toBe(true);
    expect(loadKeepBackups({ getItem: () => { throw new Error("使えない"); } })).toBe(true);
    expect(loadKeepBackups(undefined)).toBe(true);
  });
});
