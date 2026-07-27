/**
 * 确定性整数哈希：把 (blockRow, blockCol) 映射到 [0, slotCount) 的一个"槽位"。
 *
 * 这是让盲水印天生抗缩放的关键设计：每个 8x8 块该负责哪一位消息比特，
 * 只由它自己的行列号和图片当前的块总数决定，不依赖"记住原图多大"。
 * 提取时不管图片被缩放成什么尺寸，重新按当前尺寸切块、重新算一遍哈希，
 * 每个比特依然能从"落在同一槽位"的所有块里做多数投票——不需要任何
 * 边信道信息，也不需要图片保持原始分辨率。
 *
 * 代价：块内容在缩放后已经是重采样过的新内容，哈希本身不提供抗缩放的
 * "信号存活"保证，只提供"该找哪些块投票"的对齐——真正的抗性来自
 * 嵌入强度 + 冗余投票数量，见 blockWatermark.ts。
 */
export function blockSlot(row: number, col: number, slotCount: number, seed: number): number {
  let h = (Math.imul(row, 0x1f1f1f1f) ^ Math.imul(col, 0x2c2c57ed) ^ seed) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h % slotCount;
}

/** 固定种子，写死在代码里而不是运行时生成——嵌入和提取必须用同一个种子。 */
export const WATERMARK_SEED = 0x5eed1234;
