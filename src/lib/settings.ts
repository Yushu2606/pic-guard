/**
 * 用户参数持久化：只存参数，绝不存图片数据——跟"图片不离开浏览器、不留存"
 * 的信任承诺一致，README 里也会说明 localStorage 只装这份 JSON。
 *
 * v1.1：新增输出格式/铺底色、明水印完整排版配置、Artist/Copyright 拆分
 * 两个独立字段——存储 key 从 v1 升到 v2（字段形状变了不少，反正还没有
 * 真实用户存量数据要迁移，直接起新 key 更干净，旧 key 下的数据自然失效，
 * 不会报错，只是读不到，回退到默认值）。
 */
import { VISIBLE_WATERMARK_DEFAULTS, type WatermarkPosition } from './pipeline/visibleWatermark';
import type { VisibleFontPreset } from './fonts';
import type { OutputFormat } from './pipeline/compress';

export interface PersistedSettings {
  // 明水印内容与基础参数
  visibleText: string;
  visiblePosition: WatermarkPosition;
  visibleOpacity: number;
  visibleFontSizeRatio: number;

  // 明水印排版（v1.1，全部收在「明水印高级设置」折叠面板）
  visibleFontPreset: VisibleFontPreset;
  visibleFontCustom: string;
  visibleFontWeight: number;
  visibleTileDensity: number;
  visibleRotationDeg: number;
  visibleTextColor: string;
  visibleStrokeWidthRatio: number;
  visibleStrokeColor: string;

  // 暗水印
  darkText: string;
  darkStrength: number;

  // 版权元数据（v1.1 拆分：作者/版权分开填、分开写、分开显示）
  artistText: string;
  copyrightText: string;

  // 输出格式（v1.1）
  outputFormat: OutputFormat;
  /** 仅 JPEG 输出用；PNG 保留透明通道，没有"铺底"这回事。 */
  jpegBackgroundColor: string;

  // 基础
  maxDimension: number;
  /** 仅 JPEG 用。 */
  quality: number;
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  visibleText: VISIBLE_WATERMARK_DEFAULTS.text,
  visiblePosition: VISIBLE_WATERMARK_DEFAULTS.position,
  visibleOpacity: VISIBLE_WATERMARK_DEFAULTS.opacity,
  visibleFontSizeRatio: VISIBLE_WATERMARK_DEFAULTS.fontSizeRatio,

  visibleFontPreset: 'sans',
  visibleFontCustom: '',
  visibleFontWeight: VISIBLE_WATERMARK_DEFAULTS.fontWeight,
  visibleTileDensity: VISIBLE_WATERMARK_DEFAULTS.tileDensity,
  visibleRotationDeg: VISIBLE_WATERMARK_DEFAULTS.rotationDeg,
  visibleTextColor: VISIBLE_WATERMARK_DEFAULTS.textColor,
  visibleStrokeWidthRatio: VISIBLE_WATERMARK_DEFAULTS.strokeWidthRatio,
  visibleStrokeColor: VISIBLE_WATERMARK_DEFAULTS.strokeColor,

  darkText: '',
  darkStrength: 1,

  artistText: '',
  copyrightText: '',

  outputFormat: 'jpeg',
  jpegBackgroundColor: '#ffffff',

  maxDimension: 1600,
  quality: 0.85,
};

const STORAGE_KEY = 'pic-guard:settings:v2';

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function loadSettings(): PersistedSettings {
  if (!hasLocalStorage()) return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: PersistedSettings): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 存储配额满了或隐私模式下 localStorage 被禁用：静默失败，不影响主流程
  }
}
