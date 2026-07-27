import { describe, it, expect } from 'vitest';
import {
  embedWatermark,
  extractWatermark,
  computeBlockGrid,
  estimateRedundancy,
  MIN_RELIABLE_REDUNDANCY,
  CAPACITY_BYTES,
} from '../../src/lib/core/blockWatermark';
import { genTestImage } from '../node/gen-test-images';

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
