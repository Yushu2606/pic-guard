/**
 * 流水线编排：四步固定顺序 —— 降采样 → 明水印 → 暗水印 → 压缩+元数据。
 * 透明转白底作为"第 0 步"提前到最开始（原因见 canvasUtils.ts 顶部注释）。
 */
import { flattenToWhite, downsampleCanvas, getCtx2d, fileToCanvas } from './canvasUtils';
import { drawVisibleWatermark, type VisibleWatermarkOptions } from './visibleWatermark';
import { exportFinalJpeg } from './compress';
import type { CopyrightFields } from './metadata';
import {
  embedWatermark,
  estimateRedundancy,
  MIN_RELIABLE_REDUNDANCY,
  CAPACITY_BYTES,
  type PixelBuffer,
} from '../core/blockWatermark';

export interface PipelineOptions {
  maxDimension: number;
  visible: VisibleWatermarkOptions;
  darkText: string;
  darkStrength: number;
  quality: number;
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
  averageRedundancy: number;
}

export interface PipelineResult {
  fileName: string;
  blob: Blob;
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
  usedText: '',
  capacityBytes: CAPACITY_BYTES,
  averageRedundancy: 0,
};

export async function processImage(file: File, opts: PipelineOptions): Promise<PipelineResult> {
  const t0 = performance.now();

  const srcCanvas = await fileToCanvas(file);
  let canvas = flattenToWhite(srcCanvas, srcCanvas.width, srcCanvas.height);

  canvas = downsampleCanvas(canvas, opts.maxDimension);

  drawVisibleWatermark(canvas, opts.visible);

  let darkWatermark: DarkWatermarkOutcome = noDarkWatermark;
  const darkText = opts.darkText.trim();
  if (darkText) {
    const redundancy = estimateRedundancy(canvas.width, canvas.height);
    if (redundancy < MIN_RELIABLE_REDUNDANCY) {
      darkWatermark = {
        ...noDarkWatermark,
        attempted: true,
        skipped: true,
        skipReason: '图片尺寸过小，嵌入冗余不足，已跳过暗水印（不影响其他三步）',
      };
    } else {
      const ctx = getCtx2d(canvas);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const pixelBuffer: PixelBuffer = { data: imageData.data, width: canvas.width, height: canvas.height };
      const embedResult = embedWatermark(pixelBuffer, darkText, { strength: opts.darkStrength });
      ctx.putImageData(
        new ImageData(embedResult.image.data, canvas.width, canvas.height),
        0,
        0
      );
      darkWatermark = {
        attempted: true,
        skipped: false,
        truncated: embedResult.truncated,
        usedBytes: embedResult.usedBytes,
        usedText: embedResult.usedText,
        capacityBytes: embedResult.capacityBytes,
        averageRedundancy: embedResult.averageRedundancy,
      };
    }
  }

  const blob = await exportFinalJpeg(canvas, { quality: opts.quality, copyright: opts.copyright });

  const t1 = performance.now();

  return {
    fileName: file.name,
    blob,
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
  onProgress?: (p: BatchProgress) => void
): Promise<PipelineResult[]> {
  const results: PipelineResult[] = [];
  for (let i = 0; i < files.length; i++) {
    onProgress?.({ done: i, total: files.length, currentName: files[i].name });
    const result = await processImage(files[i], opts);
    results.push(result);
    // 让出主线程一帧，批量处理时进度条/取消按钮能有响应
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress?.({ done: files.length, total: files.length, currentName: '' });
  return results;
}

function suggestOutputName(originalName: string): string {
  const dot = originalName.lastIndexOf('.');
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  return `${base}_pic-guard.jpg`;
}

export async function zipResults(results: PipelineResult[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const usedNames = new Set<string>();
  for (const r of results) {
    let name = suggestOutputName(r.fileName);
    let i = 2;
    while (usedNames.has(name)) {
      name = suggestOutputName(r.fileName).replace(/\.jpg$/, `_${i}.jpg`);
      i++;
    }
    usedNames.add(name);
    // 显式转成 ArrayBuffer 再喂给 JSZip：直接传 Blob 依赖 JSZip 内部的
    // FileReader 读取路径，浏览器里没问题，但 Node 测试环境没有 FileReader，
    // 会读取失败（test/unit/batch.test.ts 就是在测这个）。转 ArrayBuffer
    // 两边环境都认，行为更一致。
    zip.file(name, await r.blob.arrayBuffer());
  }
  return zip.generateAsync({ type: 'blob' });
}

export { suggestOutputName };
