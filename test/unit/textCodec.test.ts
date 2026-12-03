import { describe, it, expect } from "vitest";
import {
  buildFrameBits,
  parseFrameBits,
  truncateUtf8,
  crc16,
  MAX_PAYLOAD_BYTES,
  TOTAL_FRAME_BITS,
} from "../../src/lib/core/textCodec";

describe("truncateUtf8", () => {
  it("短文本不截断", () => {
    const r = truncateUtf8("hello", 32);
    expect(r.truncated).toBe(false);
    expect(r.text).toBe("hello");
  });

  it("按 UTF-8 字符边界截断，不切碎中文字符", () => {
    // "兔" 是 3 字节，maxBytes=4 应该只保留 1 个 ASCII + 不完整的中文就整字舍弃
    const r = truncateUtf8("a兔兔兔", 4);
    expect(r.truncated).toBe(true);
    // 结果必须是合法 UTF-8（能被正常解码，不含替换字符）
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(r.bytes);
    expect(decoded).toBe(r.text);
    expect(r.bytes.length).toBeLessThanOrEqual(4);
  });

  it("全中文文本截断在容量上限附近", () => {
    const longText = "兔".repeat(20); // 60 字节
    const r = truncateUtf8(longText, MAX_PAYLOAD_BYTES);
    expect(r.truncated).toBe(true);
    expect(r.bytes.length).toBeLessThanOrEqual(MAX_PAYLOAD_BYTES);
    expect(r.bytes.length).toBeGreaterThan(MAX_PAYLOAD_BYTES - 3); // 不应浪费太多容量
  });
});

describe("crc16", () => {
  it("相同输入产生相同校验值", () => {
    const bytes = new TextEncoder().encode("xhs-20260727-兔子");
    expect(crc16(bytes)).toBe(crc16(bytes));
  });

  it("不同输入大概率产生不同校验值", () => {
    const a = crc16(new TextEncoder().encode("hello"));
    const b = crc16(new TextEncoder().encode("hellp"));
    expect(a).not.toBe(b);
  });
});

describe("buildFrameBits / parseFrameBits", () => {
  it("往返：正常文本应该原样还原", () => {
    const msg = "xhs-20260727-兔子";
    const frame = buildFrameBits(msg);
    expect(frame.bits.length).toBe(TOTAL_FRAME_BITS);
    expect(frame.truncated).toBe(false);

    const parsed = parseFrameBits(frame.bits);
    expect(parsed.valid).toBe(true);
    expect(parsed.text).toBe(msg);
  });

  it("空字符串也能正常往返（长度为 0）", () => {
    const frame = buildFrameBits("");
    const parsed = parseFrameBits(frame.bits);
    expect(parsed.valid).toBe(true);
    expect(parsed.text).toBe("");
    expect(parsed.byteLength).toBe(0);
  });

  it("刚好等于容量上限的文本不截断", () => {
    const msg = "a".repeat(MAX_PAYLOAD_BYTES);
    const frame = buildFrameBits(msg);
    expect(frame.truncated).toBe(false);
    expect(frame.usedBytes).toBe(MAX_PAYLOAD_BYTES);
    const parsed = parseFrameBits(frame.bits);
    expect(parsed.valid).toBe(true);
    expect(parsed.text).toBe(msg);
  });

  it("超出容量的文本会被截断，且截断后依然能正确往返", () => {
    const msg = "b".repeat(MAX_PAYLOAD_BYTES + 20);
    const frame = buildFrameBits(msg);
    expect(frame.truncated).toBe(true);
    expect(frame.usedBytes).toBe(MAX_PAYLOAD_BYTES);
    const parsed = parseFrameBits(frame.bits);
    expect(parsed.valid).toBe(true);
    expect(parsed.text).toBe("b".repeat(MAX_PAYLOAD_BYTES));
  });

  it("比特被随机翻转到面目全非时，校验应判定为无效（未检出），而不是抛错或输出乱码当真", () => {
    const frame = buildFrameBits("hello world");
    const corrupted = frame.bits.slice();
    // 翻转一半的比特，模拟"这根本不是我们的水印"的图片
    for (let i = 0; i < corrupted.length; i += 2) corrupted[i] = corrupted[i] ? 0 : 1;
    const parsed = parseFrameBits(corrupted);
    expect(parsed.valid).toBe(false);
  });

  it("长度不对的比特数组直接判定无效", () => {
    const parsed = parseFrameBits(new Uint8Array(10));
    expect(parsed.valid).toBe(false);
  });
});
