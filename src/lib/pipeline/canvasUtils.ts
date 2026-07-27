/**
 * Canvas 相关的小工具，纯浏览器环境（用到 document.createElement('canvas')）。
 * 这一层是流水线里"每个环境各写各的"的部分——核心算法（src/lib/core）
 * 不碰 DOM，Node 测试脚本里对应用 sharp，见 test/node/attacks.ts 顶部注释。
 */

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function getCtx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法获取 2D 画布上下文');
  return ctx;
}

/**
 * 把任意来源（含透明通道）绘制到一块铺了白底的画布上。
 *
 * 必须在流水线最开始做（降采样、明水印、暗水印之前），不能拖到最后导出
 * JPEG 那一步才做——如果暗水印先嵌入到还带透明通道的像素里，透明区域在
 * canvas 里通常是 (0,0,0,0)，最后铺白底合成时这些像素会被完全替换成白色，
 * 之前嵌进去的水印信息也就跟着没了。所以"透明转白底"必须是第一步。
 */
export function flattenToWhite(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = makeCanvas(width, height);
  const ctx = getCtx2d(canvas);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

function stepResize(source: CanvasImageSource, destW: number, destH: number): HTMLCanvasElement {
  const canvas = makeCanvas(destW, destH);
  const ctx = getCtx2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, destW, destH);
  return canvas;
}

/**
 * 等比降采样到长边不超过 maxDimension；小图不放大。
 * 缩小比例较大时分多步（每步不超过 2:1）逐步减半，比一步到位更清晰。
 */
export function downsampleCanvas(source: HTMLCanvasElement, maxDimension: number): HTMLCanvasElement {
  const { width, height } = source;
  const longEdge = Math.max(width, height);
  if (longEdge <= maxDimension) return source;

  const targetScale = maxDimension / longEdge;
  let cur: HTMLCanvasElement = source;
  let curScale = 1;

  while (curScale / 2 > targetScale) {
    curScale /= 2;
    cur = stepResize(cur, Math.round(width * curScale), Math.round(height * curScale));
  }

  return stepResize(cur, Math.round(width * targetScale), Math.round(height * targetScale));
}

/** 精确缩放到给定像素尺寸——验印页重同步搜索用（浏览器版 ResampleFn）。 */
export function canvasResampleExact(
  image: { data: Uint8ClampedArray; width: number; height: number },
  width: number,
  height: number
): { data: Uint8ClampedArray; width: number; height: number } {
  const srcCanvas = makeCanvas(image.width, image.height);
  const srcCtx = getCtx2d(srcCanvas);
  srcCtx.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);

  const destCanvas = makeCanvas(width, height);
  const destCtx = getCtx2d(destCanvas);
  destCtx.imageSmoothingEnabled = true;
  destCtx.imageSmoothingQuality = 'high';
  destCtx.drawImage(srcCanvas, 0, 0, width, height);
  const imgData = destCtx.getImageData(0, 0, width, height);
  return { data: imgData.data, width, height };
}

/** 把 File/Blob 解码成画布（不铺白底，验印页读原样像素用）。 */
export async function fileToCanvas(file: File | Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const canvas = makeCanvas(bitmap.width, bitmap.height);
  const ctx = getCtx2d(canvas);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}
