<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    label?: string;
    hint?: string;
    id?: string;
    children?: Snippet;
  }
  let { label, hint, id, children }: Props = $props();
</script>

<div class="flex flex-col gap-1.5">
  {#if label}
    <label for={id} class="text-xs font-medium text-foreground/80">{label}</label>
  {/if}
  {@render children?.()}
  {#if hint}
    <p class="text-[11px] leading-snug text-muted-foreground">{hint}</p>
  {/if}
</div>
