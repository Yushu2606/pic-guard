<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils';

  interface Props {
    title?: string;
    description?: string;
    class?: string;
    bodyClass?: string;
    children?: Snippet;
    header?: Snippet;
  }

  let { title, description, class: className, bodyClass, children, header }: Props = $props();
</script>

<section class={cn('rounded-lg border border-border bg-card text-card-foreground shadow-sm', className)}>
  {#if title || description || header}
    <div class="flex flex-col gap-0.5 px-4 pt-3.5 pb-2.5">
      {#if header}
        {@render header()}
      {:else}
        {#if title}
          <h3 class="text-sm font-semibold leading-none">{title}</h3>
        {/if}
        {#if description}
          <p class="text-xs text-muted-foreground">{description}</p>
        {/if}
      {/if}
    </div>
  {/if}
  <div class={cn('px-4 pb-4', title || description || header ? 'pt-0' : 'pt-4', bodyClass)}>
    {@render children?.()}
  </div>
</section>
