import { describe, it, expect } from 'vitest';
import { chooseCornerIndex, CORNER_OPAQUE_ENOUGH } from '../../src/lib/pipeline/visibleWatermark';

// 顺序约定：[右下, 左下, 右上, 左上]
describe('chooseCornerIndex（角标避空的纯决策逻辑）', () => {
  it('右下角够不透明时直接选右下角（v1.0 默认行为零回归）', () => {
    expect(chooseCornerIndex([1, 1, 1, 1])).toBe(0);
    expect(chooseCornerIndex([0.95, 0, 0, 0])).toBe(0);
  });

  it('右下角是透明区，够不透明的左下角被选中', () => {
    expect(chooseCornerIndex([0.1, 0.9, 0.2, 0.3])).toBe(1);
  });

  it('按右下→左下→右上→左上的顺序找第一个够门槛的', () => {
    expect(chooseCornerIndex([0.1, 0.2, 0.85, 0.9])).toBe(2);
    expect(chooseCornerIndex([0.1, 0.2, 0.3, 0.9])).toBe(3);
  });

  it('刚好等于门槛值也算够', () => {
    expect(chooseCornerIndex([CORNER_OPAQUE_ENOUGH, 0, 0, 0])).toBe(0);
  });

  it('四个角都不够门槛：退而求其次选采样均值最高的那个', () => {
    expect(chooseCornerIndex([0.1, 0.5, 0.3, 0.2])).toBe(1);
  });

  it('四个角都完全透明：没有真正安全的位置，仍然返回一个确定的角（第一个），不抛异常', () => {
    expect(chooseCornerIndex([0, 0, 0, 0])).toBe(0);
  });
});
