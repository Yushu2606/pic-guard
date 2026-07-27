/**
 * 明水印：半透明文字，白字黑边（深浅底都能看清），三种布局。
 * 中文渲染走系统字体栈——不打包字体文件，见 README「字体」一节的取舍说明。
 */

import { getCtx2d } from './canvasUtils';

export type WatermarkPosition = 'corner' | 'center' | 'tile';

export interface VisibleWatermarkOptions {
  text: string;
  position: WatermarkPosition;
  /** 0..1 */
  opacity: number;
  /** 字号相对图片短边的比例，比如 0.045 表示短边的 4.5% */
  fontSizeRatio: number;
}

export const VISIBLE_WATERMARK_DEFAULTS: VisibleWatermarkOptions = {
  text: '@你的ID',
  position: 'corner',
  opacity: 0.55,
  fontSizeRatio: 0.045,
};

export const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", "Helvetica Neue", Arial, sans-serif';

function drawStrokedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  opacity: number
): void {
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = Math.max(1, fontSize * 0.09);
  ctx.strokeStyle = `rgba(0, 0, 0, ${Math.min(1, opacity * 0.85)})`;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
  ctx.fillText(text, x, y);
}

export function drawVisibleWatermark(canvas: HTMLCanvasElement, opts: VisibleWatermarkOptions): void {
  const text = opts.text.trim();
  if (!text) return;

  const ctx = getCtx2d(canvas);
  const { width, height } = canvas;
  const fontSize = Math.max(12, Math.round(Math.min(width, height) * opts.fontSizeRatio));

  ctx.save();
  ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  if (opts.position === 'corner') {
    const padding = fontSize * 0.9;
    ctx.textAlign = 'right';
    drawStrokedText(ctx, text, width - padding, height - padding, fontSize, opts.opacity);
  } else if (opts.position === 'center') {
    const bigFont = Math.round(fontSize * 1.8);
    ctx.font = `600 ${bigFont}px ${FONT_STACK}`;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 12);
    drawStrokedText(ctx, text, 0, 0, bigFont, opts.opacity);
    ctx.restore();
  } else {
    // tile：斜向平铺整张图
    const metrics = ctx.measureText(text);
    const cellW = Math.max(metrics.width * 1.6, fontSize * 4);
    const cellH = fontSize * 4;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 8);
    const diag = Math.sqrt(width * width + height * height);
    const cols = Math.ceil(diag / cellW) + 2;
    const rows = Math.ceil(diag / cellH) + 2;
    for (let r = -rows; r <= rows; r++) {
      for (let c = -cols; c <= cols; c++) {
        drawStrokedText(ctx, text, c * cellW, r * cellH, fontSize, opts.opacity);
      }
    }
    ctx.restore();
  }

  ctx.restore();
}
