import { describe, it, expect } from 'vitest';
import { buildXmpApp1, readXmpCopyright } from '../../src/lib/core/xmp';
import { injectApp1 } from '../../src/lib/core/exif';

function makeFakeJpeg(): Uint8Array {
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
}

describe('XMP APP1 写入/读取', () => {
  it('往返：dc:creator / dc:rights 能读回原值（含中文）', () => {
    const jpeg = makeFakeJpeg();
    const seg = buildXmpApp1({ artist: '测试工作室', copyright: '© 2026 测试作者，禁止商用' })!;
    const withXmp = injectApp1(jpeg, seg);
    const read = readXmpCopyright(withXmp);
    expect(read.artist).toBe('测试工作室');
    expect(read.copyright).toBe('© 2026 测试作者，禁止商用');
  });

  it('两个字段都空时不生成段', () => {
    expect(buildXmpApp1({})).toBeNull();
  });

  it('文本里的 XML 特殊字符会被转义，读回时正确还原', () => {
    const jpeg = makeFakeJpeg();
    const tricky = 'A & B <标签> "引号"';
    const seg = buildXmpApp1({ artist: tricky })!;
    const withXmp = injectApp1(jpeg, seg);
    const read = readXmpCopyright(withXmp);
    expect(read.artist).toBe(tricky);
  });

  it('没有 XMP 段时读取结果为空', () => {
    const read = readXmpCopyright(makeFakeJpeg());
    expect(read.artist).toBeUndefined();
    expect(read.copyright).toBeUndefined();
  });
});
