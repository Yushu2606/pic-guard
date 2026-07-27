import { describe, it, expect } from 'vitest';
import { buildExifApp1, injectApp1, readExifCopyright } from '../../src/lib/core/exif';

/** 构造一个最小的、结构合法的假 JPEG 字节流（SOI + APP0(JFIF) + EOI），够测试段落扫描/插入逻辑。 */
function makeFakeJpegWithApp0(): Uint8Array {
  const app0Payload = new Uint8Array(14);
  const len = 2 + app0Payload.length;
  const app0 = new Uint8Array(4 + app0Payload.length);
  app0[0] = 0xff;
  app0[1] = 0xe0;
  app0[2] = (len >> 8) & 0xff;
  app0[3] = len & 0xff;
  app0.set(app0Payload, 4);
  return Uint8Array.from([0xff, 0xd8, ...app0, 0xff, 0xd9]);
}

describe('EXIF APP1 写入/读取', () => {
  it('往返：写入 Artist/Copyright 后能读回原值（含中文）', () => {
    const jpeg = makeFakeJpegWithApp0();
    const seg = buildExifApp1({ artist: '测试工作室', copyright: '© 2026 测试作者' })!;
    const withExif = injectApp1(jpeg, seg);
    const read = readExifCopyright(withExif);
    expect(read.artist).toBe('测试工作室');
    expect(read.copyright).toBe('© 2026 测试作者');
  });

  it('只写一个字段时另一个字段应为 undefined', () => {
    const jpeg = makeFakeJpegWithApp0();
    const seg = buildExifApp1({ artist: '只有作者' })!;
    const withExif = injectApp1(jpeg, seg);
    const read = readExifCopyright(withExif);
    expect(read.artist).toBe('只有作者');
    expect(read.copyright).toBeUndefined();
  });

  it('两个字段都空时不生成段（返回 null）', () => {
    expect(buildExifApp1({})).toBeNull();
  });

  it('没有 EXIF 段的图片读取结果两个字段都是 undefined', () => {
    const jpeg = makeFakeJpegWithApp0();
    const read = readExifCopyright(jpeg);
    expect(read.artist).toBeUndefined();
    expect(read.copyright).toBeUndefined();
  });

  it('注入后字节流仍以 SOI 开头、EOI 结尾，长度按预期增加', () => {
    const jpeg = makeFakeJpegWithApp0();
    const seg = buildExifApp1({ copyright: 'test' })!;
    const withExif = injectApp1(jpeg, seg);
    expect(withExif[0]).toBe(0xff);
    expect(withExif[1]).toBe(0xd8);
    expect(withExif[withExif.length - 2]).toBe(0xff);
    expect(withExif[withExif.length - 1]).toBe(0xd9);
    expect(withExif.length).toBe(jpeg.length + seg.length);
  });

  it('长字符串（超过 4 字节，走 offset 存储路径）也能正确往返', () => {
    const jpeg = makeFakeJpegWithApp0();
    const longArtist = 'a-very-long-artist-name-that-exceeds-four-bytes';
    const seg = buildExifApp1({ artist: longArtist })!;
    const withExif = injectApp1(jpeg, seg);
    expect(readExifCopyright(withExif).artist).toBe(longArtist);
  });
});
