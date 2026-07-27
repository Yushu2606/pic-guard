/**
 * 系统分享面板"分享到 pic-guard"落地：sw-template.js 把 POST 进来的图片暂存进
 * 一个专用 Cache，重定向回 `/?shared=1`。这里负责把暂存的文件取出来、转成
 * File 对象、然后清空暂存（一次性，不重复消费）。
 */
const SHARE_CACHE = 'pic-guard-share-inbox';

export function hasIncomingShare(): boolean {
  if (typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).has('shared');
}

export async function consumeSharedFiles(): Promise<File[]> {
  if (!hasIncomingShare() || typeof caches === 'undefined') return [];

  // 清掉地址栏上的 ?shared=1，避免刷新页面重复触发
  const url = new URL(location.href);
  url.searchParams.delete('shared');
  history.replaceState(null, '', url.toString());

  try {
    const cache = await caches.open(SHARE_CACHE);
    const manifestRes = await cache.match('/__shared__/manifest.json');
    if (!manifestRes) return [];
    const { count } = (await manifestRes.json()) as { count: number };

    const files: File[] = [];
    for (let i = 0; i < count; i++) {
      const res = await cache.match(`/__shared__/${i}`);
      if (!res) continue;
      const blob = await res.blob();
      files.push(new File([blob], `分享的图片_${i + 1}.jpg`, { type: blob.type || 'image/jpeg' }));
    }

    const keys = await cache.keys();
    await Promise.all(keys.map((k) => cache.delete(k)));

    return files;
  } catch {
    return [];
  }
}
