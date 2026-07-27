<script lang="ts">
  /**
   * 明水印实时预览：改参数即重绘，不跑完整流水线（不做暗水印、不做真的
   * JPEG/PNG 编码，纯 Canvas 绘制，图片本身也降到很小的预览尺寸），所以
   * 拖滑杆的时候能跟手。
   *
   * 底图（降采样+铺底或保留 alpha）只在文件、输出格式、铺底色变化时重新
   * 生成一次并缓存；纯排版参数（字体/字重/颜色/角度……）变化时只重绘
   * 明水印那一层，不重新解码图片。
   */
  import { fileToCanvas, flattenToColor, preserveAlphaCanvas, downsampleCanvas } from '../pipeline/canvasUtils';
  import { drawVisibleWatermark, type VisibleWatermarkOptions } from '../pipeline/visibleWatermark';
  import { resolveFontFamily } from '../fonts';
  import type { PersistedSettings } from '../settings';
  import Loader2 from '@lucide/svelte/icons/loader-circle';

  interface Props {
    file: File;
    settings: PersistedSettings;
  }
  let { file, settings }: Props = $props();

  const PREVIEW_MAX_DIM = 640;

  let previewCanvas: HTMLCanvasElement | undefined = $state();
  let baseCanvas: HTMLCanvasElement | null = null;
  let loading = $state(true);
  let errorMsg = $state('');

  const visibleOpts = $derived<VisibleWatermarkOptions>({
    text: settings.visibleText,
    position: settings.visiblePosition,
    opacity: settings.visibleOpacity,
    fontSizeRatio: settings.visibleFontSizeRatio,
    fontFamily: resolveFontFamily(settings.visibleFontPreset, settings.visibleFontCustom),
    fontWeight: settings.visibleFontWeight,
    tileDensity: settings.visibleTileDensity,
    rotationDeg: settings.visibleRotationDeg,
    textColor: settings.visibleTextColor,
    strokeWidthRatio: settings.visibleStrokeWidthRatio,
    strokeColor: settings.visibleStrokeColor,
  });

  function redraw() {
    if (!baseCanvas || !previewCanvas) return;
    previewCanvas.width = baseCanvas.width;
    previewCanvas.height = baseCanvas.height;
    const ctx = previewCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    ctx.drawImage(baseCanvas, 0, 0);
    drawVisibleWatermark(previewCanvas, visibleOpts);
  }

  // 加载是异步的（createImageBitmap 要等）；文件/格式/铺底色被快速连续改动时，
  // 用一个世代计数器丢弃"慢到达的旧请求"的结果，避免旧结果后到反而覆盖新的。
  let loadGeneration = 0;

  async function loadBase(currentFile: File, format: string, bgColor: string) {
    const myGeneration = ++loadGeneration;
    loading = true;
    errorMsg = '';
    try {
      const srcCanvas = await fileToCanvas(currentFile);
      let canvas =
        format === 'png'
          ? preserveAlphaCanvas(srcCanvas, srcCanvas.width, srcCanvas.height)
          : flattenToColor(srcCanvas, srcCanvas.width, srcCanvas.height, bgColor);
      canvas = downsampleCanvas(canvas, PREVIEW_MAX_DIM);
      if (myGeneration !== loadGeneration) return; // 这期间又来了更新的请求，这次结果作废
      baseCanvas = canvas;
      loading = false;
      redraw();
    } catch {
      if (myGeneration !== loadGeneration) return;
      errorMsg = '预览生成失败（不影响正式处理）';
      loading = false;
    }
  }

  // 会改变像素本身的因素变了：重新生成底图
  $effect(() => {
    loadBase(file, settings.outputFormat, settings.jpegBackgroundColor);
  });

  // 只是水印排版变了：用缓存底图直接重绘
  $effect(() => {
    void visibleOpts;
    redraw();
  });
</script>

<div class="checkerboard relative overflow-hidden rounded-lg border border-border">
  {#if loading}
    <div class="flex aspect-[4/3] items-center justify-center gap-1.5 text-xs text-muted-foreground">
      <Loader2 class="h-3.5 w-3.5 animate-spin" />
      预览生成中…
    </div>
  {:else if errorMsg}
    <div class="flex aspect-[4/3] items-center justify-center text-xs text-destructive">{errorMsg}</div>
  {/if}
  <canvas bind:this={previewCanvas} class="block h-auto w-full" class:hidden={loading || !!errorMsg}></canvas>
</div>

<style>
  .checkerboard {
    background-color: #f5f5f5;
    background-image:
      linear-gradient(45deg, #00000014 25%, transparent 25%),
      linear-gradient(-45deg, #00000014 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, #00000014 75%),
      linear-gradient(-45deg, transparent 75%, #00000014 75%);
    background-size: 16px 16px;
    background-position:
      0 0,
      0 8px,
      8px -8px,
      -8px 0px;
  }
  @media (prefers-color-scheme: dark) {
    .checkerboard {
      background-color: #2a2a2a;
      background-image:
        linear-gradient(45deg, #ffffff14 25%, transparent 25%),
        linear-gradient(-45deg, #ffffff14 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #ffffff14 75%),
        linear-gradient(-45deg, transparent 75%, #ffffff14 75%);
    }
  }
</style>
