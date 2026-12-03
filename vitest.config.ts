import { defineConfig } from "vitest/config";

// 单测目标全是纯 TS 模块（核心算法 + 不碰 DOM 的流水线部分），不需要 jsdom。
// 真正碰 Canvas 的那几个文件（canvasUtils.ts 等）没有可靠的无头 Canvas 环境
// 能装（试过 node-canvas，这台机器缺 pixman/cairo 系统库，编译失败）——
// 这部分改成类型检查 + 人工审查兜底，README/交付报告里如实写了这个覆盖缺口。
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/unit/**/*.test.ts"],
  },
});
