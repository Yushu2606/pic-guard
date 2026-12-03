import { describe, it, expect } from "vitest";
import { blockSlot, WATERMARK_SEED } from "../../src/lib/core/hash";

describe("blockSlot", () => {
  it("相同输入总是产生相同输出（嵌入和提取必须用同一套映射）", () => {
    expect(blockSlot(10, 20, 272, WATERMARK_SEED)).toBe(blockSlot(10, 20, 272, WATERMARK_SEED));
  });

  it("输出永远落在 [0, slotCount) 范围内", () => {
    for (let r = 0; r < 50; r++) {
      for (let c = 0; c < 50; c++) {
        const slot = blockSlot(r, c, 272, WATERMARK_SEED);
        expect(slot).toBeGreaterThanOrEqual(0);
        expect(slot).toBeLessThan(272);
      }
    }
  });

  it("大量块的分布应该大致均匀（不是所有块都挤到同一个槽位）", () => {
    const slotCount = 272;
    const counts = new Array(slotCount).fill(0);
    const rows = 150;
    const cols = 200; // 对应约 1600x1200 的块数，30000 块
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        counts[blockSlot(r, c, slotCount, WATERMARK_SEED)]++;
      }
    }
    const total = rows * cols;
    const expected = total / slotCount;
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    // 不要求完美均匀，但不应该出现空槽位，也不应该出现某个槽位占比过大
    expect(min).toBeGreaterThan(0);
    expect(max).toBeLessThan(expected * 3);
  });
});
