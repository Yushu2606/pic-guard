<script lang="ts">
  import Field from './ui/Field.svelte';
  import Input from './ui/Input.svelte';
  import RangeSlider from './ui/RangeSlider.svelte';
  import SegmentedControl from './ui/SegmentedControl.svelte';
  import AdvancedPanel from './ui/AdvancedPanel.svelte';
  import Button from './ui/Button.svelte';
  import { CAPACITY_BYTES } from '../core/blockWatermark';
  import { settingsStore } from '../stores/settingsStore.svelte';

  const s = settingsStore.value;

  const darkBytesUsed = $derived(new TextEncoder().encode(s.darkText).length);
  const darkOverCapacity = $derived(darkBytesUsed > CAPACITY_BYTES);
</script>

<div class="flex flex-col gap-4">
  <Field label="明水印文字" id="visible-text" hint="半透明叠加在图上的文字，留空则不加明水印">
    <Input id="visible-text" bind:value={s.visibleText} placeholder="@你的ID" maxlength={40} />
  </Field>

  <Field label="明水印位置">
    <SegmentedControl
      bind:value={s.visiblePosition}
      name="visible-position"
      options={[
        { value: 'corner', label: '角标' },
        { value: 'center', label: '中部大字' },
        { value: 'tile', label: '全图平铺' },
      ]}
    />
  </Field>

  <Field
    label="暗水印内容（隐形，用于溯源）"
    id="dark-text"
    hint={darkOverCapacity
      ? `已超出容量上限，超出部分处理时会被截断（${darkBytesUsed}/${CAPACITY_BYTES} 字节，中文每字约 3 字节）`
      : `容量上限 ${CAPACITY_BYTES} 字节（${darkBytesUsed}/${CAPACITY_BYTES}），中文每字约占 3 字节；留空则不加暗水印`}
  >
    <Input
      id="dark-text"
      bind:value={s.darkText}
      placeholder="例如 xhs-20260727-兔子"
      class={darkOverCapacity ? 'border-destructive text-destructive' : ''}
    />
  </Field>

  <AdvancedPanel title="高级选项">
    <Field label="版权署名（可选，写入 EXIF / XMP）" id="copyright" hint="写入图片元数据的 Artist / Copyright 字段；留空则不写入，输出仍是干净的（自动清除原图所有元数据）">
      <Input id="copyright" bind:value={s.copyrightText} placeholder="例如 © 你的工作室" />
    </Field>

    <RangeSlider
      bind:value={s.maxDimension}
      min={400}
      max={4000}
      step={100}
      label="最大边长（降采样目标，小图不放大）"
      formatValue={(v) => `${v}px`}
    />

    <RangeSlider
      bind:value={s.quality}
      min={0.5}
      max={1}
      step={0.01}
      label="导出质量（JPEG）"
      formatValue={(v) => v.toFixed(2)}
    />

    <RangeSlider
      bind:value={s.visibleOpacity}
      min={0.1}
      max={1}
      step={0.05}
      label="明水印透明度"
      formatValue={(v) => `${Math.round(v * 100)}%`}
    />

    <RangeSlider
      bind:value={s.visibleFontSizeRatio}
      min={0.02}
      max={0.12}
      step={0.005}
      label="明水印字号"
      formatValue={(v) => `${Math.round(v * 100)}%`}
    />

    <RangeSlider
      bind:value={s.darkStrength}
      min={0.5}
      max={2}
      step={0.1}
      label="暗水印强度（越大越抗压缩，肉眼可见的画质影响也越大）"
      formatValue={(v) => `${v.toFixed(1)}x`}
    />

    <div>
      <Button variant="outline" size="sm" onclick={() => settingsStore.reset()}>恢复默认设置</Button>
    </div>
  </AdvancedPanel>
</div>
