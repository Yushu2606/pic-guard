/** 有损压缩导出：Canvas -> JPEG Blob，天然去 EXIF/XMP，随后按需写回版权字段。 */
import { writeCopyrightMetadata, type CopyrightFields } from './metadata';

export interface CompressOptions {
  /** 0..1 */
  quality: number;
  copyright?: CopyrightFields;
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('JPEG 编码失败'))),
      'image/jpeg',
      quality
    );
  });
}

export async function exportFinalJpeg(canvas: HTMLCanvasElement, opts: CompressOptions): Promise<Blob> {
  const raw = await canvasToJpegBlob(canvas, opts.quality);
  if (!opts.copyright) return raw;
  return writeCopyrightMetadata(raw, opts.copyright);
}
