import { describe, expect, it } from "vitest";
import {
  clampCaret,
  classifyDiskText,
  decideExternalChange,
  externalReloadNote,
  externalTakenNote,
} from "./externalChange";

const mark = (mtimeMs: number, size = 10) => ({ mtimeMs, size });

describe("外での変更の判断", () => {
  it("更新時刻も大きさも同じなら何もしない（手入れの有無に関わらず）", () => {
    for (const hasUnsavedEdits of [false, true]) {
      expect(decideExternalChange({ loaded: mark(100), disk: mark(100), hasUnsavedEdits })).toBe("none");
    }
  });

  it("変わっていて手入れが無ければ読み直す", () => {
    expect(decideExternalChange({ loaded: mark(100), disk: mark(101), hasUnsavedEdits: false })).toBe("reload");
  });

  it("変わっていて手入れもあれば衝突（黙って上書きも読み直しもしない）", () => {
    expect(decideExternalChange({ loaded: mark(100), disk: mark(101), hasUnsavedEdits: true })).toBe("conflict");
  });

  it("大きさが同じでも更新時刻が違えば変わったとみなす", () => {
    expect(decideExternalChange({ loaded: mark(100, 42), disk: mark(105, 42), hasUnsavedEdits: true })).toBe("conflict");
  });

  it("1 ミリ秒の差も見逃さない（許容幅を取らない）", () => {
    expect(decideExternalChange({ loaded: mark(100), disk: mark(101), hasUnsavedEdits: false })).toBe("reload");
    expect(decideExternalChange({ loaded: mark(101), disk: mark(100), hasUnsavedEdits: false })).toBe("reload");
  });

  it("更新時刻が同じでも大きさが違えば変わったとみなす", () => {
    expect(decideExternalChange({ loaded: mark(100, 10), disk: mark(100, 11), hasUnsavedEdits: true })).toBe("conflict");
  });

  it("読み込み時の目印が無ければ判断しない（書き込みを止めない）", () => {
    expect(decideExternalChange({ loaded: null, disk: mark(100), hasUnsavedEdits: true })).toBe("none");
    expect(decideExternalChange({ loaded: null, disk: mark(100), hasUnsavedEdits: false })).toBe("none");
  });
});

describe("更新時刻だけ変わったファイルの見分け", () => {
  it("中身が同じなら、手入れの有無に関わらず変わっていない（時刻だけ触られた）", () => {
    for (const hasUnsavedEdits of [false, true]) {
      expect(classifyDiskText({ diskText: "本文", lastDiskText: "本文", hasUnsavedEdits })).toBe("none");
    }
  });

  it("中身が違って手入れが無ければ読み直す", () => {
    expect(classifyDiskText({ diskText: "外の版", lastDiskText: "本文", hasUnsavedEdits: false })).toBe("reload");
  });

  it("中身が違って手入れもあれば衝突", () => {
    expect(classifyDiskText({ diskText: "外の版", lastDiskText: "本文", hasUnsavedEdits: true })).toBe("conflict");
  });

  it("生の本文どうしで比べる：CRLF のディスクと LF の本文は別物として扱う", () => {
    // 呼ぶ側は applyEol を通した本文を渡す。LF に揃えた画面の本文を渡すと、CRLF の原稿が毎回「変わった」になる
    expect(classifyDiskText({ diskText: "あ\r\nい", lastDiskText: "あ\r\nい", hasUnsavedEdits: true })).toBe("none");
    expect(classifyDiskText({ diskText: "あ\r\nい", lastDiskText: "あ\nい", hasUnsavedEdits: false })).toBe("reload");
  });

  it("覚えている本文が無ければ、同じとは言えないので変わったとみなす（黙って上書きしない）", () => {
    expect(classifyDiskText({ diskText: "本文", lastDiskText: null, hasUnsavedEdits: true })).toBe("conflict");
    expect(classifyDiskText({ diskText: "", lastDiskText: null, hasUnsavedEdits: false })).toBe("reload");
  });

  it("空のファイルどうしは同じ", () => {
    expect(classifyDiskText({ diskText: "", lastDiskText: "", hasUnsavedEdits: true })).toBe("none");
  });
});

describe("一言と、キャレット", () => {
  it("時と分を 2 桁で出す", () => {
    expect(externalReloadNote(new Date(2026, 9, 18, 9, 5))).toBe("外で更新されたので読み直しました（09:05）");
    expect(externalTakenNote(new Date(2026, 9, 18, 23, 59))).toBe("外の版を読み直しました（23:59）");
  });

  it("キャレットは新しい本文の長さに収める", () => {
    expect(clampCaret(5, 100)).toBe(5);
    expect(clampCaret(500, 100)).toBe(100);
    expect(clampCaret(-1, 100)).toBe(0);
    expect(clampCaret(Number.NaN, 100)).toBe(0);
    expect(clampCaret(3, 0)).toBe(0);
  });
});
