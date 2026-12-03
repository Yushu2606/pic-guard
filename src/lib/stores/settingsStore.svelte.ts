/** Svelte 5 rune 包装：设置对象改了就自动存 localStorage，页面打开时自动读回来。 */
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type PersistedSettings } from "../settings";

function createSettingsStore() {
  const state = $state<PersistedSettings>(loadSettings());

  // 深度监听：任何字段变化都触发保存。用 $effect.root 让这个 store 能在
  // 组件树之外（模块顶层）存在，不依赖某个组件还活着。
  $effect.root(() => {
    $effect(() => {
      // 读一遍所有字段建立依赖
      const snapshot = { ...state };
      saveSettings(snapshot);
    });
  });

  return {
    get value() {
      return state;
    },
    reset() {
      Object.assign(state, DEFAULT_SETTINGS);
    },
  };
}

export const settingsStore = createSettingsStore();
