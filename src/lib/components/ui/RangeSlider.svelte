<script lang="ts">
  /**
   * 没用 bits-ui 的 Slider——原生 range input 语义清楚、无障碍支持是浏览器
   * 自带的，配合下面这层样式就能贴近 Rhea 的细轨道+小圆钮观感，没必要为了
   * 一个单值滑块多引入一层组件 API。
   */
  interface Props {
    value: number;
    min: number;
    max: number;
    step?: number;
    label?: string;
    formatValue?: (v: number) => string;
    id?: string;
    disabled?: boolean;
  }

  let { value = $bindable(), min, max, step = 1, label, formatValue, id, disabled = false }: Props = $props();

  const display = $derived(formatValue ? formatValue(value) : String(value));
</script>

<div class="flex flex-col gap-1.5">
  {#if label}
    <div class="flex items-center justify-between text-xs">
      <label for={id} class="text-foreground/80">{label}</label>
      <span class="tabular-nums text-muted-foreground">{display}</span>
    </div>
  {/if}
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    {disabled}
    bind:value
    class="range-slider h-4 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
  />
</div>

<style>
  .range-slider {
    -webkit-appearance: none;
    appearance: none;
    background: transparent;
  }
  .range-slider::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 999px;
    background: hsl(var(--border));
  }
  .range-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    margin-top: -6px;
    width: 16px;
    height: 16px;
    border-radius: 999px;
    background: hsl(var(--primary));
    border: 2px solid hsl(var(--background));
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
    transition: transform 0.15s;
  }
  .range-slider:active::-webkit-slider-thumb {
    transform: scale(0.92);
  }
  .range-slider::-moz-range-track {
    height: 4px;
    border-radius: 999px;
    background: hsl(var(--border));
  }
  .range-slider::-moz-range-thumb {
    width: 16px;
    height: 16px;
    border: 2px solid hsl(var(--background));
    border-radius: 999px;
    background: hsl(var(--primary));
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .range-slider:focus-visible {
    outline: none;
  }
  .range-slider:focus-visible::-webkit-slider-thumb {
    box-shadow:
      0 0 0 2px hsl(var(--background)),
      0 0 0 4px hsl(var(--ring) / 0.5);
  }
</style>
