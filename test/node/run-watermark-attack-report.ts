/**
 * 攻击实测报告生成脚本：npm run test:attack
 *
 * 方法：程序生成 N 张测试图（渐变/噪声/图形混合，不用任何真实图片）→
 * 用生产同款算法（src/lib/core/blockWatermark.ts）嵌入水印 → 模拟一次
 * "下载得到的 JPEG"（quality 0.85，对齐流水线默认值）→ 对这份 JPEG 施加
 * 三种攻击（sharp 做变换，见 attacks.ts）→ 用同一套提取代码解水印 → 统计
 * 成功率。达标线：重压缩 q0.6 ≥90%，缩放 80% ≥80%，裁边只如实报告不设线。
 */
import { embedWatermark, extractWatermark, extractWatermarkWithResync, DEFAULT_DELTA } from '../../src/lib/core/blockWatermark';
import { genTestSuite } from './gen-test-images';
import { jpegRecompress, resizeScale, resizeExact, cropEdges } from './attacks';

const N_IMAGES = 12;
const WIDTH = 1600;
const HEIGHT = 1200;
const MESSAGE = 'xhs-20260727-兔子';
const PIPELINE_JPEG_QUALITY = 0.85;
const RECOMPRESS_QUALITY = 0.6;
const RESIZE_SCALE = 0.8;
const RESIZE_RECOMPRESS_QUALITY = 0.85;
const CROP_FRACTION = 0.05;

interface AttackRow {
  index: number;
  kind: string;
  noAttack: boolean;
  recompress: boolean;
  resize: boolean;
  crop: boolean;
}

async function main() {
  const strengthArg = process.argv.find((a) => a.startsWith('--strength='));
  const strength = strengthArg ? Number(strengthArg.split('=')[1]) : 1;

  console.log(`# 暗水印攻击实测报告\n`);
  console.log(`测试图：${N_IMAGES} 张，${WIDTH}x${HEIGHT}，程序生成（渐变/噪声/图形混合）`);
  console.log(`消息："${MESSAGE}"，嵌入强度倍率 strength=${strength}（DEFAULT_DELTA=${DEFAULT_DELTA}，实际 delta=${DEFAULT_DELTA * strength}）`);
  console.log(`基准 JPEG 质量：${PIPELINE_JPEG_QUALITY}（对齐流水线默认导出质量）\n`);

  const images = genTestSuite(N_IMAGES, WIDTH, HEIGHT, 20260727);
  const rows: AttackRow[] = [];

  for (let i = 0; i < images.length; i++) {
    const src = images[i];
    const embedded = embedWatermark(src, MESSAGE, { strength });
    const baseline = await jpegRecompress(embedded.image, PIPELINE_JPEG_QUALITY);

    const noAttackResult = extractWatermark(baseline);

    const recompressed = await jpegRecompress(baseline, RECOMPRESS_QUALITY);
    const recompressResult = await extractWatermarkWithResync(recompressed, resizeExact);

    const resized = await resizeScale(baseline, RESIZE_SCALE);
    const resizedRecompressed = await jpegRecompress(resized, RESIZE_RECOMPRESS_QUALITY);
    const resizeResult = await extractWatermarkWithResync(resizedRecompressed, resizeExact);

    const cropped = cropEdges(baseline, CROP_FRACTION);
    const cropResult = await extractWatermarkWithResync(cropped, resizeExact);

    const kindNames = ['gradient', 'noise', 'shape-mix'];
    rows.push({
      index: i,
      kind: kindNames[i % 3],
      noAttack: noAttackResult.valid && noAttackResult.text === MESSAGE,
      recompress: recompressResult.valid && recompressResult.text === MESSAGE,
      resize: resizeResult.valid && resizeResult.text === MESSAGE,
      crop: cropResult.valid && cropResult.text === MESSAGE,
    });

    process.stderr.write(`  [${i + 1}/${images.length}] ${kindNames[i % 3]} 完成\n`);
  }

  const pct = (pred: (r: AttackRow) => boolean) =>
    ((rows.filter(pred).length / rows.length) * 100).toFixed(1);

  console.log('\n| # | 图类型 | 无攻击 | 重压缩q0.6 | 缩放80%+重压缩 | 裁边5% |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows) {
    console.log(
      `| ${r.index + 1} | ${r.kind} | ${r.noAttack ? 'OK' : 'FAIL'} | ${r.recompress ? 'OK' : 'FAIL'} | ${r.resize ? 'OK' : 'FAIL'} | ${r.crop ? 'OK' : 'FAIL'} |`
    );
  }

  const noAttackPct = pct((r) => r.noAttack);
  const recompressPct = pct((r) => r.recompress);
  const resizePct = pct((r) => r.resize);
  const cropPct = pct((r) => r.crop);

  console.log('\n## 汇总\n');
  console.log(`- 无攻击（基准可用性）：${noAttackPct}%`);
  console.log(`- JPEG 重压缩至 q0.6：${recompressPct}%（门槛 ≥90%）`);
  console.log(`- 缩放到 80% + 重压缩：${resizePct}%（门槛 ≥80%）`);
  console.log(`- 四边各裁 5%：${cropPct}%（无门槛，已知局限，如实报告）`);

  const pass = Number(recompressPct) >= 90 && Number(resizePct) >= 80;
  console.log(`\n结论：${pass ? '达标' : '未达标'}`);
  if (!pass) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
