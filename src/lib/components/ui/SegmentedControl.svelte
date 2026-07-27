<script lang="ts">
  import { cn } from '../../utils';

  interface Option<T extends string> {
    value: T;
    label: string;
  }

  interface Props<T extends string> {
    value: T;
    options: Option<T>[];
    name: string;
    class?: string;
  }

  let { value = $bindable(), options, name, class: className }: Props<any> = $props();
</script>

<div class={cn('inline-flex rounded-md border border-border bg-muted/50 p-0.5 text-sm', className)} role="radiogroup">
  {#each options as opt (opt.value)}
    <label
      class={cn(
        'cursor-pointer select-none rounded-[calc(var(--radius-md)-2px)] px-2.5 py-1 text-xs transition-colors',
        value === opt.value
          ? 'bg-card text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      )}
    >
      <input type="radio" {name} value={opt.value} bind:group={value} class="sr-only" />
      {opt.label}
    </label>
  {/each}
</div>
