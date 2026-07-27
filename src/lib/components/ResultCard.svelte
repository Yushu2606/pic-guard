<script lang="ts">
  import Button from './ui/Button.svelte';
  import Badge from './ui/Badge.svelte';
  import CompareSlider from './CompareSlider.svelte';
  import { formatBytes, formatMs } from '../utils';
  import { suggestOutputName, type PipelineResult } from '../pipeline/process';
  import Download from '@lucide/svelte/icons/download';

  interface Props {
    result: PipelineResult;
    beforeUrl: string;
    afterUrl: string;
    showCompare?: boolean;
  }
  let { result, beforeUrl, afterUrl, showCompare = true }: Props = $props();

  function download() {
    const a = document.createElement('a');
    a.href = afterUrl;
    a.download = suggestOutputName(result.fileName, result.format);
    a.click();
  }

  const ratio = $derived(
    result.originalBytes > 0 ? Math.round((1 - result.outputBytes / result.originalBytes) * 100) : 0
  );
</script>

<div class="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
  <div class="flex items-center justify-between gap-2">
    <p class="truncate text-sm font-medium" title={result.fileName}>{result.fileName}</p>
    <Button size="sm" onclick={download}>
      <Download class="h-3.5 w-3.5" />
      下载
    </Button>
  </div>

  {#if showCompare}
    <CompareSlider beforeSrc={beforeUrl} afterSrc={afterUrl} />
  {/if}

  <div class="flex flex-wrap items-center gap-1.5">
    <Badge variant="outline">{result.format.toUpperCase()}</Badge>
    <Badge variant="outline">{result.width}×{result.height}px</Badge>
    <Badge variant="outline">{formatBytes(result.outputBytes)}（原图 {formatBytes(result.originalBytes)}，{ratio >= 0 ? '省' : '增'} {Math.abs(ratio)}%）</Badge>
    <Badge variant="outline">耗时 {formatMs(result.elapsedMs)}</Badge>
    <Badge variant="secondary">已清除原图元数据</Badge>
    {#if result.darkWatermark.attempted && !result.darkWatermark.skipped}
      <Badge variant="success">
        暗水印已嵌入（{result.darkWatermark.usedBytes}/{result.darkWatermark.capacityBytes} 字节，冗余约 {result.darkWatermark.averageRedundancy.toFixed(0)}x{#if result.darkWatermark.participatingBlocks < result.darkWatermark.totalBlocks}，{Math.round((result.darkWatermark.participatingBlocks / result.darkWatermark.totalBlocks) * 100)}% 不透明区域参与{/if}）
      </Badge>
      {#if result.darkWatermark.truncated}
        <Badge variant="destructive">文本超出容量，已截断</Badge>
      {/if}
    {:else if result.darkWatermark.skipped}
      <Badge variant="destructive">{result.darkWatermark.skipReason}</Badge>
    {/if}
  </div>
</div>
