/**
 * RGB <-> 亮度（Y）。用的是 JPEG/JFIF 标准的 BT.601 全范围公式，
 * 和浏览器 JPEG 编码器内部做的是同一套系数——这样我们在算法里读到的
 * "亮度块"跟 JPEG 编码器真正拿去量化的亮度块尽量对齐。
 *
 * 只导出 rgbToY，没有 ycbcrToRgb，是故意的：BT.601 三个系数
 * (0.299, 0.587, 0.114) 之和恰好是 1，而 Cb/Cr 公式里 R/G/B 的系数之和
 * 恰好是 0（这是 YCbCr 设计上的性质，不是巧合）。也就是说，只要给 R、G、B
 * 三个通道同时加上同一个 delta，Cb、Cr 完全不变，Y 恰好变化 delta。
 * 于是"改 Y、保持色度不变、换算回 RGB"不需要真的算 Cb/Cr 再转回来，
 * 直接把 delta 加到原始 R/G/B 上、clamp 到 [0,255] 就是精确解，见
 * blockWatermark.ts 里的 applyLumaDelta。
 */

export function rgbToY(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}
