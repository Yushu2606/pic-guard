/**
 * 导出：Canvas -> Blob（JPEG 或 PNG），天然去 EXIF/XMP，JPEG 路径按需写回
 * 版权字段（EXIF+XMP，见 metadata.ts）。
 *
 * PNG 路径暂不写版权元数据——PNG 的元数据机制（eXIf/iTXt chunk）跟 JPEG
 * 的 APP1 段是完全不同的两套二进制格式，core/exif.ts、core/xmp.ts 都是照
 * JPEG 结构写的，v1.1 这次没有为 PNG 单独实现一遍，是有意的范围控制、不是
 * 疏漏。UI 在选 PNG 时会隐藏/禁用版权输入框并提示这一点，不会静默丢失用户
 * 填的内容却假装写成功了。
 */
import { writeCopyrightMetadata, type CopyrightFields } from "./metadata";

export type OutputFormat = "jpeg" | "png";

export interface CompressOptions {
  format: OutputFormat;
  /** 0..1，仅 JPEG 用；PNG 是无损格式，没有对应的"质量"概念。 */
  quality: number;
  /** 仅 JPEG 路径生效。 */
  copyright?: CopyrightFields;
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("JPEG 编码失败"))),
      "image/jpeg",
      quality,
    );
  });
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG 编码失败"))),
      "image/png",
    );
  });
}

export async function exportFinal(canvas: HTMLCanvasElement, opts: CompressOptions): Promise<Blob> {
  if (opts.format === "png") {
    return canvasToPngBlob(canvas);
  }
  const raw = await canvasToJpegBlob(canvas, opts.quality);
  if (!opts.copyright) return raw;
  return writeCopyrightMetadata(raw, opts.copyright);
}
