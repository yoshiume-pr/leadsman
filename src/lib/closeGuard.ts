import { CONFLICT_CLOSE_MESSAGE } from "./externalChange";
import { isTauri } from "./tauriVault";
import { L } from "./i18n";

/**
 * 窓を閉じようとしたときの次の一手。
 * - close: そのまま閉じてよい（未保存が無い、または書けた）
 * - save:  未保存があり、まだ書いてみていない。先に保存する
 * - ask:   書こうとして失敗した。黙って閉じず、作者に訊く
 */
export type CloseDecision = "close" | "save" | "ask";

/**
 * pending: まだ書けていない本文があるか。
 * saveOk: 保存を試したあとの結果。まだ試していなければ undefined。
 */
export function decideOnClose(input: { pending: boolean; saveOk?: boolean }): CloseDecision {
  if (!input.pending) return "close";
  if (input.saveOk === undefined) return "save";
  return input.saveOk ? "close" : "ask";
}

/** 保存に失敗したまま閉じようとしたときに出す確認の文。 */
export function closeAskMessage(reason: string | undefined): string {
  return L(`保存できませんでした: ${reason ?? "理由は分かりません"}\n保存せずに閉じますか？`, `Could not save: ${reason ?? "unknown reason"}\nClose without saving?`);
}

/** handleCloseRequest が外の世界に頼むもの。テストでは偽物を渡す。 */
export interface CloseDeps {
  /** まだ書けていない本文があるか（App の pending.current !== null） */
  isDirty(): boolean;
  /** 書き込みの最中ならその終わりまで待つ。無ければすぐ返る */
  waitWriting(): Promise<void>;
  /** 自動保存のタイマーを止めて、いま書く */
  flush(): Promise<void>;
  /** 直近の保存失敗の理由 */
  lastError(): string | undefined;
  /**
   * 開いている話が外で書き換えられ、保存を止めている状態か。
   * この間は flush しても書けない（書かないのが正しい）ので、試さずに訊く。
   */
  isConflict(): boolean;
  /** 「閉じる／戻る」の確認。閉じる側が true */
  confirmClose(message: string): Promise<boolean>;
  /** 窓を閉じる（closeRequested を出し直さない方） */
  destroy(): Promise<void>;
}

/**
 * onCloseRequested の本体。Tauri の窓の ✕ は WebView2 では beforeunload を
 * 起こさず、窓がそのまま壊される。手動保存では本文が dirty のまま残るので、
 * ここで先に書かないと黙って消える。
 */
export async function handleCloseRequest(
  event: { preventDefault(): void },
  deps: CloseDeps,
): Promise<void> {
  // 書いている最中は pending が空になっている（save は書く前に空にする）。
  // それを「未保存なし」と読んで閉じると、書き込みの途中で窓が壊れる。
  // 先に終わりを待つ。失敗していれば pending が戻っているので、下で拾える。
  // preventDefault は await より前に呼ぶ（呼ばずに返ると窓は壊される）。
  event.preventDefault();
  await deps.waitWriting();

  let decision = decideOnClose({ pending: deps.isDirty() });
  const conflict = decision === "save" && deps.isConflict();
  if (conflict) {
    // 外の版を上書きしないために保存を止めている。書き直す手は作者にしか選べないので、
    // 書こうとせず、そのまま訊く（「戻る」なら状態欄の二つのボタンで解決できる）
    decision = "ask";
  } else if (decision === "save") {
    await deps.flush();
    decision = decideOnClose({ pending: deps.isDirty(), saveOk: !deps.isDirty() });
  }
  if (decision === "ask") {
    // 理由はステータスバーにも残っている。「戻る」ならそのまま編集を続けられる
    const message = conflict ? CONFLICT_CLOSE_MESSAGE() : closeAskMessage(deps.lastError());
    if (!(await deps.confirmClose(message))) return;
  }
  // close() ではなく destroy()：close() は closeRequested をもう一度出すので、
  // この関数が再び呼ばれて閉じられなくなる。destroy() は確認なしで窓を壊す。
  await deps.destroy();
}

/**
 * Tauri の窓に closeRequested の番人を付ける。ブラウザ版では何もしない
 * （そちらは App の beforeunload が担う）。返すのは外すための関数。
 * @tauri-apps/api は Tauri のときだけ読み込む（windowTitle と同じ作り）。
 */
export async function registerCloseGuard(
  deps: Omit<CloseDeps, "confirmClose" | "destroy">,
): Promise<() => void> {
  if (!isTauri()) return () => {};
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const { ask } = await import("@tauri-apps/plugin-dialog");
  const win = getCurrentWindow();
  return win.onCloseRequested((event) =>
    handleCloseRequest(event, {
      ...deps,
      confirmClose: (message) =>
        ask(message, { title: "Leadsman", kind: "warning", okLabel: L("閉じる", "Close"), cancelLabel: L("戻る", "Go back") }),
      destroy: () => win.destroy(),
    }),
  );
}
