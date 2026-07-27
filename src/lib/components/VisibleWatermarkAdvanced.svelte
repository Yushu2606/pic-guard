<script lang="ts">
  /**
   * 明水印的全部配置项——位置/字号/透明度/字体/字重/密度/倾斜角度/文字色/描边，
   * 一处管理：位置、透明度、字号原先散在通用「高级选项」面板里，已并入这里，
   * 别再往那边加明水印的项。全部有默认值，不改就是 v1.0 的观感。
   */
  import Field from './ui/Field.svelte';
  import Input from './ui/Input.svelte';
  import RangeSlider from './ui/RangeSlider.svelte';
  import SegmentedControl from './ui/SegmentedControl.svelte';
  import Select from './ui/Select.svelte';
  import ColorPicker from './ui/ColorPicker.svelte';
  import AdvancedPanel from './ui/AdvancedPanel.svelte';
  import { FONT_PRESETS } from '../fonts';
  import { settingsStore } from '../stores/settingsStore.svelte';

  const s = settingsStore.value;
</script>

<AdvancedPanel title="明水印高级设置（位置/字号/字体/颜色/描边）">
  <Field label="位置">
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

  <RangeSlider
    bind:value={s.visibleFontSizeRatio}
    min={0.02}
    max={0.12}
    step={0.005}
    label="字号"
    formatValue={(v) => `${Math.round(v * 100)}%`}
  />

  <RangeSlider
    bind:value={s.visibleOpacity}
    min={0.1}
    max={1}
    step={0.05}
    label="透明度"
    formatValue={(v) => `${Math.round(v * 100)}%`}
  />

  <Field label="字体">
    <Select
      bind:value={s.visibleFontPreset}
      options={FONT_PRESETS.map((f) => ({ value: f.id, label: f.label }))}
    />
  </Field>

  {#if s.visibleFontPreset === 'custom'}
    <Field label="自定义字体名" hint="填本机确实装了的字体名，Canvas 找不到会自动退回默认字体，不会报错">
      <Input bind:value={s.visibleFontCustom} placeholder="例如 Source Han Sans" />
    </Field>
  {/if}

  <RangeSlider
    bind:value={s.visibleFontWeight}
    min={300}
    max={800}
    step={100}
    label="字重"
    formatValue={(v) => (v <= 400 ? `${v}（常规）` : v >= 700 ? `${v}（粗体）` : `${v}`)}
  />

  <RangeSlider
    bind:value={s.visibleTileDensity}
    min={0.5}
    max={2.5}
    step={0.1}
    label="平铺密度（仅「全图平铺」位置生效）"
    formatValue={(v) => `${v.toFixed(1)}x`}
  />

  <RangeSlider
    bind:value={s.visibleRotationDeg}
    min={-90}
    max={90}
    step={5}
    label="倾斜角度（角标/平铺叠加使用，中部大字固定倾角不受影响）"
    formatValue={(v) => `${v}°`}
  />

  <Field label="文字颜色">
    <ColorPicker
      bind:value={s.visibleTextColor}
      presets={[
        { label: '白', value: '#ffffff' },
        { label: '黑', value: '#000000' },
        { label: '赤陶', value: '#d97757' },
      ]}
    />
  </Field>

  <RangeSlider
    bind:value={s.visibleStrokeWidthRatio}
    min={0}
    max={0.2}
    step={0.01}
    label="描边宽度（0 = 不描边）"
    formatValue={(v) => (v === 0 ? '无' : v.toFixed(2))}
  />

  {#if s.visibleStrokeWidthRatio > 0}
    <Field label="描边颜色">
      <ColorPicker
        bind:value={s.visibleStrokeColor}
        presets={[
          { label: '黑', value: '#000000' },
          { label: '白', value: '#ffffff' },
        ]}
      />
    </Field>
  {/if}
</AdvancedPanel>
