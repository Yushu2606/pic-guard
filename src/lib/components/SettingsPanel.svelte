<script lang="ts">
  import Field from './ui/Field.svelte';
  import Input from './ui/Input.svelte';
  import RangeSlider from './ui/RangeSlider.svelte';
  import SegmentedControl from './ui/SegmentedControl.svelte';
  import AdvancedPanel from './ui/AdvancedPanel.svelte';
  import ColorPicker from './ui/ColorPicker.svelte';
  import Button from './ui/Button.svelte';
  import VisibleWatermarkAdvanced from './VisibleWatermarkAdvanced.svelte';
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
    {#if s.visiblePosition === 'corner'}
      <p class="mt-1 text-[11px] leading-snug text-muted-foreground">
        角标若刚好落在图片的透明/镂空区域，会自动换到画面里较实的一角
      </p>
    {/if}
  </Field>

  <Field
    label="暗水印内容（隐形，用于溯源）"
    id="dark-text"
    hint={darkOverCapacity
      ? `已超出容量上限，超出部分处理时会被截断（${darkBytesUsed}/${CAPACITY_BYTES} 字节，中文每字约 3 字节）`
      : `容量上限 ${CAPACITY_BYTES} 字节（${darkBytesUsed}/${CAPACITY_BYTES}），中文每字约占 3 字节；留空则不加暗水印。透明图只在不透明区域嵌入，镂空/半透明部分太多会提示容量不足`}
  >
    <Input
      id="dark-text"
      bind:value={s.darkText}
      placeholder="例如 xhs-20260727-兔子"
      class={darkOverCapacity ? 'border-destructive text-destructive' : ''}
    />
  </Field>

  <Field label="输出格式">
    <SegmentedControl
      bind:value={s.outputFormat}
      name="output-format"
      options={[
        { value: 'jpeg', label: 'JPEG（体积小，需铺底）' },
        { value: 'png', label: 'PNG（保留透明，体积大）' },
      ]}
    />
  </Field>

  {#if s.outputFormat === 'jpeg'}
    <Field label="铺底色" hint="JPEG 不支持透明通道，透明区域会合成到这个颜色上；半透明的光效/水感元素铺白底可能被冲淡，可以试试黑底或自定义色">
      <ColorPicker
        bind:value={s.jpegBackgroundColor}
        presets={[
          { label: '白', value: '#ffffff' },
          { label: '黑', value: '#000000' },
        ]}
      />
    </Field>
  {/if}

  <VisibleWatermarkAdvanced />

  <AdvancedPanel title="高级选项">
    <Field label="作者 Artist（可选，写入 EXIF Artist / XMP dc:creator）" id="artist" hint="填画师本人署名；仅 JPEG 输出支持写入元数据，留空则不写入">
      <Input id="artist" bind:value={s.artistText} placeholder="例如 屿" disabled={s.outputFormat === 'png'} />
    </Field>

    <Field
      label="版权 Copyright（可选，写入 EXIF Copyright / XMP dc:rights）"
      id="copyright"
      hint={s.outputFormat === 'png'
        ? 'PNG 输出暂不支持写入元数据（PNG 的元数据机制跟 JPEG 完全不同，这次没做），选 JPEG 才能用'
        : '填权利声明，比如「© 某某，禁止商用」；仅 JPEG 输出支持写入元数据'}
    >
      <Input id="copyright" bind:value={s.copyrightText} placeholder="例如 © 你的工作室" disabled={s.outputFormat === 'png'} />
    </Field>

    <RangeSlider
      bind:value={s.maxDimension}
      min={400}
      max={4000}
      step={100}
      label="最大边长（降采样目标，小图不放大）"
      formatValue={(v) => `${v}px`}
    />

    {#if s.outputFormat === 'jpeg'}
      <RangeSlider
        bind:value={s.quality}
        min={0.5}
        max={1}
        step={0.01}
        label="导出质量（JPEG）"
        formatValue={(v) => v.toFixed(2)}
      />
    {/if}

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
