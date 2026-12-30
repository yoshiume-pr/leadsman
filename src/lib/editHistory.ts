/**
 * 編集面の「戻る・進む」（2026-12-29）。
 *
 * 以前はブラウザの textarea に任せていた。ところが全文を差し替える操作（すべて置換・
 * 空行を詰める・前の版に戻す）をまたぐと、ブラウザの履歴は使えなくなる。そこで、
 * 打った字も一括の操作も、同じ一本の履歴に載せる。
 *
 * 覚えるのは全文ではなく変わった所だけ。続けて打った字は一つにまとめる。
 * 日本語の変換は、確定するまでの途中の字を残さず、変換一回で一つ。
 */

export type Selection = readonly [start: number, end: number];

export interface Edit<M = unknown> {
  at: number;
  del: string;
  ins: string;
  /** 変える前に選んでいた範囲 */
  before: Selection;
  /** 変えた後のカーソル */
  after: number;
  /** 一括の操作の名前。打った字なら無い */
  label?: string;
  /** 呼ぶ側が一緒に覚えておくもの（見ていた位置など） */
  meta?: M;
}

export interface EditInput<M> {
  /** 省けば、変わった所から決める（どこから打ったか分からない入力） */
  before?: Selection;
  after: number;
  now: number;
  /** 日本語の変換中なら、その変換の番号。同じ番号は一つにまとめる */
  composition?: number;
  /** true なら前後とまとめない */
  alone?: boolean;
  label?: string;
  meta?: M;
}

/** 続けて打ったとみなす間 */
export const MERGE_MS = 1000;
/** 一つにまとめる字数の上限。長く打ち続けても、一度に戻る量を増やしすぎない */
export const MERGE_CHARS = 30;
export const MAX_EDITS = 2000;
/** 覚える字の合計の上限（UTF-16 の単位） */
export const MAX_CHARS = 8_000_000;

export function diff(a: string, b: string): { at: number; del: string; ins: string } {
  const short = Math.min(a.length, b.length);
  let at = 0;
  while (at < short && a.charCodeAt(at) === b.charCodeAt(at)) at++;
  let tail = 0;
  while (tail < short - at && a.charCodeAt(a.length - 1 - tail) === b.charCodeAt(b.length - 1 - tail)) tail++;
  return { at, del: a.slice(at, a.length - tail), ins: b.slice(at, b.length - tail) };
}

export class EditHistory<M = unknown> {
  private past: Edit<M>[] = [];
  private future: Edit<M>[] = [];
  private text = "";
  private chars = 0;
  /** 次の字をまとめてよい、いちばん新しい一件。base はその一件の前の全文 */
  private open: { base: string; now: number; composition?: number; kind: "ins" | "del" | "other" } | null = null;

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** 別の話を開いた・外の版を読み直した。前の本文へは戻さない（別の話に書き込まないため）。 */
  reset(text: string): void {
    this.text = text;
    this.past = [];
    this.future = [];
    this.chars = 0;
    this.open = null;
  }

  record(prev: string, next: string, input: EditInput<M>): void {
    // 知らないうちに本文が替わっていたら、古い履歴を当てない
    if (prev !== this.text) this.reset(prev);
    if (next === prev) return;
    const change = diff(prev, next);
    const kind = change.del === "" ? "ins" : change.ins === "" ? "del" : "other";
    this.future = [];
    const last = this.past[this.past.length - 1];
    if (this.open && last && this.merges(last, change, kind, input)) {
      const { base } = this.open;
      this.chars -= last.del.length + last.ins.length;
      this.past.pop();
      // 変換を取り消して元の本文に戻ったら、何も残さない
      if (base !== next) this.push({ ...last, ...diff(base, next), after: input.after });
      this.open = base === next ? null : { ...this.open, now: input.now };
    } else {
      const before = input.before ?? [change.at, change.at + change.del.length];
      this.push({ ...change, before, after: input.after, label: input.label, meta: input.meta });
      this.open = input.alone || input.label ? null : { base: prev, now: input.now, composition: input.composition, kind };
    }
    this.text = next;
  }

  private merges(last: Edit<M>, change: { del: string; ins: string }, kind: string, input: EditInput<M>): boolean {
    const open = this.open!;
    if (input.alone || input.label) return false;
    if (open.composition !== undefined || input.composition !== undefined) return open.composition === input.composition;
    return (
      kind !== "other" &&
      kind === open.kind &&
      input.now - open.now < MERGE_MS &&
      input.before !== undefined &&
      input.before[0] === input.before[1] &&
      input.before[0] === last.after &&
      !change.ins.includes("\n") &&
      !last.ins.includes("\n") &&
      last.ins.length + last.del.length < MERGE_CHARS
    );
  }

  private push(e: Edit<M>): void {
    this.past.push(e);
    this.chars += e.del.length + e.ins.length;
    while (this.past.length > 1 && (this.past.length > MAX_EDITS || this.chars > MAX_CHARS)) {
      const old = this.past.shift()!;
      this.chars -= old.del.length + old.ins.length;
    }
  }

  /** 一つ戻す。current がいまの本文と違えば、履歴を捨てて何もしない。 */
  undo(current: string): { text: string; select: Selection; edit: Edit<M> } | null {
    if (current !== this.text) this.reset(current);
    const e = this.past.pop();
    if (!e) return null;
    this.chars -= e.del.length + e.ins.length;
    this.future.push(e);
    this.open = null;
    this.text = this.text.slice(0, e.at) + e.del + this.text.slice(e.at + e.ins.length);
    return { text: this.text, select: e.before, edit: e };
  }

  redo(current: string): { text: string; select: Selection; edit: Edit<M> } | null {
    if (current !== this.text) this.reset(current);
    const e = this.future.pop();
    if (!e) return null;
    this.push(e);
    this.open = null;
    this.text = this.text.slice(0, e.at) + e.ins + this.text.slice(e.at + e.del.length);
    return { text: this.text, select: [e.after, e.after], edit: e };
  }
}
