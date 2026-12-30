import { saveFileAs } from "../saveFileAs";
import { L } from "../i18n";

/**
 * 書き出した .docx を保存する。**どこに置くかは毎回作者に選ばせる**（保存の窓。lib/saveFileAs.ts）。
 * 原稿のフォルダには勝手に書かない。取り消されたら null。保存できたら置いた場所
 * （ブラウザ版はファイル名だけ）を返す。
 */
export async function saveDocxFile(bytes: Uint8Array, fileName: string, dirHint?: string): Promise<string | null> {
  const type = {
    description: L("Word 文書", "Word document"),
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
  } as const;
  return (await saveFileAs(bytes, fileName, type, dirHint))?.label ?? null;
}
