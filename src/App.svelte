<script lang="ts">
  import { Tabs } from 'bits-ui';
  import ProcessView from './lib/views/ProcessView.svelte';
  import VerifyView from './lib/views/VerifyView.svelte';
  import { APP_NAME, APP_TAGLINE } from './lib/constants';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import { cn } from './lib/utils';

  let activeTab = $state<'process' | 'verify'>('process');
</script>

<div class="mx-auto flex min-h-full max-w-2xl flex-col gap-5 px-4 pb-16 pt-6 sm:px-6">
  <header class="flex flex-col gap-3">
    <div class="flex items-center gap-2">
      <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ShieldCheck class="h-4.5 w-4.5" />
      </div>
      <div>
        <h1 class="text-base font-semibold leading-tight">{APP_NAME} <span class="font-sans text-xs font-normal text-muted-foreground">pic-guard</span></h1>
        <p class="text-xs text-muted-foreground">{APP_TAGLINE}</p>
      </div>
    </div>

    <div
      class="flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/[0.06] px-3 py-2.5 text-xs leading-relaxed text-foreground/85"
    >
      <ShieldCheck class="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
      <p>
        <strong class="font-semibold">图片全程在你的浏览器本地处理，不会上传到任何服务器。</strong>
        本页运行时零网络请求（严格 CSP 自证：<code class="rounded bg-muted px-1 py-0.5 font-mono">connect-src 'self'</code>，唯一联网行为是 Service
        Worker 缓存本页自身的静态文件，用于离线可用）。可以断网试试，一样能用。
      </p>
    </div>
  </header>

  <Tabs.Root bind:value={activeTab} class="flex flex-col gap-4">
    <Tabs.List class="inline-flex w-fit gap-0.5 rounded-md border border-border bg-muted/50 p-0.5">
      <Tabs.Trigger
        value="process"
        class={cn(
          'rounded-[calc(var(--radius-md)-2px)] px-3.5 py-1.5 text-sm font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
          'data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=inactive]:text-muted-foreground data-[state=inactive]:hover:text-foreground'
        )}
      >
        处理
      </Tabs.Trigger>
      <Tabs.Trigger
        value="verify"
        class={cn(
          'rounded-[calc(var(--radius-md)-2px)] px-3.5 py-1.5 text-sm font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
          'data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=inactive]:text-muted-foreground data-[state=inactive]:hover:text-foreground'
        )}
      >
        验印
      </Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="process">
      <ProcessView />
    </Tabs.Content>
    <Tabs.Content value="verify">
      <VerifyView />
    </Tabs.Content>
  </Tabs.Root>

  <footer class="mt-4 flex flex-col gap-1 border-t border-border pt-4 text-center text-[11px] text-muted-foreground">
    <p>开源仓库：待发布（委托人定名后补链接）</p>
    <p>不上传、不联网、不留存——离开这个页面，什么都不会留下</p>
  </footer>
</div>
