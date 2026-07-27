<script lang="ts">
  import Dropzone from '../components/Dropzone.svelte';
  import Card from '../components/ui/Card.svelte';
  import Badge from '../components/ui/Badge.svelte';
  import Button from '../components/ui/Button.svelte';
  import { verifyImage, type VerifyResult } from '../pipeline/verify';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import CheckCircle2 from '@lucide/svelte/icons/circle-check-big';
  import XCircle from '@lucide/svelte/icons/circle-x';
  import Loader2 from '@lucide/svelte/icons/loader-circle';

  let file = $state<File | null>(null);
  let previewUrl = $state('');
  let loading = $state(false);
  let result = $state<VerifyResult | null>(null);
  let errorMsg = $state('');

  async function onFiles(files: File[]) {
    const picked = files[0];
    if (!picked) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    file = picked;
    previewUrl = URL.createObjectURL(picked);
    result = null;
    errorMsg = '';
    loading = true;
    try {
      result = await verifyImage(picked);
    } catch (e) {
      errorMsg = e instanceof Error ? e.message : '读取失败，请确认这是一张图片文件';
    } finally {
      loading = false;
    }
  }

  function reset() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    file = null;
    previewUrl = '';
    result = null;
    errorMsg = '';
  }
</script>

<div class="flex flex-col gap-5">
  {#if !file}
    <Dropzone multiple={false} {onFiles} hint="拖入要核验的图片（单张）" />
    <p class="text-center text-xs text-muted-foreground">
      能读出用「图片守护」暗水印步骤处理过的图片里藏的文字；也会顺带显示图片里的版权署名（如果写过）
    </p>
  {:else}
    <Card>
      <div class="flex items-center justify-between gap-3">
        <p class="truncate text-sm font-medium" title={file.name}>{file.name}</p>
        <Button variant="ghost" size="sm" onclick={reset}>
          <RotateCcw class="h-3.5 w-3.5" />
          重选
        </Button>
      </div>
    </Card>

    <img src={previewUrl} alt="待验证图片预览" class="max-h-[420px] w-full rounded-lg border border-border object-contain" />

    {#if loading}
      <div class="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 class="h-4 w-4 animate-spin" />
        正在提取暗水印（缩放过的图片可能需要多试几种尺寸，稍等几秒）…
      </div>
    {:else if errorMsg}
      <p class="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{errorMsg}</p>
    {:else if result}
      <Card>
        <div class="flex flex-col gap-3">
          <div class="flex items-center gap-2">
            {#if result.watermark.valid}
              <CheckCircle2 class="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p class="text-sm font-medium">检出暗水印内容：</p>
                <p class="break-all rounded-md bg-muted px-2.5 py-1.5 font-mono text-sm">{result.watermark.text}</p>
              </div>
            {:else}
              <XCircle class="h-5 w-5 shrink-0 text-muted-foreground" />
              <p class="text-sm font-medium text-muted-foreground">未检出暗水印</p>
            {/if}
          </div>

          <div class="flex flex-wrap gap-1.5">
            <Badge variant="outline">{result.width}×{result.height}px</Badge>
            {#if result.watermark.resynced}
              <Badge variant="secondary">经缩放重同步搜索命中（尝试 {result.watermark.attempts} 种尺寸）</Badge>
            {/if}
          </div>

          {#if !result.watermark.valid}
            <p class="text-xs leading-relaxed text-muted-foreground">
              未检出不代表图片一定没被处理过——大幅裁剪、截图重拍、多次转发反复压缩都可能破坏水印，这是 DCT
              盲水印的已知局限（详见首页 README／关于）。
            </p>
          {/if}

          {#if result.copyright.artist || result.copyright.copyright}
            <div class="border-t border-border pt-3">
              <p class="mb-1.5 text-sm font-medium">检出的版权署名（EXIF / XMP 元数据）：</p>
              {#if result.copyright.artist}
                <p class="text-sm">Artist / Creator：{result.copyright.artist}</p>
              {/if}
              {#if result.copyright.copyright}
                <p class="text-sm">Copyright / Rights：{result.copyright.copyright}</p>
              {/if}
            </div>
          {/if}
        </div>
      </Card>
    {/if}
  {/if}
</div>
