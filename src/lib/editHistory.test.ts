import { describe, expect, it } from "vitest";
import { EditHistory, MAX_EDITS, MERGE_MS, diff, type EditInput } from "./editHistory";

/** 本文とカーソルを持つ、打つ人の模型。 */
class Typist {
  text: string;
  caret: number;
  now = 0;
  readonly h = new EditHistory();
  constructor(text = "") {
    this.text = text;
    this.caret = text.length;
    this.h.reset(text);
  }
  put(next: string, after: number, more: Partial<EditInput<unknown>> = {}) {
    this.h.record(this.text, next, { before: [this.caret, this.caret], after, now: this.now, ...more });
    this.text = next;
    this.caret = after;
  }
  type(s: string, more = {}) {
    for (const c of s) this.put(this.text.slice(0, this.caret) + c + this.text.slice(this.caret), this.caret + 1, more);
  }
  back() {
    this.put(this.text.slice(0, this.caret - 1) + this.text.slice(this.caret), this.caret - 1);
  }
  undo() {
    const r = this.h.undo(this.text);
    if (r) [this.text, this.caret] = [r.text, r.select[0]];
    return this.text;
  }
  redo() {
    const r = this.h.redo(this.text);
    if (r) [this.text, this.caret] = [r.text, r.select[0]];
    return this.text;
  }
}

describe("diff", () => {
  it("変わった所だけ。同じ字が続いても重ねない", () => {
    expect(diff("霧の港", "霧の朝の港")).toEqual({ at: 2, del: "", ins: "朝の" });
    expect(diff("ああ", "あああ")).toEqual({ at: 2, del: "", ins: "あ" });
    expect(diff("あああ", "あ")).toEqual({ at: 1, del: "ああ", ins: "" });
  });
});

describe("EditHistory", () => {
  it("続けて打った字は一つ。間が空く・改行・消すで分かれる", () => {
    const t = new Typist();
    t.type("abc");
    t.now += MERGE_MS;
    t.type("de");
    t.type("\n");
    t.type("f");
    t.back();
    expect(t.undo()).toBe("abcde\nf");
    expect(t.undo()).toBe("abcde\n");
    expect(t.undo()).toBe("abcde");
    expect(t.undo()).toBe("abc");
    expect(t.undo()).toBe("");
    expect(t.h.canUndo).toBe(false);
    for (let i = 0; i < 5; i++) t.redo();
    expect(t.text).toBe("abcde\n");
    expect(t.h.canRedo).toBe(false);
  });

  it("別の場所で打ったら分かれる", () => {
    const t = new Typist("一二三");
    t.type("a");
    t.caret = 0;
    t.type("b");
    expect(t.undo()).toBe("一二三a");
  });

  it("変換は途中の字を残さず一回で一つ。次の変換とは混ぜない", () => {
    const t = new Typist("霧");
    t.put("霧m", 2, { composition: 1 });
    t.now += 60_000; // 候補を選ぶのに時間がかかっても
    t.put("霧みなと", 4, { composition: 1 });
    t.put("霧港", 2, { composition: 1 });
    t.put("霧港の", 3, { composition: 2 });
    expect(t.undo()).toBe("霧港");
    expect(t.undo()).toBe("霧");
    expect(t.redo()).toBe("霧港");
  });

  it("変換を取り消したら何も残らない", () => {
    const t = new Typist("霧");
    t.put("霧み", 2, { composition: 1 });
    t.put("霧", 1, { composition: 1 });
    expect(t.h.canUndo).toBe(false);
  });

  it("一括の操作をまたいで何度でも行き来できる", () => {
    const t = new Typist("霧と霧");
    t.type("。");
    t.put("海と海。", 0, { label: "すべて置換", meta: "見ていた所" });
    t.type("x");
    expect(t.undo()).toBe("海と海。");
    const r = t.h.undo(t.text)!;
    expect([r.text, r.edit.label, r.edit.meta]).toEqual(["霧と霧。", "すべて置換", "見ていた所"]);
    t.text = r.text;
    expect(t.undo()).toBe("霧と霧");
    expect([t.redo(), t.redo(), t.redo()]).toEqual(["霧と霧。", "海と海。", "x海と海。"]);
  });

  it("どこから打ったか分からない入力は、変わった所へカーソルを戻す", () => {
    const h = new EditHistory();
    h.reset("一二三");
    h.record("一二三", "一印二三", { after: 2, now: 0 });
    expect(h.undo("一印二三")?.select).toEqual([1, 1]);
  });

  it("戻してから打つと、進む先は消える", () => {
    const t = new Typist();
    t.type("a");
    t.undo();
    t.type("b");
    expect(t.h.canRedo).toBe(false);
    expect(t.undo()).toBe("");
  });

  it("別の話の本文には、前の話の履歴を当てない", () => {
    const t = new Typist();
    t.type("前の話");
    expect(t.h.undo("別の話")).toBeNull();
    expect(t.h.canUndo).toBe(false);
  });

  it("古いものから捨て、残りは正しく戻る", () => {
    const t = new Typist();
    for (let i = 0; i < MAX_EDITS + 5; i++) t.type("a", { alone: true });
    let n = 0;
    while (t.h.canUndo) { t.undo(); n++; }
    expect(n).toBe(MAX_EDITS);
    expect(t.text).toBe("aaaaa");
  });
});
