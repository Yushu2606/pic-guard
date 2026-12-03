/** 验印页编排：读图 -> 暗水印重同步提取 + 版权元数据读取。 */
import { fileToCanvas, getCtx2d, canvasResampleExact } from "./canvasUtils";
import {
  extractWatermarkWithResync,
  type PixelBuffer,
  type ResyncExtractResult,
} from "../core/blockWatermark";
import { readCopyrightMetadata } from "./metadata";
import type { CopyrightFields } from "./metadata";

export interface VerifyResult {
  fileName: string;
  width: number;
  height: number;
  watermark: ResyncExtractResult;
  copyright: CopyrightFields;
}

export async function verifyImage(file: File): Promise<VerifyResult> {
  const canvas = await fileToCanvas(file);
  const ctx = getCtx2d(canvas);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixelBuffer: PixelBuffer = {
    data: imageData.data,
    width: canvas.width,
    height: canvas.height,
  };

  const [watermark, copyright] = await Promise.all([
    extractWatermarkWithResync(pixelBuffer, canvasResampleExact),
    readCopyrightMetadata(file),
  ]);

  return { fileName: file.name, width: canvas.width, height: canvas.height, watermark, copyright };
}
