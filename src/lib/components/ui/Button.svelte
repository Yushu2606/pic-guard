<script lang="ts" module>
  import { type VariantProps, cva } from 'class-variance-authority';

  export const buttonVariants = cva(
    // Rhea 风格：紧凑高度、ring-based 聚焦态、按压微缩
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium ' +
      'transition-[color,background-color,box-shadow,transform] duration-150 ' +
      'disabled:pointer-events-none disabled:opacity-50 ' +
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background ' +
      'active:scale-[0.97]',
    {
      variants: {
        variant: {
          default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
          secondary: 'bg-secondary text-secondary-foreground border border-border hover:bg-secondary/70',
          outline: 'border border-border bg-transparent hover:bg-accent text-foreground',
          ghost: 'hover:bg-accent text-foreground',
          destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
          link: 'text-primary underline-offset-4 hover:underline',
        },
        size: {
          default: 'h-8 px-3.5 py-1.5',
          sm: 'h-7 px-2.5 text-xs rounded-md',
          lg: 'h-9 px-5',
          icon: 'h-8 w-8 shrink-0',
        },
      },
      defaultVariants: { variant: 'default', size: 'default' },
    }
  );
  export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
  export type ButtonSize = VariantProps<typeof buttonVariants>['size'];
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { cn } from '../../utils';

  interface Props extends HTMLButtonAttributes {
    variant?: ButtonVariant;
    size?: ButtonSize;
    class?: string;
    children?: Snippet;
  }

  let { variant = 'default', size = 'default', class: className, children, ...rest }: Props = $props();
</script>

<button class={cn(buttonVariants({ variant, size }), className)} {...rest}>
  {@render children?.()}
</button>
