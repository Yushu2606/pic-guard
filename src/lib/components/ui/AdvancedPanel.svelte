<script lang="ts">
  import { Collapsible } from 'bits-ui';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils';

  interface Props {
    title?: string;
    open?: boolean;
    children?: Snippet;
  }

  let { title = '高级选项', open = $bindable(false), children }: Props = $props();
</script>

<Collapsible.Root bind:open class="rounded-lg border border-border bg-card">
  <Collapsible.Trigger
    class={cn(
      'flex w-full items-center justify-between gap-2 rounded-lg px-4 py-2.5 text-left text-sm font-medium',
      'transition-colors hover:bg-accent',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background'
    )}
  >
    <span>{title}</span>
    <ChevronDown class={cn('h-4 w-4 text-muted-foreground transition-transform duration-200', open && 'rotate-180')} />
  </Collapsible.Trigger>
  <Collapsible.Content class="overflow-hidden data-[state=closed]:animate-none">
    <div class="flex flex-col gap-4 border-t border-border px-4 py-3.5">
      {@render children?.()}
    </div>
  </Collapsible.Content>
</Collapsible.Root>
