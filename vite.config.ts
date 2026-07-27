import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 构建后生成 Service Worker 预缓存清单。
 * 手写 SW（不用第三方 SW 生成插件），保持可审计——
 * 这个插件只做一件事：读取 sw-template.js，把 vite build 实际产出的
 * 文件列表填进 __PRECACHE_URLS__ 占位符，写到 dist/sw.js。
 * 不依赖 publicDir 拷贝时机，模板文件本身不放在 public/ 里。
 */
function swManifestPlugin() {
  return {
    name: 'pic-guard-sw-manifest',
    apply: 'build' as const,
    writeBundle(_options: unknown, bundle: Record<string, { fileName: string }>) {
      const files = Object.values(bundle)
        .map((f) => f.fileName)
        .filter((name) => !name.endsWith('.map'))
        .map((name) => '/' + name);
      files.push('/manifest.webmanifest');
      files.push('/icons/icon.svg');
      files.push('/icons/icon-192.png');
      files.push('/icons/icon-512.png');
      files.push('/icons/icon-maskable-512.png');
      files.push('/');

      const distDir = resolve(__dirname, 'dist');
      const templatePath = resolve(__dirname, 'sw-template.js');
      const template = readFileSync(templatePath, 'utf-8');
      const list = JSON.stringify(Array.from(new Set(files)), null, 2);
      const out = template.replace('"__PRECACHE_URLS__"', list);
      writeFileSync(resolve(distDir, 'sw.js'), out, 'utf-8');
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), svelte(), swManifestPlugin()],
  build: {
    target: 'es2020',
  },
  worker: {
    format: 'es',
  },
});
