<script lang="ts">
  /** 原生 input[type=color] + 十六进制文本框 + 可选预设色块。没用自定义拾色器组件——原生控件够用，零额外依赖。 */
  import { cn } from '../../utils';

  interface Props {
    value: string; // hex，如 #ffffff
    id?: string;
    presets?: { label: string; value: string }[];
  }

  let { value = $bindable(), id, presets = [] }: Props = $props();

  function onHexInput(e: Event) {
    const v = (e.target as HTMLInputElement).value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(v)) value = v;
  }
</script>

<div class="flex items-center gap-2">
  <label
    class="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-md border border-input shadow-sm"
    style={`background-color: ${value}`}
  >
    <input
      {id}
      type="color"
      bind:value
      class="absolute -left-2 -top-2 h-12 w-12 cursor-pointer opacity-0"
    />
  </label>
  <input
    type="text"
    value={value}
    oninput={onHexInput}
    maxlength={7}
    class={cn(
      'h-8 w-24 rounded-md border border-input bg-background px-2 text-xs font-mono uppercase shadow-sm',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-1'
    )}
  />
  {#if presets.length}
    <div class="flex items-center gap-1">
      {#each presets as p (p.value)}
        <button
          type="button"
          title={p.label}
          onclick={() => (value = p.value)}
          class={cn(
            'h-6 w-6 shrink-0 rounded-full border shadow-sm transition-transform active:scale-90',
            value.toLowerCase() === p.value.toLowerCase() ? 'ring-2 ring-ring ring-offset-1' : 'border-border'
          )}
          style={`background-color: ${p.value}`}
        ></button>
      {/each}
    </div>
  {/if}
</div>
