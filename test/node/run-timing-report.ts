/**
 * 耗时/体积实测脚本：npx tsx test/node/run-timing-report.ts
 *
 * 方法说明（如实标注，别混着报）：
 * - 暗水印嵌入/提取（DCT 主体运算）：直接跑生产同款代码（src/lib/core），
 *   这部分的耗时数字在 Node 和浏览器里应该非常接近（都是纯 JS 数值运算，
 *   不涉及 DOM）。
 * - 降采样：Node 里用 sharp（libvips）代替 Canvas 计时，量级参考，不是
 *   浏览器 Canvas drawImage 的真实耗时（libvips 是原生代码，通常比
 *   Canvas2D 的 JS/GPU 路径更快，浏览器实测可能更慢，尤其是低端设备）。
 * - 明水印文字绘制：纯 Canvas 2D 文字/描边操作，Node 没有可用的无头 Canvas
 *   环境（试过 node-canvas，这台机器缺系统库编译不过），没法直接测，
 *   经验上这类操作在千级分辨率下通常是个位数到十几毫秒，量级远小于 DCT
 *   步骤，不是瓶颈。
 * - JPEG 编码：Node 用 sharp 代替 canvas.toBlob 计时，量级参考。
 * - EXIF/XMP 写入：纯 JS 字节操作，生产同款代码，数字可信。
 */
import { embedWatermark, extractWatermark } from "../../src/lib/core/blockWatermark";
import { buildExifApp1, injectApp1 } from "../../src/lib/core/exif";
import { buildXmpApp1 } from "../../src/lib/core/xmp";
import { genTestImage } from "./gen-test-images";
import sharp from "sharp";
import type { PixelBuffer } from "../../src/lib/core/blockWatermark";

function fmtMs(ms: number): string {
  return `${ms.toFixed(1)}ms`;
}
function fmtKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)}KB`;
}

async function toPixelBuffer(input: ReturnType<typeof sharp>): Promise<PixelBuffer> {
  const { data, info } = await input.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
    width: info.width,
    height: info.height,
  };
}

async function main() {
  console.log("# 耗时 / 体积实测\n");

  // 源图刻意比目标大，让"降采样"这一步有实际工作量
  const SRC_W = 3000;
  const SRC_H = 2250;
  const TARGET_LONG_EDGE = 2000;
  const MESSAGE = "xhs-20260727-兔子";
  const QUALITY = 0.85;

  const src = genTestImage("shape-mix", SRC_W, SRC_H, 999);
  const srcBuf = Buffer.from(src.data.buffer, src.data.byteOffset, src.data.length);
  const srcJpeg = await sharp(srcBuf, { raw: { width: SRC_W, height: SRC_H, channels: 4 } })
    .jpeg({ quality: 0.92 * 100 })
    .toBuffer();

  console.log(
    `源图：${SRC_W}x${SRC_H}，JPEG（quality 92 模拟"用户上传的原图"）体积 ${fmtKB(srcJpeg.length)}\n`,
  );

  // 1. 降采样（sharp 代替 Canvas，量级参考）
  let t0 = performance.now();
  const scale = TARGET_LONG_EDGE / Math.max(SRC_W, SRC_H);
  const downW = Math.round(SRC_W * scale);
  const downH = Math.round(SRC_H * scale);
  const downsampled = await toPixelBuffer(sharp(srcJpeg).resize(downW, downH));
  let t1 = performance.now();
  const downsampleMs = t1 - t0;
  console.log(
    `1. 降采样到 ${downW}x${downH}：${fmtMs(downsampleMs)}（sharp 代替 Canvas 计时，量级参考，见脚本头注释）`,
  );

  // 2. 明水印：Node 无头 Canvas 不可用，跳过实测，量级注明
  console.log(`2. 明水印（文字描边+填充）：未在 Node 侧实测（无可用无头 Canvas），经验量级 <20ms`);

  // 3. 暗水印嵌入——生产同款代码，数字可信
  t0 = performance.now();
  const embedded = embedWatermark(downsampled, MESSAGE);
  t1 = performance.now();
  const embedMs = t1 - t0;
  console.log(
    `3. 暗水印嵌入：${fmtMs(embedMs)}（${embedded.blockRows}x${embedded.blockCols} 块，冗余约 ${embedded.averageRedundancy.toFixed(0)}x，生产同款代码）`,
  );

  // 单独量化暗水印对体积的影响：同一张图，嵌入前/后分别导出 JPEG 对比
  const noWmBuf = Buffer.from(
    downsampled.data.buffer,
    downsampled.data.byteOffset,
    downsampled.data.length,
  );
  const noWmJpeg = await sharp(noWmBuf, { raw: { width: downW, height: downH, channels: 4 } })
    .jpeg({ quality: QUALITY * 100 })
    .toBuffer();

  // 4a. JPEG 导出（sharp 代替 canvas.toBlob，量级参考）
  t0 = performance.now();
  const outBuf = Buffer.from(
    embedded.image.data.buffer,
    embedded.image.data.byteOffset,
    embedded.image.data.length,
  );
  const finalJpeg = await sharp(outBuf, { raw: { width: downW, height: downH, channels: 4 } })
    .jpeg({ quality: QUALITY * 100 })
    .toBuffer();
  t1 = performance.now();
  const jpegEncodeMs = t1 - t0;
  console.log(
    `4a. JPEG 导出（quality ${QUALITY}）：${fmtMs(jpegEncodeMs)}（sharp 代替 canvas.toBlob 计时，量级参考），体积 ${fmtKB(finalJpeg.length)}`,
  );
  console.log(
    `    对比：同一张图不加暗水印导出体积 ${fmtKB(noWmJpeg.length)} —— 暗水印本身让体积增加约 ${fmtKB(finalJpeg.length - noWmJpeg.length)}（${(((finalJpeg.length - noWmJpeg.length) / noWmJpeg.length) * 100).toFixed(0)}%，DCT 扰动摊在几乎每个 8x8 块上，天然会降低可压缩性，是预期内的代价）`,
  );

  // 4b. EXIF+XMP 写入——生产同款代码
  t0 = performance.now();
  let withMeta = new Uint8Array(finalJpeg);
  const xmpSeg = buildXmpApp1({ artist: "示例工作室", copyright: "© 2026 示例工作室" });
  if (xmpSeg) withMeta = injectApp1(withMeta, xmpSeg);
  const exifSeg = buildExifApp1({ artist: "示例工作室", copyright: "© 2026 示例工作室" });
  if (exifSeg) withMeta = injectApp1(withMeta, exifSeg);
  t1 = performance.now();
  const metaMs = t1 - t0;
  console.log(
    `4b. EXIF+XMP 版权写入：${fmtMs(metaMs)}（生产同款代码），体积增加 ${withMeta.length - finalJpeg.length} 字节`,
  );

  const measuredTotal = downsampleMs + embedMs + jpegEncodeMs + metaMs;
  console.log(
    `\n实测步骤合计（不含明水印绘制、不含首次网络/资源加载——本项目没有 WASM，没有这项成本）：${fmtMs(measuredTotal)}`,
  );

  console.log(
    `\n最终产物：${downW}x${downH}，${fmtKB(withMeta.length)}（原图 ${fmtKB(srcJpeg.length)}，压缩比 ${((withMeta.length / srcJpeg.length) * 100).toFixed(0)}%）`,
  );

  // 提取耗时（验印页单次原生分辨率提取，不含重同步搜索）
  t0 = performance.now();
  const extractResult = extractWatermark(await toPixelBuffer(sharp(withMeta)));
  t1 = performance.now();
  console.log(
    `\n验印提取（原生分辨率，不需要重同步搜索时）：${fmtMs(t1 - t0)}，结果：${extractResult.valid ? "OK" : "FAIL"}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
