/**
 * 攻击实测报告生成脚本：npm run test:attack（本机环境用 bun 直跑，见
 * package.json——本机 node 是 bun 的 shim，tsx 的 CJS 加载在它下面会报错，
 * bun 原生认 TS/ESM，不需要 tsx；sharp 这类原生插件在 bun 下实测正常）。
 *
 * 方法：程序生成 N 张测试图（渐变/噪声/图形混合，不用任何真实图片）→
 * 用生产同款算法（src/lib/core/blockWatermark.ts）嵌入水印 → 模拟一次
 * "下载得到的 JPEG"（quality 0.85，对齐流水线默认值）→ 对这份 JPEG 施加
 * 三种攻击（sharp 做变换，见 attacks.ts）→ 用同一套提取代码解水印 → 统计
 * 成功率。达标线：重压缩 q0.6 ≥90%，缩放 80% ≥80%，裁边只如实报告不设线。
 *
 * v1.1 追加透明图两条链路（不设硬门槛，如实报告数字）：
 *   - 往返：PNG 输入 → alpha 感知嵌入 → 不铺底直接提取（PNG 输出场景）。
 *   - 退化：同样嵌入 → 铺白底 → JPEG q0.85 → 提取（下游把透明图转成 JPEG
 *     这种"图片本来带透明通道、但最终还是变成了不透明 JPEG"的场景）。
 */
import {
  embedWatermark,
  extractWatermark,
  extractWatermarkWithResync,
  DEFAULT_DELTA,
} from "../../src/lib/core/blockWatermark";
import { genTestSuite, genTransparentTestSuite } from "./gen-test-images";
import { jpegRecompress, resizeScale, resizeExact, cropEdges, flattenToColor } from "./attacks";

const N_IMAGES = 12;
const WIDTH = 1600;
const HEIGHT = 1200;
const MESSAGE = "xhs-20260727-兔子";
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
  const strengthArg = process.argv.find((a) => a.startsWith("--strength="));
  const strength = strengthArg ? Number(strengthArg.split("=")[1]) : 1;

  console.log(`# 暗水印攻击实测报告\n`);
  console.log(`测试图：${N_IMAGES} 张，${WIDTH}x${HEIGHT}，程序生成（渐变/噪声/图形混合）`);
  console.log(
    `消息："${MESSAGE}"，嵌入强度倍率 strength=${strength}（DEFAULT_DELTA=${DEFAULT_DELTA}，实际 delta=${DEFAULT_DELTA * strength}）`,
  );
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

    const kindNames = ["gradient", "noise", "shape-mix"];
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

  console.log("\n| # | 图类型 | 无攻击 | 重压缩q0.6 | 缩放80%+重压缩 | 裁边5% |");
  console.log("|---|---|---|---|---|---|");
  for (const r of rows) {
    console.log(
      `| ${r.index + 1} | ${r.kind} | ${r.noAttack ? "OK" : "FAIL"} | ${r.recompress ? "OK" : "FAIL"} | ${r.resize ? "OK" : "FAIL"} | ${r.crop ? "OK" : "FAIL"} |`,
    );
  }

  const noAttackPct = pct((r) => r.noAttack);
  const recompressPct = pct((r) => r.recompress);
  const resizePct = pct((r) => r.resize);
  const cropPct = pct((r) => r.crop);

  console.log("\n## 汇总\n");
  console.log(`- 无攻击（基准可用性）：${noAttackPct}%`);
  console.log(`- JPEG 重压缩至 q0.6：${recompressPct}%（门槛 ≥90%）`);
  console.log(`- 缩放到 80% + 重压缩：${resizePct}%（门槛 ≥80%）`);
  console.log(`- 四边各裁 5%：${cropPct}%（无门槛，已知局限，如实报告）`);

  const pass = Number(recompressPct) >= 90 && Number(resizePct) >= 80;
  console.log(`\n结论：${pass ? "达标" : "未达标"}`);
  if (!pass) process.exitCode = 1;

  await runTransparentSuite(strength);
}

interface TransparentRow {
  index: number;
  participatingBlocks: number;
  totalBlocks: number;
  roundTrip: boolean;
  degraded: boolean;
}

/** v1.1：透明图两条链路的实测（往返 + 铺底退化），不设硬门槛，如实报告。 */
async function runTransparentSuite(strength: number): Promise<void> {
  console.log(`\n\n# 暗水印 · 透明图实测（v1.1）\n`);
  console.log(
    `测试图：${N_IMAGES} 张，${WIDTH}x${HEIGHT}，程序生成（中心不透明主体 + 半透明光效过渡环 + 全透明背景）`,
  );
  console.log(`alpha 参与阈值：块内最小 alpha ≥ 240 才计入嵌入/投票\n`);

  const images = genTransparentTestSuite(N_IMAGES, WIDTH, HEIGHT, 88888888);
  const rows: TransparentRow[] = [];

  for (let i = 0; i < images.length; i++) {
    const src = images[i];
    const embedded = embedWatermark(src, MESSAGE, { strength });

    // 往返：不铺底，直接从（还带 alpha 的）嵌入结果里提取——对应"输出选 PNG"
    const roundTripResult = extractWatermark(embedded.image);

    // 退化：铺白底 -> JPEG q0.85 -> 提取——对应"透明图最终还是被转成了不透明 JPEG"
    const flattened = await flattenToColor(embedded.image, "#ffffff");
    const jpeg = await jpegRecompress(flattened, PIPELINE_JPEG_QUALITY);
    const degradedResult = extractWatermark(jpeg);

    rows.push({
      index: i,
      participatingBlocks: embedded.participatingBlocks,
      totalBlocks: embedded.totalBlocks,
      roundTrip: roundTripResult.valid && roundTripResult.text === MESSAGE,
      degraded: degradedResult.valid && degradedResult.text === MESSAGE,
    });
    process.stderr.write(`  [透明图 ${i + 1}/${images.length}] 完成\n`);
  }

  console.log("| # | 参与块/总块 | PNG 往返 | 铺白底+JPEG q0.85 退化 |");
  console.log("|---|---|---|---|");
  for (const r of rows) {
    console.log(
      `| ${r.index + 1} | ${r.participatingBlocks}/${r.totalBlocks} | ${r.roundTrip ? "OK" : "FAIL"} | ${r.degraded ? "OK" : "FAIL"} |`,
    );
  }

  const roundTripPct = ((rows.filter((r) => r.roundTrip).length / rows.length) * 100).toFixed(1);
  const degradedPct = ((rows.filter((r) => r.degraded).length / rows.length) * 100).toFixed(1);

  console.log("\n## 汇总（透明图，无硬门槛）\n");
  console.log(`- PNG 往返（不铺底）：${roundTripPct}%`);
  console.log(`- 铺白底转 JPEG q0.85 退化路径：${degradedPct}%`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
