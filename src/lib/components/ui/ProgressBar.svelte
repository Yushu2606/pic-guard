<script lang="ts">
  interface Props {
    value: number; // 0..1
    label?: string;
  }
  let { value, label }: Props = $props();
  const pct = $derived(Math.round(Math.max(0, Math.min(1, value)) * 100));
</script>

<div class="flex flex-col gap-1.5">
  {#if label}
    <div class="flex items-center justify-between text-xs text-muted-foreground">
      <span>{label}</span>
      <span class="tabular-nums">{pct}%</span>
    </div>
  {/if}
  <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
    <div
      class="h-full rounded-full bg-primary transition-[width] duration-200 ease-out"
      style={`width: ${pct}%`}
    ></div>
  </div>
</div>
