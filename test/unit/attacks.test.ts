/**
 * 攻击变换的回归测试（小样本、跑得快，跟着 `npm test`一起跑）。
 * 完整的达标判定（≥10 张图、统计成功率、生成报告表格）在
 * test/node/run-watermark-attack-report.ts（`npm run test:attack`），
 * 这里只是防止改动把攻击抗性改坏的常规回归测试，样本小很多。
 */
import { describe, it, expect } from 'vitest';
import { embedWatermark, extractWatermarkWithResync } from '../../src/lib/core/blockWatermark';
import { genTestImage } from '../node/gen-test-images';
import { jpegRecompress, resizeScale, resizeExact, cropEdges } from '../node/attacks';

const MESSAGE = 'pg-test-水印';

describe('攻击变换回归测试（小样本）', () => {
  it('JPEG 重压缩至 q0.6 后仍能提取（渐变图）', async () => {
    const src = genTestImage('gradient', 800, 600, 100);
    const embedded = embedWatermark(src, MESSAGE);
    const baseline = await jpegRecompress(embedded.image, 0.85);
    const attacked = await jpegRecompress(baseline, 0.6);
    const result = await extractWatermarkWithResync(attacked, resizeExact);
    expect(result.valid).toBe(true);
    expect(result.text).toBe(MESSAGE);
  });

  it('JPEG 重压缩至 q0.6 后仍能提取（图形混合图）', async () => {
    const src = genTestImage('shape-mix', 800, 600, 101);
    const embedded = embedWatermark(src, MESSAGE);
    const baseline = await jpegRecompress(embedded.image, 0.85);
    const attacked = await jpegRecompress(baseline, 0.6);
    const result = await extractWatermarkWithResync(attacked, resizeExact);
    expect(result.valid).toBe(true);
    expect(result.text).toBe(MESSAGE);
  });

  it('缩放到 80% 再压缩后，重同步搜索仍能命中提取', async () => {
    const src = genTestImage('noise', 800, 600, 102);
    const embedded = embedWatermark(src, MESSAGE);
    const baseline = await jpegRecompress(embedded.image, 0.85);
    const resized = await resizeScale(baseline, 0.8);
    const attacked = await jpegRecompress(resized, 0.85);
    const result = await extractWatermarkWithResync(attacked, resizeExact);
    expect(result.valid).toBe(true);
    expect(result.text).toBe(MESSAGE);
  });

  it(
    '裁边 5%：如实验证"这是已知局限"，不强制要求成功',
    async () => {
      const src = genTestImage('shape-mix', 800, 600, 103);
      const embedded = embedWatermark(src, MESSAGE);
      const baseline = await jpegRecompress(embedded.image, 0.85);
      const cropped = cropEdges(baseline, 0.05);
      const result = await extractWatermarkWithResync(cropped, resizeExact);
      // 不断言 valid 一定是 true 或 false——这里只是记录当前行为，真正的门槛判定
      // 和完整统计在 test:attack 报告里。这个测试只保证提取过程不抛异常、
      // 返回结构合法。裁剪会让重同步搜索把候选列表试穷（预期找不到），
      // 比其他攻击测试慢，所以单独给更长的超时。
      expect(typeof result.valid).toBe('boolean');
    },
    15000
  );

  it('未攻击的基准情况必须能提取（作为其余测试的对照组）', async () => {
    const src = genTestImage('gradient', 800, 600, 104);
    const embedded = embedWatermark(src, MESSAGE);
    const baseline = await jpegRecompress(embedded.image, 0.85);
    const result = await extractWatermarkWithResync(baseline, resizeExact);
    expect(result.valid).toBe(true);
    expect(result.resynced).toBe(false); // 不该需要搜索，原生分辨率应该直接命中
  });
});
