import { describe, expect, it } from "vitest";
import { forgetLastFolder, LAST_FOLDER_KEY, loadLastFolder, rememberVault, saveLastFolder } from "./lastFolder";
import { FakeVault } from "./vault";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

const throwing = {
  getItem: () => { throw new DOMException("blocked", "SecurityError"); },
  setItem: () => { throw new DOMException("blocked", "SecurityError"); },
  removeItem: () => { throw new DOMException("blocked", "SecurityError"); },
};

describe("前回のフォルダの記憶", () => {
  it("何も無ければ null", () => {
    expect(loadLastFolder(memory())).toBeNull();
  });

  it("保存したパスを読み戻せる（日本語・Windows のパス）", () => {
    const s = memory();
    saveLastFolder("C:\\Users\\作者\\原稿", s);
    expect(s.getItem(LAST_FOLDER_KEY)).toBe("C:\\Users\\作者\\原稿");
    expect(loadLastFolder(s)).toBe("C:\\Users\\作者\\原稿");
  });

  it("忘れさせられる", () => {
    const s = memory();
    saveLastFolder("C:\\a", s);
    forgetLastFolder(s);
    expect(loadLastFolder(s)).toBeNull();
  });

  it("localStorage が投げても落ちない", () => {
    expect(loadLastFolder(throwing)).toBeNull();
    expect(() => saveLastFolder("C:\\a", throwing)).not.toThrow();
    expect(() => forgetLastFolder(throwing)).not.toThrow();
  });

  it("絶対パスを持つ Vault だけ覚える（ブラウザ版の Vault は覚えない）", () => {
    const s = memory();
    rememberVault(new FakeVault(), s);
    expect(loadLastFolder(s)).toBeNull();
    const desktop = Object.assign(new FakeVault(), { rootPath: "C:\\原稿" });
    rememberVault(desktop, s);
    expect(loadLastFolder(s)).toBe("C:\\原稿");
  });
});
