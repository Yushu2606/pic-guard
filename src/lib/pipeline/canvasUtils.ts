/**
 * Canvas 相关的小工具，纯浏览器环境（用到 document.createElement('canvas')）。
 * 这一层是流水线里"每个环境各写各的"的部分——核心算法（src/lib/core）
 * 不碰 DOM，Node 测试脚本里对应用 sharp，见 test/node/attacks.ts 顶部注释。
 */

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function getCtx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法获取 2D 画布上下文");
  return ctx;
}

/**
 * 把任意来源（含透明通道）绘制到一块铺了指定底色的画布上。
 *
 * 只有输出格式选 JPEG 时才会调用（PNG 输出路径整个跳过这一步，走
 * preserveAlphaCanvas，保留透明通道到底）。JPEG 路径下必须在流水线最开始做
 * （降采样、明水印、暗水印之前），不能拖到最后导出那一步——如果暗水印先
 * 嵌入到还带透明通道的像素里，透明区域在 canvas 里通常是 (0,0,0,0)，最后
 * 铺底合成时这些像素会被完全替换成底色，之前嵌进去的水印信息也就跟着没了。
 * 所以"透明转底色"必须是 JPEG 路径的第一步。
 *
 * v1.1：底色可配置（默认仍是白），因为半透明光效/水感元素铺白底会被冲灰，
 * 有些画师需要铺黑底或自定义色才不毁质感——铺什么颜色终究是有损的妥协，
 * 真正不想有损的应该选 PNG 输出（见 preserveAlphaCanvas），这个函数只是
 * 让"必须铺底"这个前提下的效果稍微可控一点。
 */
export function flattenToColor(
  source: CanvasImageSource,
  width: number,
  height: number,
  hexColor: string = "#ffffff",
): HTMLCanvasElement {
  const canvas = makeCanvas(width, height);
  const ctx = getCtx2d(canvas);
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** PNG 输出路径用：原样拷贝到新画布，保留 alpha，不做任何合成。 */
export function preserveAlphaCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = makeCanvas(width, height);
  const ctx = getCtx2d(canvas);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/**
 * 采样检测画布是否存在有意义的透明像素（网格抽样，不逐像素扫，控制大图开销）。
 * 明水印角标避空、UI 提示这些地方用，不用于暗水印——暗水印的参与判定是
 * 逐块精确判的，见 core/blockWatermark.ts 的 blockParticipates。
 */
export function canvasHasTransparency(canvas: HTMLCanvasElement, sampleStep = 7): boolean {
  const ctx = getCtx2d(canvas);
  const { width, height } = canvas;
  const { data } = ctx.getImageData(0, 0, width, height);
  const rowStride = width * 4;
  for (let y = 0; y < height; y += sampleStep) {
    const rowOff = y * rowStride;
    for (let x = 0; x < width; x += sampleStep) {
      if (data[rowOff + x * 4 + 3] < 255) return true;
    }
  }
  return false;
}

function stepResize(source: CanvasImageSource, destW: number, destH: number): HTMLCanvasElement {
  const canvas = makeCanvas(destW, destH);
  const ctx = getCtx2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, destW, destH);
  return canvas;
}

/**
 * 等比降采样到长边不超过 maxDimension；小图不放大。
 * 缩小比例较大时分多步（每步不超过 2:1）逐步减半，比一步到位更清晰。
 */
export function downsampleCanvas(
  source: HTMLCanvasElement,
  maxDimension: number,
): HTMLCanvasElement {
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
  height: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const srcCanvas = makeCanvas(image.width, image.height);
  const srcCtx = getCtx2d(srcCanvas);
  srcCtx.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);

  const destCanvas = makeCanvas(width, height);
  const destCtx = getCtx2d(destCanvas);
  destCtx.imageSmoothingEnabled = true;
  destCtx.imageSmoothingQuality = "high";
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
