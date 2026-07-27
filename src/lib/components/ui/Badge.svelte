<script lang="ts" module>
  import { cva, type VariantProps } from 'class-variance-authority';

  export const badgeVariants = cva(
    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4',
    {
      variants: {
        variant: {
          default: 'border-transparent bg-primary/15 text-primary',
          secondary: 'border-transparent bg-secondary text-secondary-foreground',
          outline: 'border-border text-foreground/80',
          success: 'border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
          destructive: 'border-transparent bg-destructive/15 text-destructive',
        },
      },
      defaultVariants: { variant: 'default' },
    }
  );
  export type BadgeVariant = VariantProps<typeof badgeVariants>['variant'];
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../utils';

  interface Props {
    variant?: BadgeVariant;
    class?: string;
    children?: Snippet;
  }
  let { variant = 'default', class: className, children }: Props = $props();
</script>

<span class={cn(badgeVariants({ variant }), className)}>
  {@render children?.()}
</span>
