<script lang="ts">
  /**
   * 处理前后对比滑块——委托人列为"插槽先留出来，成本低就直接做"的项，
   * 实现成本确实不高（纯 CSS clip-path + pointer 事件），直接做上了。
   */
  interface Props {
    beforeSrc: string;
    afterSrc: string;
    alt?: string;
  }
  let { beforeSrc, afterSrc, alt = '处理前后对比' }: Props = $props();

  let container: HTMLDivElement | undefined = $state();
  let divider = $state(50);
  let dragging = $state(false);

  function updateFromClientX(clientX: number) {
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    divider = Math.max(0, Math.min(100, pct));
  }

  function onPointerDown(e: PointerEvent) {
    dragging = true;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    updateFromClientX(e.clientX);
  }
  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  }
  function onPointerUp() {
    dragging = false;
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') divider = Math.max(0, divider - 2);
    else if (e.key === 'ArrowRight') divider = Math.min(100, divider + 2);
  }
</script>

<div
  bind:this={container}
  role="presentation"
  class="relative w-full touch-none select-none overflow-hidden rounded-lg border border-border bg-muted"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
>
  <img src={afterSrc} {alt} class="pointer-events-none block h-auto w-full select-none" draggable="false" />
  <div
    class="pointer-events-none absolute inset-0 overflow-hidden"
    style={`clip-path: inset(0 ${100 - divider}% 0 0)`}
  >
    <img src={beforeSrc} {alt} class="pointer-events-none block h-auto w-full max-w-none select-none" draggable="false" />
  </div>

  <div class="pointer-events-none absolute inset-y-0" style={`left: ${divider}%`}>
    <div class="absolute inset-y-0 -ml-px w-0.5 bg-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.2)]"></div>
  </div>

  <div
    role="slider"
    tabindex="0"
    aria-label="对比分界线，左右拖动查看处理前后"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(divider)}
    class="absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border border-border bg-card shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    style={`left: ${divider}%`}
    onpointerdown={onPointerDown}
    onkeydown={onKeydown}
  >
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 3L1 6.5L4 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M9 3L12 6.5L9 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </div>

  <span class="pointer-events-none absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">原图</span>
  <span class="pointer-events-none absolute right-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">处理后</span>
</div>
