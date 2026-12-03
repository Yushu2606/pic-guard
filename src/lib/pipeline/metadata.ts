/**
 * "清私写公"：Canvas 导出的 JPEG 天然不带任何元数据（GPS/设备/时间这些隐私字段
 * 无从谈起，因为源图解码成像素那一刻它们就已经丢了），这里只负责"写"——
 * 而且只写用户主动填的版权署名，别的字段永远不碰。
 */
import { buildExifApp1, injectApp1, readExifCopyright, type CopyrightFields } from "../core/exif";
import { buildXmpApp1, readXmpCopyright } from "../core/xmp";

export type { CopyrightFields };

export async function writeCopyrightMetadata(
  jpegBlob: Blob,
  fields: CopyrightFields,
): Promise<Blob> {
  const hasContent = Boolean(fields.artist?.trim() || fields.copyright?.trim());
  if (!hasContent) return jpegBlob;

  const cleaned: CopyrightFields = {
    artist: fields.artist?.trim() || undefined,
    copyright: fields.copyright?.trim() || undefined,
  };

  let bytes = new Uint8Array(await jpegBlob.arrayBuffer());

  const xmpSeg = buildXmpApp1(cleaned);
  if (xmpSeg) bytes = injectApp1(bytes, xmpSeg);

  const exifSeg = buildExifApp1(cleaned);
  if (exifSeg) bytes = injectApp1(bytes, exifSeg);

  return new Blob([bytes], { type: "image/jpeg" });
}

/** 验印页用：优先信 XMP（原生 UTF-8，中文不失真），EXIF 兜底。 */
export async function readCopyrightMetadata(file: File | Blob): Promise<CopyrightFields> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const xmp = readXmpCopyright(bytes);
  const exif = readExifCopyright(bytes);
  return {
    artist: xmp.artist ?? exif.artist,
    copyright: xmp.copyright ?? exif.copyright,
  };
}
