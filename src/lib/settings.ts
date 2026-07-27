/**
 * 用户参数持久化：只存参数，绝不存图片数据——跟"图片不离开浏览器、不留存"
 * 的信任承诺一致，README 里也会说明 localStorage 只装这份 JSON。
 */
import { VISIBLE_WATERMARK_DEFAULTS, type WatermarkPosition } from './pipeline/visibleWatermark';

export interface PersistedSettings {
  visibleText: string;
  visiblePosition: WatermarkPosition;
  visibleOpacity: number;
  visibleFontSizeRatio: number;
  darkText: string;
  darkStrength: number;
  copyrightText: string;
  maxDimension: number;
  quality: number;
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  visibleText: VISIBLE_WATERMARK_DEFAULTS.text,
  visiblePosition: VISIBLE_WATERMARK_DEFAULTS.position,
  visibleOpacity: VISIBLE_WATERMARK_DEFAULTS.opacity,
  visibleFontSizeRatio: VISIBLE_WATERMARK_DEFAULTS.fontSizeRatio,
  darkText: '',
  darkStrength: 1,
  copyrightText: '',
  maxDimension: 1600,
  quality: 0.85,
};

const STORAGE_KEY = 'pic-guard:settings:v1';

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
