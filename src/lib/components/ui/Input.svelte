<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { cn } from '../../utils';

  interface Props extends HTMLInputAttributes {
    class?: string;
    value?: string | number;
  }

  let { class: className, value = $bindable(), ...rest }: Props = $props();
</script>

<input
  class={cn(
    'flex h-8 w-full rounded-md border border-input bg-background px-2.5 py-1 text-sm shadow-sm',
    'placeholder:text-muted-foreground',
    'transition-shadow duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
    'disabled:cursor-not-allowed disabled:opacity-50',
    className
  )}
  bind:value
  {...rest}
/>
