<script lang="ts">
  import { Switch } from 'bits-ui';
  import { cn } from '../../utils';

  interface Props {
    checked: boolean;
    id?: string;
    disabled?: boolean;
    class?: string;
  }

  let { checked = $bindable(), id, disabled = false, class: className }: Props = $props();
</script>

<Switch.Root
  {id}
  bind:checked
  {disabled}
  class={cn(
    'peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent',
    'transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
    'disabled:cursor-not-allowed disabled:opacity-50',
    'data-[state=checked]:bg-primary data-[state=unchecked]:bg-muted',
    className
  )}
>
  <Switch.Thumb
    class={cn(
      'pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm ring-0',
      'transition-transform duration-150',
      'data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0.5'
    )}
  />
</Switch.Root>
