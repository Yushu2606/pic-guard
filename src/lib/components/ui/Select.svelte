<script lang="ts">
  /** 原生 select，够用且零风险——没有引入 bits-ui 的 Select（那个 API 面更大，这里用不上那么多能力）。 */
  import { cn } from '../../utils';

  interface Option {
    value: string;
    label: string;
  }

  interface Props {
    value: string;
    options: Option[];
    id?: string;
    class?: string;
  }

  let { value = $bindable(), options, id, class: className }: Props = $props();
</script>

<select
  {id}
  bind:value
  class={cn(
    'h-8 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-1',
    className
  )}
>
  {#each options as opt (opt.value)}
    <option value={opt.value}>{opt.label}</option>
  {/each}
</select>
