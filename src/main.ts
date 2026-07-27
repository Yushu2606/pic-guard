import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app 挂载点不存在');

const app = mount(App, { target });

// PWA 离线可用：只在生产构建里注册（dev 模式下 /sw.js 不存在，会 404）。
// 只缓存本页自己的静态资源，见 sw-template.js 顶部注释。
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 离线能力是增强项，注册失败不影响主流程可用性
    });
  });
}

export default app;
