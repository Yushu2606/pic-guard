/**
 * 暗水印消息帧的编解码：文本 <-> 定长比特帧。
 *
 * 帧结构（固定 272 位，跟图片尺寸无关，见 hash.ts 顶部注释）：
 *   [ 8 位长度 L ][ 32 字节负载（不足补 0）=256 位 ][ 8 位 CRC-8 校验 ]
 *
 * 负载区始终按 MAX_PAYLOAD_BYTES 预留，不管用户实际输入多短——这样
 * "校验位在哪一位"永远是固定偏移，提取时不需要先知道 L 才能定位校验位，
 * 也就不需要 blockWatermark.ts 里做两阶段提取。代价是短文本没有比长文本
 * 更高的冗余投票数（每一位的投票数只取决于图片总块数 / 总槽位数），
 * 但短文本需要"同时正确"的位数更少（只看 L + 校验位 + 前 L 字节），
 * 整体上短文本反而更容易提取成功。
 */

export const MAX_PAYLOAD_BYTES = 32;
export const HEADER_BITS = 8;
export const CHECKSUM_BITS = 16;
export const PAYLOAD_BITS = MAX_PAYLOAD_BYTES * 8;
export const TOTAL_FRAME_BITS = HEADER_BITS + PAYLOAD_BITS + CHECKSUM_BITS; // 280

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

/**
 * CRC-16/CCITT-FALSE（多项式 0x1021，初值 0xFFFF）。
 *
 * 用 16 位而不是 8 位，是因为验印页的提取不再是"只在原生分辨率上试一次"——
 * 遇到缩放攻击时会做多候选重同步搜索（见 blockWatermark.ts 的
 * extractWatermarkWithResync），一次验证里可能尝试几十种候选尺寸。
 * 8 位校验的误接受率约 1/256，几十次尝试累积下来假阳性率会到百分之十几，
 * 对"验印"这种要给结论的场景不够安全；16 位把误接受率压到约 1/65536，
 * 几十次搜索累积下来仍然在千分之一量级。
 */
export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/** 按 UTF-8 字符边界截断，绝不切碎多字节字符（中文一个字 3 字节，会整字保留或整字舍弃）。 */
export function truncateUtf8(
  text: string,
  maxBytes: number,
): { text: string; bytes: Uint8Array; truncated: boolean } {
  const full = encoder.encode(text);
  if (full.length <= maxBytes) {
    return { text, bytes: full, truncated: false };
  }
  let used = 0;
  let result = "";
  for (const ch of text) {
    const chLen = encoder.encode(ch).length;
    if (used + chLen > maxBytes) break;
    used += chLen;
    result += ch;
  }
  return { text: result, bytes: encoder.encode(result), truncated: true };
}

function byteToBits(byte: number, out: Uint8Array, offset: number): void {
  for (let i = 0; i < 8; i++) {
    out[offset + i] = (byte >> (7 - i)) & 1;
  }
}

function bitsToByte(bits: Uint8Array, offset: number): number {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    v = (v << 1) | (bits[offset + i] & 1);
  }
  return v;
}

function uint16ToBits(value: number, out: Uint8Array, offset: number): void {
  byteToBits((value >> 8) & 0xff, out, offset);
  byteToBits(value & 0xff, out, offset + 8);
}

function bitsToUint16(bits: Uint8Array, offset: number): number {
  return (bitsToByte(bits, offset) << 8) | bitsToByte(bits, offset + 8);
}

export interface BuiltFrame {
  bits: Uint8Array; // 长度 TOTAL_FRAME_BITS，每个元素是 0 或 1
  truncated: boolean;
  usedBytes: number;
  usedText: string;
}

/** 把用户文本打包成定长比特帧，供嵌入使用。 */
export function buildFrameBits(text: string): BuiltFrame {
  const { text: usedText, bytes, truncated } = truncateUtf8(text, MAX_PAYLOAD_BYTES);
  const bits = new Uint8Array(TOTAL_FRAME_BITS);

  byteToBits(bytes.length, bits, 0);

  const payload = new Uint8Array(MAX_PAYLOAD_BYTES);
  payload.set(bytes, 0);
  for (let i = 0; i < MAX_PAYLOAD_BYTES; i++) {
    byteToBits(payload[i], bits, HEADER_BITS + i * 8);
  }

  const checksum = crc16(bytes);
  uint16ToBits(checksum, bits, HEADER_BITS + PAYLOAD_BITS);

  return { bits, truncated, usedBytes: bytes.length, usedText };
}

export interface ParsedFrame {
  valid: boolean;
  text: string;
  byteLength: number;
}

/** 从提取出的（多数投票后的）比特帧还原文本；CRC 不匹配就判定为"未检出"。 */
export function parseFrameBits(bits: Uint8Array): ParsedFrame {
  if (bits.length !== TOTAL_FRAME_BITS) {
    return { valid: false, text: "", byteLength: 0 };
  }
  const length = bitsToByte(bits, 0);
  if (length < 0 || length > MAX_PAYLOAD_BYTES) {
    return { valid: false, text: "", byteLength: 0 };
  }
  const payload = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    payload[i] = bitsToByte(bits, HEADER_BITS + i * 8);
  }
  const checksum = bitsToUint16(bits, HEADER_BITS + PAYLOAD_BITS);
  const expected = crc16(payload);
  if (checksum !== expected) {
    return { valid: false, text: "", byteLength: length };
  }
  const text = decoder.decode(payload);
  return { valid: true, text, byteLength: length };
}
