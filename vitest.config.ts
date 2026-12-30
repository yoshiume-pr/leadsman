import { defineConfig } from "vitest/config";

// src/lib/ の純粋関数だけを対象にする。画面は目で確かめる（設計書 9節）。
// ブラウザの API に触れる fsAccess.ts はここでは動かない——実物の挙動は
// 作者の手元でしか確かめられないので、手順書（Task 9）に落とす。
export default defineConfig({
  test: {
    include: ["src/lib/**/*.test.ts"],
  },
});
