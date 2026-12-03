/**
 * 程序生成测试图（渐变 / 噪声 / 图形混合），绝不读取任何真实图片文件。
 * 全部基于确定性 PRNG，种子固定，方便复现实验结果。
 */
import { mulberry32 } from "./prng";
import type { PixelBuffer } from "../../src/lib/core/blockWatermark";

function makeBuffer(width: number, height: number): PixelBuffer {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

function setPixel(
  buf: PixelBuffer,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): void {
  const o = (y * buf.width + x) * 4;
  buf.data[o] = r;
  buf.data[o + 1] = g;
  buf.data[o + 2] = b;
  buf.data[o + 3] = a;
}

/** 随机方向的线性渐变，两端颜色随机。 */
export function genGradient(width: number, height: number, seed: number): PixelBuffer {
  const rnd = mulberry32(seed);
  const buf = makeBuffer(width, height);
  const c0 = [rnd() * 255, rnd() * 255, rnd() * 255];
  const c1 = [rnd() * 255, rnd() * 255, rnd() * 255];
  const angle = rnd() * Math.PI * 2;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const proj = (x / width) * dx + (y / height) * dy;
      const t = Math.max(0, Math.min(1, (proj + 1) / 2));
      setPixel(
        buf,
        x,
        y,
        c0[0] + (c1[0] - c0[0]) * t,
        c0[1] + (c1[1] - c0[1]) * t,
        c0[2] + (c1[2] - c0[2]) * t,
      );
    }
  }
  return buf;
}

/** 纯随机噪声（每像素独立均匀分布）。 */
export function genNoise(width: number, height: number, seed: number): PixelBuffer {
  const rnd = mulberry32(seed);
  const buf = makeBuffer(width, height);
  for (let i = 0; i < buf.data.length; i += 4) {
    buf.data[i] = rnd() * 255;
    buf.data[i + 1] = rnd() * 255;
    buf.data[i + 2] = rnd() * 255;
    buf.data[i + 3] = 255;
  }
  return buf;
}

/** 渐变底 + 若干随机矩形/圆形图形混合，模拟"既有平滑区域又有边缘"的插画类构图。 */
export function genShapeMix(width: number, height: number, seed: number): PixelBuffer {
  const rnd = mulberry32(seed);
  const buf = genGradient(width, height, seed);
  const shapeCount = 6 + Math.floor(rnd() * 6);
  for (let s = 0; s < shapeCount; s++) {
    const color: [number, number, number] = [rnd() * 255, rnd() * 255, rnd() * 255];
    const isCircle = rnd() < 0.5;
    if (isCircle) {
      const cx = rnd() * width;
      const cy = rnd() * height;
      const r = 20 + rnd() * Math.min(width, height) * 0.25;
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(width, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(height, Math.ceil(cy + r));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const dist2 = (x - cx) ** 2 + (y - cy) ** 2;
          if (dist2 <= r * r) setPixel(buf, x, y, color[0], color[1], color[2]);
        }
      }
    } else {
      const x0 = Math.floor(rnd() * width);
      const y0 = Math.floor(rnd() * height);
      const w = Math.floor(20 + rnd() * width * 0.3);
      const h = Math.floor(20 + rnd() * height * 0.3);
      const x1 = Math.min(width, x0 + w);
      const y1 = Math.min(height, y0 + h);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          setPixel(buf, x, y, color[0], color[1], color[2]);
        }
      }
    }
  }
  return buf;
}

/**
 * 带透明通道的测试图：模拟"光效/水感/液态质感"这类画师圈常见半透明构图——
 * 中心一块不透明"主体"（水印实际能嵌入的地方）、一圈半透明"光效"过渡环
 * （alpha 感知规则下会被跳过）、主体外全透明（也跳过）。中心位置和半径按
 * 种子轻微抖动，避免 12 张测试图用的是完全一样的透明几何。
 */
export function genTransparentTestImage(width: number, height: number, seed: number): PixelBuffer {
  const rnd = mulberry32(seed);
  const buf = genShapeMix(width, height, seed);

  const cx = width * (0.42 + rnd() * 0.16);
  const cy = height * (0.42 + rnd() * 0.16);
  const bodyRadius = Math.min(width, height) * (0.28 + rnd() * 0.08);
  const glowRadius = bodyRadius * 1.4;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      let alpha: number;
      if (dist < bodyRadius) {
        alpha = 255; // 主体：完全不透明，暗水印应该嵌到这里
      } else if (dist < glowRadius) {
        const t = (dist - bodyRadius) / (glowRadius - bodyRadius);
        alpha = Math.round(255 * (1 - t) * 0.6); // 光效过渡环：半透明，向外衰减
      } else {
        alpha = 0; // 主体外：全透明
      }
      buf.data[o + 3] = alpha;
    }
  }
  return buf;
}

export type TestImageKind = "gradient" | "noise" | "shape-mix";

export function genTestImage(
  kind: TestImageKind,
  width: number,
  height: number,
  seed: number,
): PixelBuffer {
  if (kind === "gradient") return genGradient(width, height, seed);
  if (kind === "noise") return genNoise(width, height, seed);
  return genShapeMix(width, height, seed);
}

/** 生成一批混合类型的测试图，供攻击实测使用。 */
export function genTestSuite(
  count: number,
  width: number,
  height: number,
  baseSeed: number,
): PixelBuffer[] {
  const kinds: TestImageKind[] = ["gradient", "noise", "shape-mix"];
  const out: PixelBuffer[] = [];
  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length];
    out.push(genTestImage(kind, width, height, baseSeed + i * 7919));
  }
  return out;
}

/** 生成一批带透明通道的测试图（光效/水感构图），供 alpha 感知暗水印测试用。 */
export function genTransparentTestSuite(
  count: number,
  width: number,
  height: number,
  baseSeed: number,
): PixelBuffer[] {
  const out: PixelBuffer[] = [];
  for (let i = 0; i < count; i++) {
    out.push(genTransparentTestImage(width, height, baseSeed + i * 7919));
  }
  return out;
}
