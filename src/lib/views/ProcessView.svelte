<script lang="ts">
  import Dropzone from '../components/Dropzone.svelte';
  import SettingsPanel from '../components/SettingsPanel.svelte';
  import ResultCard from '../components/ResultCard.svelte';
  import WatermarkPreview from '../components/WatermarkPreview.svelte';
  import Button from '../components/ui/Button.svelte';
  import ProgressBar from '../components/ui/ProgressBar.svelte';
  import Card from '../components/ui/Card.svelte';
  import { settingsStore } from '../stores/settingsStore.svelte';
  import { processBatch, zipResults, type PipelineResult, type BatchProgress } from '../pipeline/process';
  import { VISIBLE_WATERMARK_DEFAULTS } from '../pipeline/visibleWatermark';
  import { resolveFontFamily } from '../fonts';
  import { hasIncomingShare, consumeSharedFiles } from '../shareTarget';
  import Package from '@lucide/svelte/icons/package';
  import Wand2 from '@lucide/svelte/icons/wand-sparkles';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';

  const s = settingsStore.value;

  let files = $state<File[]>([]);
  let results = $state<PipelineResult[] | null>(null);
  let processing = $state(false);
  let progress = $state<BatchProgress | null>(null);
  let errorMsg = $state('');

  let beforeUrls = $state<string[]>([]);
  let afterUrls = $state<string[]>([]);

  function revokeAll() {
    for (const u of beforeUrls) URL.revokeObjectURL(u);
    for (const u of afterUrls) URL.revokeObjectURL(u);
    beforeUrls = [];
    afterUrls = [];
  }

  function onFiles(picked: File[]) {
    if (!picked.length) return;
    revokeAll();
    files = picked;
    results = null;
    errorMsg = '';
  }

  function resetAll() {
    revokeAll();
    files = [];
    results = null;
    errorMsg = '';
    processing = false;
    progress = null;
  }

  async function runPipeline() {
    if (!files.length || processing) return;
    processing = true;
    errorMsg = '';
    results = null;
    progress = { done: 0, total: files.length, currentName: files[0]?.name ?? '' };

    try {
      const opts = {
        maxDimension: s.maxDimension,
        visible: {
          text: s.visibleText,
          position: s.visiblePosition,
          opacity: s.visibleOpacity,
          fontSizeRatio: s.visibleFontSizeRatio,
          fontFamily: resolveFontFamily(s.visibleFontPreset, s.visibleFontCustom),
          fontWeight: s.visibleFontWeight,
          tileDensity: s.visibleTileDensity,
          rotationDeg: s.visibleRotationDeg,
          textColor: s.visibleTextColor,
          strokeWidthRatio: s.visibleStrokeWidthRatio,
          strokeColor: s.visibleStrokeColor,
        },
        darkText: s.darkText,
        darkStrength: s.darkStrength,
        outputFormat: s.outputFormat,
        jpegBackgroundColor: s.jpegBackgroundColor,
        quality: s.quality,
        copyright: { artist: s.artistText || undefined, copyright: s.copyrightText || undefined },
      };

      const done = await processBatch(files, opts, (p) => (progress = p));
      results = done;
      beforeUrls = files.map((f) => URL.createObjectURL(f));
      afterUrls = done.map((r) => URL.createObjectURL(r.blob));
    } catch (e) {
      errorMsg = e instanceof Error ? e.message : '处理失败，请换一张图片再试';
    } finally {
      processing = false;
      progress = null;
    }
  }

  async function downloadZip() {
    if (!results) return;
    const blob = await zipResults(results);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pic-guard_批量处理结果.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  $effect(() => {
    return () => revokeAll();
  });

  $effect(() => {
    if (hasIncomingShare()) {
      consumeSharedFiles().then((shared) => {
        if (shared.length) onFiles(shared);
      });
    }
  });
</script>

<div class="flex flex-col gap-5">
  {#if !files.length}
    <Dropzone onFiles={onFiles} />
    <p class="text-center text-xs text-muted-foreground">
      默认水印占位文字为「{VISIBLE_WATERMARK_DEFAULTS.text}」，记得在下面填上你自己的
    </p>
  {:else}
    <Card>
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="truncate text-sm font-medium">
            已选择 {files.length} 张图片{files.length === 1 ? `：${files[0].name}` : ''}
          </p>
          <p class="text-xs text-muted-foreground">确认下方参数后点击「开始处理」</p>
        </div>
        <Button variant="ghost" size="sm" onclick={resetAll} disabled={processing}>
          <RotateCcw class="h-3.5 w-3.5" />
          重选
        </Button>
      </div>
    </Card>

    <WatermarkPreview file={files[0]} settings={s} />

    <SettingsPanel />

    <Button size="lg" class="w-full" onclick={runPipeline} disabled={processing}>
      <Wand2 class="h-4 w-4" />
      {processing ? '处理中…' : '开始处理'}
    </Button>

    {#if processing && progress}
      <ProgressBar
        value={progress.total ? progress.done / progress.total : 0}
        label={progress.currentName ? `正在处理：${progress.currentName}` : '处理完成'}
      />
    {/if}

    {#if errorMsg}
      <p class="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        {errorMsg}
      </p>
    {/if}

    {#if results}
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold">处理结果</h2>
        {#if results.length > 1}
          <Button size="sm" variant="secondary" onclick={downloadZip}>
            <Package class="h-3.5 w-3.5" />
            打包下载全部（.zip）
          </Button>
        {/if}
      </div>
      <div class="flex flex-col gap-3">
        {#each results as result, i (result.fileName + i)}
          <ResultCard {result} beforeUrl={beforeUrls[i]} afterUrl={afterUrls[i]} showCompare={results.length <= 6} />
        {/each}
      </div>
    {/if}
  {/if}
</div>
