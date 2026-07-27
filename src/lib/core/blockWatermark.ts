/**
 * 路线 b：自研 8x8 分块 DCT 中频系数关系盲水印。
 *
 * 原理（Koch-Zhao 系数关系量化，经典抗 JPEG 手法）：每个 8x8 块选三对
 * 中频系数（(1,2)/(2,1)、(1,3)/(3,1)、(2,3)/(3,2)），强制每对里两个系数的
 * "谁大谁小"关系带足够安全边距地编码一个比特；JPEG 重新量化时，同一频率
 * 位置用同一个量化步长处理这对系数，只要边距 > 量化引入的扰动，大小关系
 * 就不会翻转。三对同时投票，给块内冗余；每一位消息又在整张图的很多块上
 * 重复编码（见 hash.ts 的槽位分配），给跨块冗余；提取时两层都做多数投票。
 *
 * 只动 Y（亮度）：YCbCr 里 Y 对 JPEG 量化最不敏感（色度通道量化更粗、
 * 还常被 4:2:0 子采样），肉眼对亮度的中频扰动也没有对色度那么敏感。
 * colorspace.ts 顶部注释解释了为什么"改 Y 写回 RGB"不需要真的算 YCbCr。
 *
 * 这个模块不碰 DOM / Canvas，只认 { data: Uint8ClampedArray, width, height }
 * 这个最小结构——浏览器 canvas 的 ImageData 和 Node 侧 node-canvas /
 * 手工构造的对象都满足这个结构，所以 test/node 下的攻击测试脚本和浏览器
 * 里跑的是完全同一份提取代码，不是"照着抄一遍"。
 */

import { dct2d, idct2d, BLOCK_SIZE } from './dct';
import { rgbToY, clamp255 } from './colorspace';
import { blockSlot, WATERMARK_SEED } from './hash';
import { buildFrameBits, parseFrameBits, TOTAL_FRAME_BITS, MAX_PAYLOAD_BYTES } from './textCodec';

export interface PixelBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface EmbedOptions {
  /** 相对默认强度的倍数。1 = 默认档；高级面板可调，越大越抗压缩、失真也越明显。 */
  strength?: number;
}

export interface EmbedResult {
  image: PixelBuffer;
  truncated: boolean;
  usedBytes: number;
  usedText: string;
  capacityBytes: number;
  blockRows: number;
  blockCols: number;
  averageRedundancy: number;
}

export interface ExtractResult {
  valid: boolean;
  text: string;
  byteLength: number;
  /** 粗略置信度，0..1，仅供 UI 参考，不是严格的统计量。 */
  confidence: number;
  blockRows: number;
  blockCols: number;
}

/**
 * 默认嵌入强度（DCT 系数差值的最小安全边距）。数值来自 test/node 攻击实测
 * 调参，见 README。
 *
 * 实测：delta=10 左右重压缩 q0.6 就开始大面积失败，delta>=17 已经能稳定
 * 100% 通过两条硬门槛。这里选 20，在安全区间里但不是拍到区间中段最高处——
 * 权衡的另一头是肉眼可见度：把嵌入前后的图片直接（不经 JPEG）目视对比，
 * 大面积纯色/极简渐变这类完全没有天然纹理的区域上，delta 越大扰动纹路越
 * 明显（delta=28 时 PSNR≈35.3dB 且纹路清晰可辨；delta=20 时 PSNR≈38.2dB，
 * 纹路淡但仍在仔细看时可辨）；纹理丰富的内容（照片、带光影层次的插画）
 * 因为自带遮蔽效应，同样强度下基本看不出来。选 20 是"贴着够用的强度、
 * 不为了更大安全边际去牺牲画质"的折中，纯色测试图这种最不利情形下也没有
 * 完全隐形——这一点在 README「已知限制」里如实写了，没有粉饰成"肉眼绝对
 * 无感"。
 */
export const DEFAULT_DELTA = 20;

/** 单张图能装下的水印文本上限（UTF-8 字节），固定值，与图片尺寸无关。 */
export const CAPACITY_BYTES = MAX_PAYLOAD_BYTES;

/**
 * 冗余投票数低于这个值就认为不可靠，UI 应提示"图片过小"并跳过暗水印。
 *
 * 实测校准过（不是拍脑袋数）：q0.6 重压缩这个门槛在冗余度约 2.5x 和 3.7x
 * 之间有一个陡峭的悬崖——2.5x 十次全灭、3.7x 十次全过，中间没有缓坡。
 * 直接把阈值卡在悬崖边缘（比如设成 3）风险太大，不同内容/不同种子测出来的
 * 悬崖位置会有点抖动。这里选 6，对应大约 400x300px 起（实测在这个尺寸上
 * q0.6 重压缩 8/8 全过，冗余度约 6.6x），离悬崖有安全边际。
 */
export const MIN_RELIABLE_REDUNDANCY = 6;

const PAIRS: ReadonlyArray<readonly [readonly [number, number], readonly [number, number]]> = [
  [
    [1, 2],
    [2, 1],
  ],
  [
    [1, 3],
    [3, 1],
  ],
  [
    [2, 3],
    [3, 2],
  ],
];

function idx(u: number, v: number): number {
  return u * BLOCK_SIZE + v;
}

function extractBlockY(
  data: Uint8ClampedArray,
  width: number,
  px: number,
  py: number,
  out: Float64Array
): void {
  for (let ly = 0; ly < BLOCK_SIZE; ly++) {
    const rowOff = ((py + ly) * width + px) * 4;
    for (let lx = 0; lx < BLOCK_SIZE; lx++) {
      const o = rowOff + lx * 4;
      out[ly * BLOCK_SIZE + lx] = rgbToY(data[o], data[o + 1], data[o + 2]);
    }
  }
}

export function computeBlockGrid(width: number, height: number): { rows: number; cols: number } {
  return { rows: Math.floor(height / BLOCK_SIZE), cols: Math.floor(width / BLOCK_SIZE) };
}

/** 给定图片尺寸，估算平均每比特能拿到多少块投票（嵌入前就能算，用于 UI 提示）。 */
export function estimateRedundancy(width: number, height: number): number {
  const { rows, cols } = computeBlockGrid(width, height);
  return (rows * cols) / TOTAL_FRAME_BITS;
}

export function embedWatermark(image: PixelBuffer, text: string, opts: EmbedOptions = {}): EmbedResult {
  const strength = opts.strength ?? 1;
  const delta = DEFAULT_DELTA * strength;
  const { width, height, data } = image;
  const out = new Uint8ClampedArray(data); // 拷贝一份，不改调用方传进来的原图
  const { rows, cols } = computeBlockGrid(width, height);

  const frame = buildFrameBits(text);
  const slotCounts = new Int32Array(TOTAL_FRAME_BITS);
  const yBlock = new Float64Array(64);

  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const slot = blockSlot(br, bc, TOTAL_FRAME_BITS, WATERMARK_SEED);
      slotCounts[slot]++;
      const bit = frame.bits[slot];
      const px = bc * BLOCK_SIZE;
      const py = br * BLOCK_SIZE;

      extractBlockY(out, width, px, py, yBlock);
      const coeffs = dct2d(yBlock);

      for (const [pa, pb] of PAIRS) {
        const ia = idx(pa[0], pa[1]);
        const ib = idx(pb[0], pb[1]);
        const diff = coeffs[ia] - coeffs[ib];
        const targetSign = bit === 1 ? 1 : -1;
        if (targetSign * diff < delta) {
          const newDiff = targetSign * delta;
          const change = newDiff - diff;
          coeffs[ia] += change / 2;
          coeffs[ib] -= change / 2;
        }
      }

      const newBlock = idct2d(coeffs);
      for (let ly = 0; ly < BLOCK_SIZE; ly++) {
        const rowOff = ((py + ly) * width + px) * 4;
        for (let lx = 0; lx < BLOCK_SIZE; lx++) {
          const o = rowOff + lx * 4;
          const dY = newBlock[ly * BLOCK_SIZE + lx] - yBlock[ly * BLOCK_SIZE + lx];
          out[o] = clamp255(out[o] + dY);
          out[o + 1] = clamp255(out[o + 1] + dY);
          out[o + 2] = clamp255(out[o + 2] + dY);
        }
      }
    }
  }

  let totalVotes = 0;
  for (let i = 0; i < TOTAL_FRAME_BITS; i++) totalVotes += slotCounts[i];
  const averageRedundancy = TOTAL_FRAME_BITS > 0 ? totalVotes / TOTAL_FRAME_BITS : 0;

  return {
    image: { data: out, width, height },
    truncated: frame.truncated,
    usedBytes: frame.usedBytes,
    usedText: frame.usedText,
    capacityBytes: MAX_PAYLOAD_BYTES,
    blockRows: rows,
    blockCols: cols,
    averageRedundancy,
  };
}

export function extractWatermark(image: PixelBuffer): ExtractResult {
  const { width, height, data } = image;
  const { rows, cols } = computeBlockGrid(width, height);

  const slotScore = new Float64Array(TOTAL_FRAME_BITS);
  const yBlock = new Float64Array(64);

  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const slot = blockSlot(br, bc, TOTAL_FRAME_BITS, WATERMARK_SEED);
      const px = bc * BLOCK_SIZE;
      const py = br * BLOCK_SIZE;
      extractBlockY(data, width, px, py, yBlock);
      const coeffs = dct2d(yBlock);

      let blockVote = 0;
      for (const [pa, pb] of PAIRS) {
        const diff = coeffs[idx(pa[0], pa[1])] - coeffs[idx(pb[0], pb[1])];
        blockVote += Math.sign(diff);
      }
      slotScore[slot] += blockVote;
    }
  }

  const bits = new Uint8Array(TOTAL_FRAME_BITS);
  let marginSum = 0;
  for (let i = 0; i < TOTAL_FRAME_BITS; i++) {
    bits[i] = slotScore[i] > 0 ? 1 : 0;
    marginSum += Math.abs(slotScore[i]);
  }

  const parsed = parseFrameBits(bits);
  const avgMargin = TOTAL_FRAME_BITS > 0 ? marginSum / TOTAL_FRAME_BITS : 0;
  const confidence = Math.max(0, Math.min(1, avgMargin / 6));

  return {
    valid: parsed.valid,
    text: parsed.text,
    byteLength: parsed.byteLength,
    confidence,
    blockRows: rows,
    blockCols: cols,
  };
}

/**
 * 缩放攻击下的重同步搜索。
 *
 * 背景（实测记录见 README「已知限制」）：8x8 块 DCT 对块边界的相位极敏感——
 * 图片被等比缩放后，新的 8x8 网格几乎不会跟嵌入时的网格重合，哪怕只差
 * 几个像素，中频系数的大小关系也会被基本随机化，多数投票再多的块也救不回来
 * （实测：block 级准确率跌到接近 50%，即噪声水平，不是"变弱"而是"错位"）。
 * 唯一实测有效的办法是在提取时把图片缩放回"跟嵌入时对齐"的尺寸——实测容许
 * 误差窗口约 ±3~4 像素（见 README 数据）。
 *
 * 这里不去猜任意缩放比例（搜索空间太大，逐像素试不现实），而是"以本工具自己
 * 降采样预设的长边尺寸为锚点"去反推：假设验证图是从某个常见目标长边（比如
 * 本工具默认的 1600）缩放来的，算出反推的目标尺寸，重采样后再跑一次原生提取。
 * 命中依赖"被验证图确实来自本工具的常见预设"这个前提——不是通用的抗缩放
 * 方案，是一个针对性、但诚实披露适用范围的工程解。
 */
export const RESYNC_ANCHOR_LONG_EDGES = [1600, 2000, 1200, 2400, 800, 1080, 3000, 4000];
const RESYNC_JITTER_PX = [0, 3, -3, 6, -6, -9, 9];

export type ResampleFn = (
  image: PixelBuffer,
  width: number,
  height: number
) => PixelBuffer | Promise<PixelBuffer>;

export interface ResyncExtractResult extends ExtractResult {
  /** 是否是靠重同步搜索才找到的（false 表示原生分辨率直接命中，没走搜索）。 */
  resynced: boolean;
  /** 搜索尝试的候选数（含最初的原生一次）。 */
  attempts: number;
}

export async function extractWatermarkWithResync(
  image: PixelBuffer,
  resample: ResampleFn,
  anchors: number[] = RESYNC_ANCHOR_LONG_EDGES
): Promise<ResyncExtractResult> {
  let attempts = 1;
  const direct = extractWatermark(image);
  if (direct.valid) {
    return { ...direct, resynced: false, attempts };
  }

  const longEdge = Math.max(image.width, image.height);
  const tried = new Set<string>([`${image.width}x${image.height}`]);

  for (const anchor of anchors) {
    const scale = anchor / longEdge;
    if (scale < 0.2 || scale > 6 || Math.abs(scale - 1) < 0.002) continue;
    const baseW = Math.round(image.width * scale);
    const baseH = Math.round(image.height * scale);

    for (const jx of RESYNC_JITTER_PX) {
      const w = baseW + jx;
      if (w < 16) continue;
      const h = Math.max(16, Math.round(baseH * (w / baseW)));
      const key = `${w}x${h}`;
      if (tried.has(key)) continue;
      tried.add(key);

      attempts++;
      const resized = await resample(image, w, h);
      const result = extractWatermark(resized);
      if (result.valid) {
        return { ...result, resynced: true, attempts };
      }
    }
  }

  return { ...direct, resynced: false, attempts };
}
