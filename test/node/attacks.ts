/**
 * Node 侧攻击模拟。用 sharp（libvips）做 JPEG 编解码和缩放——这是本项目
 * 唯一一处"不是浏览器原生同款代码"的地方，浏览器生产代码走 Canvas 原生
 * toBlob/drawImage。选 sharp 是因为它编解码质量贴近真实图像编辑器/相册
 * 应用的行为，比手搓一个简化重采样更有说服力。提取算法（blockWatermark.ts）
 * 在浏览器和这里跑的是同一份源码，不受影响。
 */
import sharp from "sharp";
import type { PixelBuffer } from "../../src/lib/core/blockWatermark";

async function toPixelBuffer(input: ReturnType<typeof sharp>): Promise<PixelBuffer> {
  const { data, info } = await input.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
    width: info.width,
    height: info.height,
  };
}

function fromPixelBuffer(img: PixelBuffer): ReturnType<typeof sharp> {
  return sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), {
    raw: { width: img.width, height: img.height, channels: 4 },
  });
}

/** JPEG 编码然后立刻解码回像素——模拟"图片被重新压缩一次"。 */
export async function jpegRecompress(img: PixelBuffer, quality: number): Promise<PixelBuffer> {
  const jpegBuf = await fromPixelBuffer(img)
    .jpeg({ quality: Math.round(quality * 100) })
    .toBuffer();
  return toPixelBuffer(sharp(jpegBuf));
}

/** 等比缩放到给定比例（默认核，近似真实图像编辑器的高质量缩放）。 */
export async function resizeScale(img: PixelBuffer, scale: number): Promise<PixelBuffer> {
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  return toPixelBuffer(fromPixelBuffer(img).resize(w, h));
}

/** 缩放到给定的精确像素尺寸——验印重同步搜索用的就是这个（浏览器端用 Canvas 的等价实现）。 */
export async function resizeExact(
  img: PixelBuffer,
  width: number,
  height: number,
): Promise<PixelBuffer> {
  return toPixelBuffer(fromPixelBuffer(img).resize(width, height));
}

/** 四边各裁掉 frac 比例（比如 0.05 = 每边裁 5%，剩 90% x 90%）。纯像素拷贝，不需要重采样。 */
export function cropEdges(img: PixelBuffer, fracEachSide: number): PixelBuffer {
  const cutX = Math.round(img.width * fracEachSide);
  const cutY = Math.round(img.height * fracEachSide);
  const newW = img.width - cutX * 2;
  const newH = img.height - cutY * 2;
  const out = new Uint8ClampedArray(newW * newH * 4);
  for (let y = 0; y < newH; y++) {
    const srcRowStart = ((y + cutY) * img.width + cutX) * 4;
    const dstRowStart = y * newW * 4;
    out.set(img.data.subarray(srcRowStart, srcRowStart + newW * 4), dstRowStart);
  }
  return { data: out, width: newW, height: newH };
}

/** 生成一次真实的"降采样 + JPEG 导出"，得到攻击测试的起点（模拟流水线第 1/4 步）。 */
export async function toBaselineJpegPixels(
  img: PixelBuffer,
  quality: number,
): Promise<PixelBuffer> {
  return jpegRecompress(img, quality);
}

function hexToRgbTuple(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.substring(0, 2), 16) || 0,
    g: parseInt(clean.substring(2, 4), 16) || 0,
    b: parseInt(clean.substring(4, 6), 16) || 0,
  };
}

/**
 * 把带 alpha 的像素合成到纯色背景上——Node 版 flattenToColor（浏览器端是
 * canvasUtils.ts 的同名函数，用 Canvas fillRect+drawImage）。这里用 sharp
 * 的 flatten 操作，语义等价：alpha 加权合成到背景色，输出结果 alpha 全 255。
 * 专门用来测"透明图先铺底转 JPEG 再提取"这条退化路径（见 run-watermark-
 * attack-report.ts 的透明图测试）。
 */
export async function flattenToColor(img: PixelBuffer, hexColor = "#ffffff"): Promise<PixelBuffer> {
  const background = hexToRgbTuple(hexColor);
  return toPixelBuffer(fromPixelBuffer(img).flatten({ background }));
}
