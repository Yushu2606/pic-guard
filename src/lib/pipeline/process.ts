/**
 * 流水线编排：降采样 → 明水印 → 暗水印 → 压缩+元数据。
 *
 * v1.1 起，"透明转底色"不再是无条件的第 0 步——只有输出格式选 JPEG 时才做
 * （JPEG 没有 alpha 通道，必须铺底；铺什么颜色现在可配置）。选 PNG 时整个
 * 跳过铺底，透明通道保留到底，暗水印按 core/blockWatermark.ts 的 alpha
 * 感知规则自动只在近不透明块上嵌入。两条路径共用同一份下游代码（降采样/
 * 明水印/暗水印/导出），分支只在"要不要铺底"这一个点上，别处不重复。
 */
import {
  flattenToColor,
  preserveAlphaCanvas,
  downsampleCanvas,
  getCtx2d,
  fileToCanvas,
} from "./canvasUtils";
import { drawVisibleWatermark, type VisibleWatermarkOptions } from "./visibleWatermark";
import { exportFinal, type OutputFormat } from "./compress";
import type { CopyrightFields } from "./metadata";
import { embedWatermark, type PixelBuffer } from "../core/blockWatermark";

export interface PipelineOptions {
  maxDimension: number;
  visible: VisibleWatermarkOptions;
  darkText: string;
  darkStrength: number;
  outputFormat: OutputFormat;
  /** 仅 JPEG 路径生效。 */
  jpegBackgroundColor: string;
  /** 仅 JPEG 路径生效。 */
  quality: number;
  /** 仅 JPEG 路径生效（PNG 暂不支持写元数据，见 compress.ts 顶部注释）。 */
  copyright: CopyrightFields;
}

export interface DarkWatermarkOutcome {
  attempted: boolean;
  skipped: boolean;
  skipReason?: string;
  truncated: boolean;
  usedBytes: number;
  usedText: string;
  capacityBytes: number;
  totalBlocks: number;
  participatingBlocks: number;
  averageRedundancy: number;
}

export interface PipelineResult {
  fileName: string;
  blob: Blob;
  format: OutputFormat;
  width: number;
  height: number;
  originalBytes: number;
  outputBytes: number;
  darkWatermark: DarkWatermarkOutcome;
  elapsedMs: number;
}

const noDarkWatermark: DarkWatermarkOutcome = {
  attempted: false,
  skipped: false,
  truncated: false,
  usedBytes: 0,
  usedText: "",
  capacityBytes: 0,
  totalBlocks: 0,
  participatingBlocks: 0,
  averageRedundancy: 0,
};

export async function processImage(file: File, opts: PipelineOptions): Promise<PipelineResult> {
  const t0 = performance.now();

  const srcCanvas = await fileToCanvas(file);
  let canvas =
    opts.outputFormat === "png"
      ? preserveAlphaCanvas(srcCanvas, srcCanvas.width, srcCanvas.height)
      : flattenToColor(srcCanvas, srcCanvas.width, srcCanvas.height, opts.jpegBackgroundColor);

  canvas = downsampleCanvas(canvas, opts.maxDimension);

  drawVisibleWatermark(canvas, opts.visible);

  let darkWatermark: DarkWatermarkOutcome = noDarkWatermark;
  const darkText = opts.darkText.trim();
  if (darkText) {
    const ctx = getCtx2d(canvas);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixelBuffer: PixelBuffer = {
      data: imageData.data,
      width: canvas.width,
      height: canvas.height,
    };
    const embedResult = embedWatermark(pixelBuffer, darkText, { strength: opts.darkStrength });

    if (!embedResult.skipped) {
      ctx.putImageData(new ImageData(embedResult.image.data, canvas.width, canvas.height), 0, 0);
    }

    darkWatermark = {
      attempted: true,
      skipped: embedResult.skipped,
      skipReason: embedResult.skipReason,
      truncated: embedResult.truncated,
      usedBytes: embedResult.usedBytes,
      usedText: embedResult.usedText,
      capacityBytes: embedResult.capacityBytes,
      totalBlocks: embedResult.totalBlocks,
      participatingBlocks: embedResult.participatingBlocks,
      averageRedundancy: embedResult.averageRedundancy,
    };
  }

  const blob = await exportFinal(canvas, {
    format: opts.outputFormat,
    quality: opts.quality,
    copyright: opts.outputFormat === "jpeg" ? opts.copyright : undefined,
  });

  const t1 = performance.now();

  return {
    fileName: file.name,
    blob,
    format: opts.outputFormat,
    width: canvas.width,
    height: canvas.height,
    originalBytes: file.size,
    outputBytes: blob.size,
    darkWatermark,
    elapsedMs: t1 - t0,
  };
}

export interface BatchProgress {
  done: number;
  total: number;
  currentName: string;
}

export async function processBatch(
  files: File[],
  opts: PipelineOptions,
  onProgress?: (p: BatchProgress) => void,
): Promise<PipelineResult[]> {
  const results: PipelineResult[] = [];
  for (let i = 0; i < files.length; i++) {
    onProgress?.({ done: i, total: files.length, currentName: files[i].name });
    const result = await processImage(files[i], opts);
    results.push(result);
    // 让出主线程一帧，批量处理时进度条/取消按钮能有响应
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress?.({ done: files.length, total: files.length, currentName: "" });
  return results;
}

function suggestOutputName(originalName: string, format: OutputFormat): string {
  const dot = originalName.lastIndexOf(".");
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  const ext = format === "png" ? "png" : "jpg";
  return `${base}_pic-guard.${ext}`;
}

export async function zipResults(results: PipelineResult[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const usedNames = new Set<string>();
  for (const r of results) {
    const ext = r.format === "png" ? "png" : "jpg";
    let name = suggestOutputName(r.fileName, r.format);
    let i = 2;
    while (usedNames.has(name)) {
      name = suggestOutputName(r.fileName, r.format).replace(
        new RegExp(`\\.${ext}$`),
        `_${i}.${ext}`,
      );
      i++;
    }
    usedNames.add(name);
    // 显式转成 ArrayBuffer 再喂给 JSZip：直接传 Blob 依赖 JSZip 内部的
    // FileReader 读取路径，浏览器里没问题，但 Node 测试环境没有 FileReader，
    // 会读取失败（test/unit/batch.test.ts 就是在测这个）。转 ArrayBuffer
    // 两边环境都认，行为更一致。
    zip.file(name, await r.blob.arrayBuffer());
  }
  return zip.generateAsync({ type: "blob" });
}

export { suggestOutputName };
