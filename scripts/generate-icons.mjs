// 从 public/icons/*.svg 生成 PWA 所需的 PNG 图标。手动跑一次即可
// （图标改了再跑一次）：node scripts/generate-icons.mjs
// 用 sharp 光栅化——这是本仓库唯一一处"图标资源生成脚本"，不产出任何
// 运行时代码，跟 PWA 本身零网络请求的承诺无关。图标是纯几何图形，不是
// 任何真实图片。
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');

async function render(srcSvg, outPng, size) {
  const svg = readFileSync(resolve(iconsDir, srcSvg));
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(resolve(iconsDir, outPng));
  console.log(`  ${outPng} (${size}x${size}) 完成`);
}

async function main() {
  await render('icon.svg', 'icon-192.png', 192);
  await render('icon.svg', 'icon-512.png', 512);
  await render('icon-maskable-source.svg', 'icon-maskable-512.png', 512);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
