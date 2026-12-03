/**
 * 明水印：半透明文字，可配置描边，三种布局。中文渲染走系统字体栈——不打包
 * 字体文件，见 README「字体」一节的取舍说明。
 *
 * v1.1：从"几个写死的观感参数"扩成完整排版配置（字体/字重/密度/倾斜角度/
 * 文字色/描边宽度/描边色），全部有默认值使得不改参数时观感跟 v1.0 一致；
 * 角标位置新增"避空"——PNG 保留透明通道的场景下，右下角常常正好是画面里
 * 镂空的部分，硬贴上去要么水印本身消失在透明区里、要么显得莫名其妙。
 */

import { getCtx2d } from "./canvasUtils";

export type WatermarkPosition = "corner" | "center" | "tile";

export interface VisibleWatermarkOptions {
  text: string;
  position: WatermarkPosition;
  /** 0..1 */
  opacity: number;
  /** 字号相对图片短边的比例，比如 0.045 表示短边的 4.5% */
  fontSizeRatio: number;
  /** 最终 CSS font-family 字符串（预设 stack 或用户自定义），调用方解析好传进来。 */
  fontFamily: string;
  /** 100..900 */
  fontWeight: number;
  /** 平铺模式的间距密度，1 = 默认间距，越大越密。 */
  tileDensity: number;
  /** 在各布局"基础倾斜角"之上再叠加的角度（度），角标基础 0°、平铺基础 -22.5°。 */
  rotationDeg: number;
  /** 文字填充色，hex，如 #ffffff */
  textColor: string;
  /** 描边宽度相对字号的比例，0 = 不描边。 */
  strokeWidthRatio: number;
  /** 描边色，hex */
  strokeColor: string;
}

export const VISIBLE_WATERMARK_DEFAULTS: VisibleWatermarkOptions = {
  text: "@你的ID",
  position: "corner",
  opacity: 0.55,
  fontSizeRatio: 0.045,
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  fontWeight: 600,
  tileDensity: 1,
  rotationDeg: 0,
  textColor: "#ffffff",
  strokeWidthRatio: 0.09,
  strokeColor: "#000000",
};

/** 字体预设——常见系统中文字体栈的默认值，具体预设列表见 lib/fonts.ts。 */
export const FONT_STACK = VISIBLE_WATERMARK_DEFAULTS.fontFamily;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.substring(0, 2), 16) || 0;
  const g = parseInt(full.substring(2, 4), 16) || 0;
  const b = parseInt(full.substring(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function drawStyledText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  opts: VisibleWatermarkOptions,
): void {
  if (opts.strokeWidthRatio > 0) {
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(1, fontSize * opts.strokeWidthRatio);
    ctx.strokeStyle = hexToRgba(opts.strokeColor, Math.min(1, opts.opacity * 0.85));
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = hexToRgba(opts.textColor, opts.opacity);
  ctx.fillText(text, x, y);
}

/** 采样一小块矩形区域的平均不透明度（0..1）。 */
function sampleOpacity(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): number {
  if (w <= 0 || h <= 0) return 1;
  const { data } = ctx.getImageData(x, y, w, h);
  let sum = 0;
  let count = 0;
  const step = 4; // 每 4 个像素采样一个通道值，控制开销
  for (let i = 3; i < data.length; i += 4 * step) {
    sum += data[i];
    count++;
  }
  return count > 0 ? sum / count / 255 : 1;
}

interface CornerCandidate {
  x: number;
  y: number;
  align: CanvasTextAlign;
  sx: number;
  sy: number;
}

/** 判定"够不透明就能用"的采样均值门槛，导出给单测直接用。 */
export const CORNER_OPAQUE_ENOUGH = 0.7;

/**
 * 纯决策函数：给定四个候选角（固定顺序：右下/左下/右上/左上）各自的采样
 * 不透明度，选哪一个。不碰 Canvas，方便单测——真正读像素的采样步骤在
 * pickCornerAnchor 里，两者分开是刻意的：Canvas 相关代码本项目缺可靠的
 * 无头测试环境（见 README「已知限制」），但"选择逻辑本身对不对"不需要
 * 真的有个 canvas 才能验证，抽出来就能测。
 *
 * 规则：右下角是默认首选（不透明时零回归 v1.0 行为），够门槛直接用；
 * 不够就依次试左下/右上/左上；都不够就选四个里最不透明的那个将就用。
 */
export function chooseCornerIndex(
  opacities: readonly [number, number, number, number],
): 0 | 1 | 2 | 3 {
  for (let i = 0; i < 4; i++) {
    if (opacities[i] >= CORNER_OPAQUE_ENOUGH) return i as 0 | 1 | 2 | 3;
  }
  let best: 0 | 1 | 2 | 3 = 0;
  for (let i = 1; i < 4; i++) {
    if (opacities[i] > opacities[best]) best = i as 0 | 1 | 2 | 3;
  }
  return best;
}

/**
 * 角标避空：采样右下/左下/右上/左上四个角的不透明度，交给 chooseCornerIndex
 * 决定用哪个。只在 position='corner' 时调用；只做"选四个角里哪个"，不做
 * 更精细的质心计算——委托人给的两个方案里选了实现成本更低的这个。
 */
function pickCornerAnchor(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fontSize: number,
): { x: number; y: number; align: CanvasTextAlign } {
  const padding = fontSize * 0.9;
  const sampleSize = Math.min(width, height, Math.max(fontSize * 3, 60));

  const candidates: CornerCandidate[] = [
    {
      x: width - padding,
      y: height - padding,
      align: "right",
      sx: width - sampleSize,
      sy: height - sampleSize,
    },
    { x: padding, y: height - padding, align: "left", sx: 0, sy: height - sampleSize },
    { x: width - padding, y: padding, align: "right", sx: width - sampleSize, sy: 0 },
    { x: padding, y: padding, align: "left", sx: 0, sy: 0 },
  ];

  const opacities = candidates.map((c) => {
    const sx = Math.max(0, Math.min(width - sampleSize, c.sx));
    const sy = Math.max(0, Math.min(height - sampleSize, c.sy));
    return sampleOpacity(ctx, sx, sy, sampleSize, sampleSize);
  }) as [number, number, number, number];

  const chosen = candidates[chooseCornerIndex(opacities)];
  return { x: chosen.x, y: chosen.y, align: chosen.align };
}

export function drawVisibleWatermark(
  canvas: HTMLCanvasElement,
  opts: VisibleWatermarkOptions,
): void {
  const text = opts.text.trim();
  if (!text) return;

  const ctx = getCtx2d(canvas);
  const { width, height } = canvas;
  const fontSize = Math.max(12, Math.round(Math.min(width, height) * opts.fontSizeRatio));
  const rotationRad = (opts.rotationDeg * Math.PI) / 180;

  ctx.save();
  ctx.font = `${opts.fontWeight} ${fontSize}px ${opts.fontFamily}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  if (opts.position === "corner") {
    const anchor = pickCornerAnchor(ctx, width, height, fontSize);
    if (rotationRad === 0) {
      ctx.textAlign = anchor.align;
      drawStyledText(ctx, text, anchor.x, anchor.y, fontSize, opts);
    } else {
      ctx.save();
      ctx.translate(anchor.x, anchor.y);
      ctx.rotate(rotationRad);
      ctx.textAlign = "center"; // 旋转后以锚点为中心画，避免 align 跟旋转方向打架
      drawStyledText(ctx, text, 0, 0, fontSize, opts);
      ctx.restore();
    }
  } else if (opts.position === "center") {
    const bigFont = Math.round(fontSize * 1.8);
    ctx.font = `${opts.fontWeight} ${bigFont}px ${opts.fontFamily}`;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 12); // 固定基础倾角，不受 rotationDeg 影响（范围见接口注释）
    drawStyledText(ctx, text, 0, 0, bigFont, opts);
    ctx.restore();
  } else {
    // tile：斜向平铺整张图，密度和倾角都可调
    const metrics = ctx.measureText(text);
    const density = opts.tileDensity > 0 ? opts.tileDensity : 1;
    const cellW = Math.max(metrics.width * 1.6, fontSize * 4) / density;
    const cellH = (fontSize * 4) / density;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 8 + rotationRad); // 基础 -22.5° + 用户叠加角度
    const diag = Math.sqrt(width * width + height * height);
    const cols = Math.ceil(diag / cellW) + 2;
    const rows = Math.ceil(diag / cellH) + 2;
    for (let r = -rows; r <= rows; r++) {
      for (let c = -cols; c <= cols; c++) {
        drawStyledText(ctx, text, c * cellW, r * cellH, fontSize, opts);
      }
    }
    ctx.restore();
  }

  ctx.restore();
}
