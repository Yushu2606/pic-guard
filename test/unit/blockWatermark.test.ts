import { describe, it, expect } from 'vitest';
import {
  embedWatermark,
  extractWatermark,
  computeBlockGrid,
  estimateRedundancy,
  estimateCapacity,
  MIN_RELIABLE_REDUNDANCY,
  CAPACITY_BYTES,
  ALPHA_OPAQUE_THRESHOLD,
} from '../../src/lib/core/blockWatermark';
import { genTestImage, genTransparentTestImage } from '../node/gen-test-images';
import { flattenToColor, jpegRecompress } from '../node/attacks';
import type { PixelBuffer } from '../../src/lib/core/blockWatermark';

describe('embedWatermark / extractWatermark 往返（无攻击）', () => {
  it('渐变图：嵌入后原样提取应该成功', () => {
    const img = genTestImage('gradient', 800, 600, 1);
    const embedded = embedWatermark(img, 'hello-pic-guard');
    const result = extractWatermark(embedded.image);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('hello-pic-guard');
  });

  it('噪声图：嵌入后原样提取应该成功', () => {
    const img = genTestImage('noise', 800, 600, 2);
    const embedded = embedWatermark(img, 'noise-test-图片');
    const result = extractWatermark(embedded.image);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('noise-test-图片');
  });

  it('图形混合图：嵌入后原样提取应该成功', () => {
    const img = genTestImage('shape-mix', 1200, 900, 3);
    const embedded = embedWatermark(img, 'xhs-20260727-兔子');
    const result = extractWatermark(embedded.image);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('xhs-20260727-兔子');
  });

  it('空字符串水印（相当于不启用）也不应该崩溃，且提取结果合法', () => {
    const img = genTestImage('gradient', 400, 400, 4);
    const embedded = embedWatermark(img, '');
    const result = extractWatermark(embedded.image);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('');
  });

  it('不改变图片尺寸', () => {
    const img = genTestImage('gradient', 777, 555, 5);
    const embedded = embedWatermark(img, 'size-check');
    expect(embedded.image.width).toBe(777);
    expect(embedded.image.height).toBe(555);
  });

  it('原始图片对象不会被就地修改（返回的是拷贝）', () => {
    const img = genTestImage('gradient', 200, 200, 6);
    const snapshot = img.data.slice();
    embedWatermark(img, 'do-not-mutate');
    expect(img.data).toEqual(snapshot);
  });

  it('未嵌入过水印的图片提取应报告未检出，而不是抛出异常或凑出乱码文本', () => {
    const img = genTestImage('noise', 400, 400, 7);
    const result = extractWatermark(img);
    expect(result.valid).toBe(false);
  });

  it('超出容量的文本会被截断，提取出的是截断后的文本', () => {
    const img = genTestImage('shape-mix', 1200, 900, 8);
    const longText = 'x'.repeat(CAPACITY_BYTES + 10);
    const embedded = embedWatermark(img, longText);
    expect(embedded.truncated).toBe(true);
    expect(embedded.usedBytes).toBe(CAPACITY_BYTES);
    const result = extractWatermark(embedded.image);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('x'.repeat(CAPACITY_BYTES));
  });
});

describe('v1.1 alpha 感知：透明图往返与退化路径', () => {
  it('PNG 往返（不铺底）：中心不透明主体 + 半透明光效环 + 全透明背景，嵌入后直接提取应成功', () => {
    const img = genTransparentTestImage(1200, 900, 501);
    const embedded = embedWatermark(img, 'alpha-round-trip');
    expect(embedded.skipped).toBe(false);
    expect(embedded.participatingBlocks).toBeLessThan(embedded.totalBlocks); // 确实有块被透明区排除了
    expect(embedded.participatingBlocks).toBeGreaterThan(0);

    const result = extractWatermark(embedded.image);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('alpha-round-trip');
  });

  it('退化路径：透明图嵌入 → 铺白底 → JPEG q0.85 → 仍能提取（全块投票+幅度加权冗余兜底）', async () => {
    const img = genTransparentTestImage(1200, 900, 502);
    const embedded = embedWatermark(img, 'flatten-degrade');
    const flattened = await flattenToColor(embedded.image, '#ffffff');
    const jpeg = await jpegRecompress(flattened, 0.85);
    const result = extractWatermark(jpeg);
    expect(result.valid).toBe(true);
    expect(result.text).toBe('flatten-degrade');
  });

  it('alpha 通道本身不会被嵌入过程修改', () => {
    const img = genTransparentTestImage(800, 600, 503);
    const originalAlpha = Array.from(img.data.filter((_, i) => i % 4 === 3));
    const embedded = embedWatermark(img, 'alpha-untouched');
    const newAlpha = Array.from(embedded.image.data.filter((_, i) => i % 4 === 3));
    expect(newAlpha).toEqual(originalAlpha);
  });

  it('容量不足（透明区域过大）时明确跳过，不静默失败，也不改动图片', () => {
    const w = 400;
    const h = 300;
    const tiny: PixelBuffer = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    // 整张图全透明，只留左上角 32x32 不透明——不够撑起 280 位帧的可靠冗余
    for (let i = 0; i < tiny.data.length; i += 4) {
      tiny.data[i] = 120;
      tiny.data[i + 1] = 120;
      tiny.data[i + 2] = 120;
      tiny.data[i + 3] = 0;
    }
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const o = (y * w + x) * 4;
        tiny.data[o] = 200;
        tiny.data[o + 1] = 80;
        tiny.data[o + 2] = 40;
        tiny.data[o + 3] = 255;
      }
    }
    const snapshot = tiny.data.slice();
    const embedded = embedWatermark(tiny, '这段文字装不下');
    expect(embedded.skipped).toBe(true);
    expect(embedded.skipReason).toContain('透明区域过大');
    expect(embedded.image.data).toEqual(snapshot); // 跳过时图片原样返回，不做任何改动
  });

  it('estimateCapacity：全不透明图的参与块数等于总块数（v1.0 场景零回归）', () => {
    const img = genTestImage('shape-mix', 800, 600, 9);
    const cap = estimateCapacity(img);
    expect(cap.participatingBlocks).toBe(cap.totalBlocks);
    expect(cap.reliable).toBe(true);
  });

  it('estimateCapacity：块内只要有一个像素 alpha 低于阈值，整块就不参与', () => {
    const w = 16;
    const h = 8;
    const img: PixelBuffer = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 200;
      img.data[i + 3] = 255;
    }
    // 第一个 8x8 块里塞一个刚好低于阈值的像素
    const spoilOffset = (3 * w + 3) * 4 + 3;
    img.data[spoilOffset] = ALPHA_OPAQUE_THRESHOLD - 1;
    const cap = estimateCapacity(img);
    expect(cap.totalBlocks).toBe(2); // 16x8 = 2 个 8x8 块
    expect(cap.participatingBlocks).toBe(1); // 另一个块不受影响，正常参与
  });
});

describe('图片尺寸与冗余度', () => {
  it('computeBlockGrid 按 8px 取整', () => {
    expect(computeBlockGrid(100, 65)).toEqual({ rows: 8, cols: 12 });
  });

  it('estimateRedundancy 随图片增大而增大', () => {
    const small = estimateRedundancy(400, 300);
    const large = estimateRedundancy(1600, 1200);
    expect(large).toBeGreaterThan(small);
  });

  it('极小图片的冗余度低于可靠阈值——UI 应据此跳过暗水印步骤', () => {
    const tiny = estimateRedundancy(64, 64);
    expect(tiny).toBeLessThan(MIN_RELIABLE_REDUNDANCY);
  });

  it('默认降采样目标尺寸（1600 长边）下冗余度远高于可靠阈值', () => {
    const typical = estimateRedundancy(1600, 1200);
    expect(typical).toBeGreaterThan(MIN_RELIABLE_REDUNDANCY * 5);
  });
});
