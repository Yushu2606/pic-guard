/**
 * 手写最小 EXIF APP1 段读写：只认 Artist(0x013B) / Copyright(0x8298) 两个 ASCII 字段。
 *
 * 没用 piexifjs 这类第三方库——这两个字段涉及的 TIFF IFD 结构不复杂，自己写
 * 代码量不大，还少一个"没细读过的依赖"，对"清私写公"这种直接关系到信任
 * 承诺的功能，代码越少越容易审计。Canvas 导出的 JPEG 本来就不含任何 EXIF，
 * 所以"清"不需要额外动作；这个模块只管"写"，而且只写这两个字段，别的
 * （GPS、设备型号、拍摄时间……）永远不会出现，因为代码里根本没有写它们的路径。
 *
 * 已知限制：EXIF ASCII 类型字段严格来说只支持 ASCII。这里按 UTF-8 字节直接
 * 写入中文——很多真实软件（相机厂商固件、部分老工具）也这么干，多数现代
 * 读取端（exiftool、Adobe 系列、大多数看图/看图软件）能按 UTF-8 正常显示，
 * 但不保证所有工具都行（比如 Windows 属性面板这类老实现可能显示乱码）。
 * 所以中文场景下同时写 XMP（见 xmp.ts）的 dc:creator / dc:rights，那是原生
 * UTF-8 文本、没有这个问题，建议以 XMP 读取结果为准，EXIF 当兼容性兜底。
 */

export interface CopyrightFields {
  artist?: string;
  copyright?: string;
}

const EXIF_ARTIST_TAG = 0x013b;
const EXIF_COPYRIGHT_TAG = 0x8298;

function asciiBytesZ(s: string): Uint8Array {
  const enc = new TextEncoder().encode(s);
  const out = new Uint8Array(enc.length + 1);
  out.set(enc, 0);
  out[enc.length] = 0;
  return out;
}

interface IfdEntryPlan {
  tag: number;
  type: number;
  count: number;
  valueBytes: Uint8Array;
  inline: boolean;
  offset: number;
}

/** 构建 EXIF APP1 段的完整字节（marker + length + "Exif\0\0" + TIFF）。两个字段都空则返回 null。 */
export function buildExifApp1(fields: CopyrightFields): Uint8Array | null {
  const entries: { tag: number; valueBytes: Uint8Array }[] = [];
  if (fields.artist) entries.push({ tag: EXIF_ARTIST_TAG, valueBytes: asciiBytesZ(fields.artist) });
  if (fields.copyright)
    entries.push({ tag: EXIF_COPYRIGHT_TAG, valueBytes: asciiBytesZ(fields.copyright) });
  if (entries.length === 0) return null;
  entries.sort((a, b) => a.tag - b.tag); // EXIF 规范要求 IFD 条目按 tag 升序排列

  const numEntries = entries.length;
  const ifdStart = 8; // TIFF 头占 8 字节
  const ifdSize = 2 + numEntries * 12 + 4;
  let cursor = ifdStart + ifdSize;

  const plan: IfdEntryPlan[] = entries.map((e) => {
    const inline = e.valueBytes.length <= 4;
    const offset = inline ? 0 : cursor;
    if (!inline) cursor += e.valueBytes.length + (e.valueBytes.length % 2);
    return {
      tag: e.tag,
      type: 2,
      count: e.valueBytes.length,
      valueBytes: e.valueBytes,
      inline,
      offset,
    };
  });

  const tiff = new Uint8Array(cursor);
  const view = new DataView(tiff.buffer);

  tiff[0] = 0x49;
  tiff[1] = 0x49; // "II"：小端序
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdStart, true);

  let p = ifdStart;
  view.setUint16(p, numEntries, true);
  p += 2;
  for (const e of plan) {
    view.setUint16(p, e.tag, true);
    p += 2;
    view.setUint16(p, e.type, true);
    p += 2;
    view.setUint32(p, e.count, true);
    p += 4;
    if (e.inline) {
      tiff.set(e.valueBytes, p);
    } else {
      view.setUint32(p, e.offset, true);
    }
    p += 4;
  }
  view.setUint32(p, 0, true); // 无下一个 IFD

  for (const e of plan) {
    if (!e.inline) tiff.set(e.valueBytes, e.offset);
  }

  const signature = new TextEncoder().encode("Exif\0\0");
  const payloadLen = signature.length + tiff.length;
  const app1 = new Uint8Array(4 + payloadLen);
  const av = new DataView(app1.buffer);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  av.setUint16(2, payloadLen + 2, false); // 长度字段本身也算 2 字节，big-endian（JPEG 标准）
  app1.set(signature, 4);
  app1.set(tiff, 4 + signature.length);
  return app1;
}

/** 把一个 APPn 段插入 JPEG 字节流：紧跟 SOI，跳过已有的连续 APP0(JFIF) 段。 */
export function injectApp1(jpegBytes: Uint8Array, segment: Uint8Array): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    throw new Error("不是有效的 JPEG（缺 SOI 标记）");
  }
  let insertAt = 2;
  while (insertAt + 4 <= jpegBytes.length) {
    const marker = (jpegBytes[insertAt] << 8) | jpegBytes[insertAt + 1];
    if (marker !== 0xffe0) break; // 只跳过 APP0，其他一律在这里插入
    const segLen = (jpegBytes[insertAt + 2] << 8) | jpegBytes[insertAt + 3];
    insertAt += 2 + segLen;
  }
  const out = new Uint8Array(jpegBytes.length + segment.length);
  out.set(jpegBytes.subarray(0, insertAt), 0);
  out.set(segment, insertAt);
  out.set(jpegBytes.subarray(insertAt), insertAt + segment.length);
  return out;
}

/** 从 JPEG 字节流读出 Artist / Copyright（找第一个签名是 "Exif\0\0" 的 APP1 段）。验印页用。 */
export function readExifCopyright(jpegBytes: Uint8Array): CopyrightFields {
  const result: CopyrightFields = {};
  const decoder = new TextDecoder("utf-8");
  let pos = 2;
  while (pos + 4 <= jpegBytes.length) {
    const marker = (jpegBytes[pos] << 8) | jpegBytes[pos + 1];
    if (marker === 0xffda || marker < 0xff01 || marker > 0xfffe) break;
    const segLen = (jpegBytes[pos + 2] << 8) | jpegBytes[pos + 3];
    if (marker === 0xffe1) {
      const segStart = pos + 4;
      const sig = decoder.decode(jpegBytes.subarray(segStart, segStart + 6));
      if (sig === "Exif\0\0") {
        parseExifTiff(jpegBytes, segStart + 6, result);
      }
    }
    pos += 2 + segLen;
  }
  return result;
}

function parseExifTiff(bytes: Uint8Array, tiffStart: number, out: CopyrightFields): void {
  if (tiffStart + 8 > bytes.length) return;
  const little = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifdOffset = view.getUint32(tiffStart + 4, little);
  let p = tiffStart + ifdOffset;
  if (p + 2 > bytes.length) return;
  const count = view.getUint16(p, little);
  p += 2;
  const decoder = new TextDecoder("utf-8");
  for (let i = 0; i < count; i++) {
    const entryOffset = p + i * 12;
    if (entryOffset + 12 > bytes.length) break;
    const tag = view.getUint16(entryOffset, little);
    const type = view.getUint16(entryOffset + 2, little);
    const cnt = view.getUint32(entryOffset + 4, little);
    if ((tag === EXIF_ARTIST_TAG || tag === EXIF_COPYRIGHT_TAG) && type === 2) {
      const valueStart =
        cnt <= 4 ? entryOffset + 8 : tiffStart + view.getUint32(entryOffset + 8, little);
      if (valueStart < 0 || valueStart + cnt > bytes.length) continue;
      const raw = bytes.subarray(valueStart, valueStart + cnt);
      let end = raw.length;
      while (end > 0 && raw[end - 1] === 0) end--;
      const text = decoder.decode(raw.subarray(0, end));
      if (tag === EXIF_ARTIST_TAG) out.artist = text;
      else out.copyright = text;
    }
  }
}
