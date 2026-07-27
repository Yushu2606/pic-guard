/**
 * 明水印字体预设：给用户挑的是"字体家族印象"，实际落地是一串按操作系统
 * 排优先级的 CSS font-family 栈（本机装了哪个用哪个，Canvas 找不到会自动
 * 退到栈里下一个，不会报错）。CSP 不允许外链字体，这里全是系统字体名，
 * 没有一个字体文件参与打包或联网加载。
 */
export type VisibleFontPreset = 'sans' | 'serif' | 'kai' | 'yuan' | 'heiti' | 'custom';

export interface FontPresetInfo {
  id: VisibleFontPreset;
  label: string;
  stack: string;
}

export const FONT_PRESETS: FontPresetInfo[] = [
  {
    id: 'sans',
    label: '苹方 / 黑体（无衬线，默认）',
    stack:
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  },
  {
    id: 'serif',
    label: '宋体（衬线）',
    stack: '"Songti SC", "STSong", "SimSun", serif',
  },
  {
    id: 'kai',
    label: '楷体',
    stack: '"Kaiti SC", "STKaiti", "KaiTi", cursive',
  },
  {
    id: 'yuan',
    label: '圆体',
    stack: '"Yuanti SC", "STYuanti", "YouYuan", "Microsoft YaHei", sans-serif',
  },
  {
    id: 'heiti',
    label: '黑体（加粗观感）',
    stack: '"Heiti SC", "SimHei", "Microsoft YaHei", sans-serif',
  },
  {
    id: 'custom',
    label: '自定义…',
    stack: '',
  },
];

/** 按预设 id + 自定义输入，算出最终喂给 canvas ctx.font 的 font-family 字符串。 */
export function resolveFontFamily(preset: VisibleFontPreset, custom: string): string {
  if (preset === 'custom') {
    const trimmed = custom.trim();
    return trimmed ? `${trimmed}, sans-serif` : FONT_PRESETS[0].stack;
  }
  return FONT_PRESETS.find((f) => f.id === preset)?.stack ?? FONT_PRESETS[0].stack;
}
