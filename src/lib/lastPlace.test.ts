import { describe, expect, it } from "vitest";
import {
  MAX_PLACES, loadFilePlace, loadLastOpened, parsePlaces, placeKey, saveFilePlace, saveLastOpened,
} from "./lastPlace";
import { FakeVault } from "./vault";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const v = new FakeVault();

describe("lastPlace", () => {
  it("最後に開いていた話と、話ごとの場所を別々に覚える", () => {
    const s = memory();
    saveFilePlace(v, "episodes/a.txt", { caret: 10, line: 2, k: 1 }, s);
    saveFilePlace(v, "episodes/b.txt", { caret: 5, line: 0, k: 0 }, s);
    saveLastOpened(v, "episodes", "a.txt", s);
    expect(loadLastOpened(v, s)).toEqual({ dir: "episodes", file: "a.txt" });
    expect(loadFilePlace(v, "episodes/a.txt", s)).toEqual({ caret: 10, line: 2, k: 1 });
    expect(loadFilePlace(v, "episodes/無い.txt", s)).toBeNull();
  });

  it("上限を超えたら古いものから捨てる", () => {
    const s = memory();
    for (let i = 0; i <= MAX_PLACES; i++) saveFilePlace(v, `${i}.txt`, { caret: i, line: 0, k: 0 }, s);
    expect(loadFilePlace(v, "0.txt", s)).toBeNull();
    expect(loadFilePlace(v, "1.txt", s)?.caret).toBe(1);
  });

  it("壊れた保存値は、壊れた項目だけ捨てる", () => {
    expect(parsePlaces("{")).toEqual({ last: null, files: [] });
    expect(parsePlaces('{"last":{"dir":1},"files":[["a",{"caret":-1,"line":0,"k":0}],["b",{"caret":1,"line":0,"k":0}]]}'))
      .toEqual({ last: null, files: [["b", { caret: 1, line: 0, k: 0 }]] });
  });

  it("記憶が使えなくても投げない", () => {
    const bad = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(() => saveLastOpened(v, "", null, bad)).not.toThrow();
    expect(loadLastOpened(v, bad)).toBeNull();
  });

  it("デスクトップ版は絶対パスで分ける（同名の別フォルダを混ぜない）", () => {
    expect(placeKey({ name: "本文", rootPath: "C:\\a\\本文" } as never)).not.toBe(
      placeKey({ name: "本文", rootPath: "C:\\b\\本文" } as never)
    );
  });
});
