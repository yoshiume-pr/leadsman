import { describe, expect, it } from "vitest";
import {
  Backups, KEEP_EVERY_MS, KEEP_LATEST, backupDir, entryName, expired, memoryFiles, parseEntryName, shouldKeep,
} from "./backup";
import { FakeVault } from "./vault";

const v = new FakeVault();
const P = "episodes/第01話_霧.txt";
const at = (min: number) => new Date(2026, 11, 29, 9, min);

describe("shouldKeep", () => {
  const long = "あ".repeat(1000);
  it("最初の上書きと、10 分たった後の上書きで残す", () => {
    expect(shouldKeep({ before: "a", after: "ab", lastKeptAt: null, now: 0 })).toBe(true);
    expect(shouldKeep({ before: "a", after: "ab", lastKeptAt: 0, now: KEEP_EVERY_MS - 1 })).toBe(false);
    expect(shouldKeep({ before: "a", after: "ab", lastKeptAt: 0, now: KEEP_EVERY_MS })).toBe(true);
  });
  it("本文が急に減るときは、間隔に関係なく残す", () => {
    expect(shouldKeep({ before: long, after: "", lastKeptAt: 0, now: 1 })).toBe(true);
    expect(shouldKeep({ before: long, after: long.slice(10), lastKeptAt: 0, now: 1 })).toBe(false);
  });
  it("空の本文・変わらない本文は残さない", () => {
    expect(shouldKeep({ before: "", after: "a", lastKeptAt: null, now: 0 })).toBe(false);
    expect(shouldKeep({ before: "a", after: "a", lastKeptAt: null, now: 0 })).toBe(false);
  });
});

describe("名前", () => {
  it("日時・字数・理由を名前に入れ、読み戻せる", () => {
    const n = entryName(at(5), 12612, "上書きの前");
    expect(n).toBe("20261229-090500-000_12612字_上書きの前.txt");
    expect(parseEntryName(n)).toEqual({ name: n, at: at(5), chars: 12612, why: "上書きの前" });
    expect(parseEntryName("書きかけ.txt")).toBeNull();
  });
  it("別のフォルダの同名の話を混ぜない。大文字小文字の違いは同じとみなす", () => {
    const r = (rootPath: string) => ({ name: "x", rootPath });
    expect(backupDir(r("C:\\a"), P)).not.toBe(backupDir(r("C:\\b"), P));
    expect(backupDir(r("C:\\A"), P)).toBe(backupDir(r("c:\\a"), P));
    expect(backupDir(v, P)).toMatch(/^第01話_霧_[0-9a-f]{16}$/);
  });
});

describe("expired", () => {
  it("新しい 20 個は残し、それより古いものは一日一つ・30 日まで", () => {
    const e = (d: Date) => parseEntryName(entryName(d, 1, "x"))!;
    const recent = Array.from({ length: KEEP_LATEST }, (_, i) => e(at(59 - i)));
    const sameDay = e(at(1));
    const y1 = e(new Date(2026, 11, 28, 20));
    const y2 = e(new Date(2026, 11, 28, 10));
    const old = e(new Date(2026, 10, 1));
    expect(expired([...recent, sameDay, y1, y2, old], at(59))).toEqual([sameDay, y2, old]);
  });
});

describe("Backups", () => {
  it("上書きの前の本文が残り、読み戻せる", async () => {
    const b = new Backups(memoryFiles());
    await b.beforeWrite(v, P, "前\r\nの版", "新しい版", at(0));
    const [e] = await b.list(v, P);
    expect(e.why).toBe("上書きの前");
    expect(e.chars).toBe(3);
    expect(await b.read(v, P, e.name)).toBe("前\r\nの版");
  });

  it("書き込みの途中で落ちたら、書こうとしていた本文が控えに加わる", async () => {
    const files = memoryFiles();
    await new Backups(files).beforeWrite(v, P, "前", "書こうとした本文", at(0));
    const next = new Backups(files); // 開き直し
    expect(await next.recoverDraft(v, P, "", at(1))).toBe(true);
    const [e] = await next.list(v, P);
    expect(e.why).toBe("保存されなかった書きかけ");
    expect(await next.read(v, P, e.name)).toBe("書こうとした本文");
    expect(await next.recoverDraft(v, P, "", at(2))).toBe(false);
  });

  it("保存できていれば（改行の種類だけの違いも）何も言わない", async () => {
    const b = new Backups(memoryFiles());
    await b.saveDraft(v, P, "一\n二");
    expect(await b.recoverDraft(v, P, "一\r\n二")).toBe(false);
    await b.saveDraft(v, P, "三");
    await b.clearDraft(v, P);
    expect(await b.recoverDraft(v, P, "")).toBe(false);
  });

  it("同じ中身は続けて残さない", async () => {
    const b = new Backups(memoryFiles());
    await b.keep(v, P, "同じ", "a", at(0));
    await b.keep(v, P, "同じ", "b", at(1));
    expect(await b.list(v, P)).toHaveLength(1);
  });

  it("名前を変えたら控えも移る", async () => {
    const b = new Backups(memoryFiles());
    await b.keep(v, P, "本文", "a", at(0));
    await b.move(v, P, "episodes/第02話.txt");
    expect(await b.list(v, P)).toEqual([]);
    expect(await b.list(v, "episodes/第02話.txt")).toHaveLength(1);
  });

  it("一つ失敗しても、次の控えは動く", async () => {
    const files = memoryFiles();
    const write = files.write;
    let fail = true;
    files.write = async (...a) => { if (fail) throw new Error("容量"); return write(...a); };
    const b = new Backups(files);
    await expect(b.keep(v, P, "x", "a")).rejects.toThrow("容量");
    fail = false;
    await b.keep(v, P, "x", "a");
    expect(await b.list(v, P)).toHaveLength(1);
  });
});
