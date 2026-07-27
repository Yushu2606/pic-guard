<script lang="ts">
  import { cn } from '../utils';
  import UploadCloud from '@lucide/svelte/icons/cloud-upload';

  interface Props {
    multiple?: boolean;
    onFiles: (files: File[]) => void;
    hint?: string;
  }
  let { multiple = true, onFiles, hint }: Props = $props();

  let isDragOver = $state(false);
  let inputEl: HTMLInputElement | undefined = $state();

  function filterImages(files: FileList | File[]): File[] {
    return Array.from(files).filter((f) => f.type.startsWith('image/'));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    isDragOver = false;
    if (e.dataTransfer?.files?.length) onFiles(filterImages(e.dataTransfer.files));
  }
  function onDragOver(e: DragEvent) {
    e.preventDefault();
    isDragOver = true;
  }
  function onDragLeave() {
    isDragOver = false;
  }
  function onChange() {
    if (inputEl?.files?.length) onFiles(filterImages(inputEl.files));
    if (inputEl) inputEl.value = '';
  }
  function openPicker() {
    inputEl?.click();
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  }
</script>

<div
  role="button"
  tabindex="0"
  ondrop={onDrop}
  ondragover={onDragOver}
  ondragleave={onDragLeave}
  onclick={openPicker}
  onkeydown={onKeydown}
  class={cn(
    'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    isDragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-accent/50'
  )}
>
  <UploadCloud class="h-8 w-8 text-muted-foreground" />
  <p class="text-sm font-medium">拖拽图片到这里，或点击选择</p>
  <p class="text-xs text-muted-foreground">{hint ?? (multiple ? '支持多选，JPEG / PNG / WebP 等常见格式' : '支持 JPEG / PNG / WebP 等常见格式')}</p>
  <input
    bind:this={inputEl}
    type="file"
    accept="image/*"
    {multiple}
    class="hidden"
    onchange={onChange}
  />
</div>
