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
 *
 * v1.1：alpha 感知的块参与判定（画师圈半透明元素——光效/水感/液态质感——
 * 铺白底会把半透明区冲灰毁质感，所以加了"保留透明度"的 PNG 输出路径；
 * 这条路径下嵌入/提取都要认得"这个块该不该参与投票"，见下面 ALPHA_OPAQUE_
 * THRESHOLD 和 blockParticipates 的说明）。
 */

import { dct2d, idct2d, BLOCK_SIZE } from "./dct";
import { rgbToY, clamp255 } from "./colorspace";
import { blockSlot, WATERMARK_SEED } from "./hash";
import { buildFrameBits, parseFrameBits, TOTAL_FRAME_BITS, MAX_PAYLOAD_BYTES } from "./textCodec";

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
  /** true 表示因为参与嵌入的块（冗余）不够，本次没有真的嵌入——image 是原图的原样拷贝。 */
  skipped: boolean;
  skipReason?: string;
  truncated: boolean;
  usedBytes: number;
  usedText: string;
  capacityBytes: number;
  blockRows: number;
  blockCols: number;
  /** 参与投票的块数 / 总块数——透明图里这两个数会不一样，见 estimateCapacity。 */
  totalBlocks: number;
  participatingBlocks: number;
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
 *
 * v1.1 起，这个门槛用的是"参与投票的块数"而不是"总块数"——透明图片里一大片
 * 半透明/全透明区域会被 blockParticipates 判定为不参与，冗余度要按实际能用
 * 的块算，不能按图片尺寸想当然。
 */
export const MIN_RELIABLE_REDUNDANCY = 6;

/**
 * alpha 参与判定阈值：块内最小 alpha ≥ 此值才算"近不透明块"，正常嵌入/计票；
 * 否则整块跳过，不嵌入、不计票。
 *
 * 为什么是"块内最小值"而不是"块内平均值"：只要块里有一个像素明显透明，这个
 * 块大概率跨在"实体"和"镂空"的边界上，边界附近下游合成时最容易被裁切/
 * 羽化/重新抗锯齿，稳定性最差，干脆整块弃权。
 *
 * 为什么是 240 而不是 254（更严格）或 200（更宽松）：留了约 6% 的容差，
 * 兼容"看起来完全不透明但实际 alpha=250 这种编码器/画图软件常见的舍入噪声"，
 * 同时仍然把"故意做成 90% 不透明"这类真半透明效果（光效/水感常见范围）
 * 排除在外。没有做更精细的机器调参，240 是按这个直觉定的，如果后续实测
 * 发现边界案例效果不好，这是第一个该回头调的参数。
 *
 * 嵌入和提取用同一个阈值、同一套判定函数——这是"同一判定规则"能成立的
 * 前提：PNG 提取时 alpha 通道还在，可以按同样规则重新判一遍；如果中途
 * 被铺底转成了 JPEG（见 pipeline 那边的说明），解码回来的像素 alpha 全是
 * 255（canvas/JPEG 语义如此），判定规则不用变——所有块都会被判定为参与，
 * 自动退化成"全块投票"，不需要额外分支，见 blockParticipates 下面的说明。
 */
export const ALPHA_OPAQUE_THRESHOLD = 240;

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
  out: Float64Array,
): void {
  for (let ly = 0; ly < BLOCK_SIZE; ly++) {
    const rowOff = ((py + ly) * width + px) * 4;
    for (let lx = 0; lx < BLOCK_SIZE; lx++) {
      const o = rowOff + lx * 4;
      out[ly * BLOCK_SIZE + lx] = rgbToY(data[o], data[o + 1], data[o + 2]);
    }
  }
}

/**
 * 块内最小 alpha ≥ ALPHA_OPAQUE_THRESHOLD 就算参与。全不透明图片（没有
 * alpha 通道意义、或 alpha 全 255，比如任何解码出来的 JPEG）里这个函数
 * 对每个块都返回 true，等价于 v1.0 的"无条件全部参与"——这是刻意的，
 * 保证旧行为在不透明场景下零回归。
 */
function blockParticipates(
  data: Uint8ClampedArray,
  width: number,
  px: number,
  py: number,
): boolean {
  for (let ly = 0; ly < BLOCK_SIZE; ly++) {
    const rowOff = ((py + ly) * width + px) * 4;
    for (let lx = 0; lx < BLOCK_SIZE; lx++) {
      if (data[rowOff + lx * 4 + 3] < ALPHA_OPAQUE_THRESHOLD) return false;
    }
  }
  return true;
}

export function computeBlockGrid(width: number, height: number): { rows: number; cols: number } {
  return { rows: Math.floor(height / BLOCK_SIZE), cols: Math.floor(width / BLOCK_SIZE) };
}

/**
 * 给定图片尺寸估算平均冗余——不看 alpha，只看尺寸，算得快，但对透明图会
 * 偏乐观（把镂空区域也当成能投票）。图片还没解码出像素时能用；一旦有像素
 * 数据，一律用下面的 estimateCapacity，那个是 alpha 感知的、真正权威的版本。
 */
export function estimateRedundancy(width: number, height: number): number {
  const { rows, cols } = computeBlockGrid(width, height);
  return (rows * cols) / TOTAL_FRAME_BITS;
}

export interface CapacityEstimate {
  totalBlocks: number;
  participatingBlocks: number;
  averageRedundancy: number;
  /** 280 个槽位里票数最少的那个——防止"平均看着够、但个别位完全没人投票"。 */
  minSlotVotes: number;
  reliable: boolean;
}

/** alpha 感知的容量估算：真的扫一遍块，按 blockParticipates 计入统计。embedWatermark 内部也是调这个。 */
export function estimateCapacity(image: PixelBuffer): CapacityEstimate {
  const { width, height, data } = image;
  const { rows, cols } = computeBlockGrid(width, height);
  const slotCounts = new Int32Array(TOTAL_FRAME_BITS);
  let participatingBlocks = 0;

  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const px = bc * BLOCK_SIZE;
      const py = br * BLOCK_SIZE;
      if (!blockParticipates(data, width, px, py)) continue;
      participatingBlocks++;
      const slot = blockSlot(br, bc, TOTAL_FRAME_BITS, WATERMARK_SEED);
      slotCounts[slot]++;
    }
  }

  const totalBlocks = rows * cols;
  const averageRedundancy = TOTAL_FRAME_BITS > 0 ? participatingBlocks / TOTAL_FRAME_BITS : 0;
  let minSlotVotes = totalBlocks > 0 ? Infinity : 0;
  for (let i = 0; i < TOTAL_FRAME_BITS; i++) {
    if (slotCounts[i] < minSlotVotes) minSlotVotes = slotCounts[i];
  }
  if (!Number.isFinite(minSlotVotes)) minSlotVotes = 0;

  const reliable = averageRedundancy >= MIN_RELIABLE_REDUNDANCY && minSlotVotes >= 1;

  return { totalBlocks, participatingBlocks, averageRedundancy, minSlotVotes, reliable };
}

export function embedWatermark(
  image: PixelBuffer,
  text: string,
  opts: EmbedOptions = {},
): EmbedResult {
  const strength = opts.strength ?? 1;
  const delta = DEFAULT_DELTA * strength;
  const { width, height, data } = image;
  const { rows, cols } = computeBlockGrid(width, height);

  const capacity = estimateCapacity(image);
  const frame = buildFrameBits(text);

  if (!capacity.reliable) {
    return {
      image: { data: new Uint8ClampedArray(data), width, height },
      skipped: true,
      skipReason:
        capacity.participatingBlocks < capacity.totalBlocks
          ? "透明区域过大，暗水印容量不足"
          : "图片尺寸过小，嵌入冗余不足",
      truncated: frame.truncated,
      usedBytes: 0,
      usedText: "",
      capacityBytes: MAX_PAYLOAD_BYTES,
      blockRows: rows,
      blockCols: cols,
      totalBlocks: capacity.totalBlocks,
      participatingBlocks: capacity.participatingBlocks,
      averageRedundancy: capacity.averageRedundancy,
    };
  }

  const out = new Uint8ClampedArray(data); // 拷贝一份，不改调用方传进来的原图
  const yBlock = new Float64Array(64);

  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const px = bc * BLOCK_SIZE;
      const py = br * BLOCK_SIZE;
      if (!blockParticipates(out, width, px, py)) continue; // 半透明/全透明块整块弃权，不动像素

      const slot = blockSlot(br, bc, TOTAL_FRAME_BITS, WATERMARK_SEED);
      const bit = frame.bits[slot];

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
          // alpha（第 4 通道）完全不碰
        }
      }
    }
  }

  return {
    image: { data: out, width, height },
    skipped: false,
    truncated: frame.truncated,
    usedBytes: frame.usedBytes,
    usedText: frame.usedText,
    capacityBytes: MAX_PAYLOAD_BYTES,
    blockRows: rows,
    blockCols: cols,
    totalBlocks: capacity.totalBlocks,
    participatingBlocks: capacity.participatingBlocks,
    averageRedundancy: capacity.averageRedundancy,
  };
}

export function extractWatermark(image: PixelBuffer): ExtractResult {
  const { width, height, data } = image;
  const { rows, cols } = computeBlockGrid(width, height);

  const slotScore = new Float64Array(TOTAL_FRAME_BITS);
  const yBlock = new Float64Array(64);

  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const px = bc * BLOCK_SIZE;
      const py = br * BLOCK_SIZE;
      // 同一套判定规则：PNG 里真透明的块，嵌入时就没参与，这里也不该给它投票权
      // （否则会把从没被嵌过信号的块的噪声计入，纯粹拉低信噪比）。铺白底转成
      // JPEG 之后 alpha 全是 255，这里天然全员参与，退化成 v1.0 的全块投票，
      // 见文件顶部 v1.1 说明和 ALPHA_OPAQUE_THRESHOLD 的注释。
      if (!blockParticipates(data, width, px, py)) continue;

      const slot = blockSlot(br, bc, TOTAL_FRAME_BITS, WATERMARK_SEED);
      extractBlockY(data, width, px, py, yBlock);
      const coeffs = dct2d(yBlock);

      let blockVote = 0;
      for (const [pa, pb] of PAIRS) {
        const diff = coeffs[idx(pa[0], pa[1])] - coeffs[idx(pb[0], pb[1])];
        // 按幅度加权（夹到 ±1），不是简单取符号——真被嵌过的块，diff 幅度
        // 被 delta 强制拉到 >=delta，夹到 ±1 封顶；从没被嵌过信号、只是碰巧
        // alpha 变成参与状态的块（典型场景：透明图铺底转 JPEG 退化成全块投票，
        // 见文件顶部 v1.1 说明），diff 幅度是自然图像统计意义上的小值，加权后
        // 贡献远小于 ±1。相当于给"真信号"和"环境噪声"按置信度区别对待，比
        // 简单符号投票更抗噪声稀释——实测：透明图退化路径（铺白底+JPEG q0.85）
        // 逐位准确率从约 96%（符号投票，不足以整帧全对）提到 100%（幅度加权），
        // 对已有的不透明图场景（q0.6 重压缩、缩放 80%）重新跑过完整攻击实测
        // confirm 无回归，见 README 攻击实测数据表。
        blockVote += Math.max(-1, Math.min(1, diff / DEFAULT_DELTA));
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
  height: number,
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
  anchors: number[] = RESYNC_ANCHOR_LONG_EDGES,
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
