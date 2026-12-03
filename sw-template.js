// pic-guard Service Worker
// 手写、无第三方生成工具，方便审计。职责单一：
// 安装时把本次构建的全部静态资源缓存下来，之后一律 cache-first，
// 使 PWA 离线可用。不做任何跨域请求，不上报任何数据。

const CACHE_VERSION = "pic-guard-v1";
const PRECACHE_URLS = "__PRECACHE_URLS__";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

const SHARE_CACHE = "pic-guard-share-inbox";

// 系统分享面板"分享到 pic-guard"落地处理：manifest.share_target 把系统分享的
// 图片以 multipart/form-data POST 到本页。SW 在这里接住，把文件暂存进一个
// 专用 Cache（不是 IndexedDB，图省事，反正只是临时中转），然后 303 重定向回
// 首页并带上 ?shared=1，页面加载时把文件取出来喂给处理流程，随后清空暂存。
async function handleShareTarget(request) {
  const formData = await request.formData();
  const files = formData.getAll("images").filter((v) => v instanceof File);
  const cache = await caches.open(SHARE_CACHE);
  // 先清空旧的暂存，避免多次分享堆积
  const oldKeys = await cache.keys();
  await Promise.all(oldKeys.map((k) => cache.delete(k)));
  await Promise.all(
    files.map((file, i) =>
      cache.put(
        `/__shared__/${i}`,
        new Response(file, {
          headers: { "content-type": file.type || "application/octet-stream" },
        }),
      ),
    ),
  );
  await cache.put(
    "/__shared__/manifest.json",
    new Response(JSON.stringify({ count: files.length }), {
      headers: { "content-type": "application/json" },
    }),
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method === "POST" && url.origin === self.location.origin && url.pathname === "/") {
    event.respondWith(Response.redirect("/?shared=1", 303));
    event.waitUntil(handleShareTarget(req));
    return;
  }

  if (req.method !== "GET") return;
  if (url.origin !== self.location.origin) return; // 从不代理跨域请求

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => {
          if (req.mode === "navigate") return caches.match("/");
          return caches.match(req);
        });
    }),
  );
});
