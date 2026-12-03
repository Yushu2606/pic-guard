/**
 * 手写 XMP APP1 段读写：只管 dc:creator / dc:rights 两个字段。
 * XMP 本质是一段 UTF-8 的 XML/RDF 文本，不像 EXIF 要摆弄二进制 TIFF IFD，
 * 天然、干净地支持中文——这是"版权署名"选它做主力表达方式的原因，
 * EXIF（见 exif.ts）作兼容性兜底，两者都写。
 */
import type { CopyrightFields } from "./exif";

const XMP_SIGNATURE = "http://ns.adobe.com/xap/1.0/\0";

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function unescapeXml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export function buildXmpApp1(fields: CopyrightFields): Uint8Array | null {
  if (!fields.artist && !fields.copyright) return null;

  const creatorXml = fields.artist
    ? `<dc:creator><rdf:Seq><rdf:li>${escapeXml(fields.artist)}</rdf:li></rdf:Seq></dc:creator>`
    : "";
  const rightsXml = fields.copyright
    ? `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(fields.copyright)}</rdf:li></rdf:Alt></dc:rights>`
    : "";

  const packet =
    `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="pic-guard">` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">` +
    creatorXml +
    rightsXml +
    `</rdf:Description>` +
    `</rdf:RDF>` +
    `</x:xmpmeta>` +
    `<?xpacket end="w"?>`;

  const sigBytes = new TextEncoder().encode(XMP_SIGNATURE);
  const packetBytes = new TextEncoder().encode(packet);
  const payloadLen = sigBytes.length + packetBytes.length;
  const app1 = new Uint8Array(4 + payloadLen);
  const view = new DataView(app1.buffer);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  view.setUint16(2, payloadLen + 2, false);
  app1.set(sigBytes, 4);
  app1.set(packetBytes, 4 + sigBytes.length);
  return app1;
}

export function readXmpCopyright(jpegBytes: Uint8Array): CopyrightFields {
  const result: CopyrightFields = {};
  const decoder = new TextDecoder("utf-8");
  const sigLen = XMP_SIGNATURE.length;
  let pos = 2;
  while (pos + 4 <= jpegBytes.length) {
    const marker = (jpegBytes[pos] << 8) | jpegBytes[pos + 1];
    if (marker === 0xffda || marker < 0xff01 || marker > 0xfffe) break;
    const segLen = (jpegBytes[pos + 2] << 8) | jpegBytes[pos + 3];
    if (marker === 0xffe1) {
      const segStart = pos + 4;
      const sig = decoder.decode(jpegBytes.subarray(segStart, segStart + sigLen));
      if (sig === XMP_SIGNATURE) {
        const xml = decoder.decode(jpegBytes.subarray(segStart + sigLen, pos + 2 + segLen));
        const creatorMatch = xml.match(/<dc:creator>[\s\S]*?<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/);
        const rightsMatch = xml.match(/<dc:rights>[\s\S]*?<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/);
        if (creatorMatch) result.artist = unescapeXml(creatorMatch[1]);
        if (rightsMatch) result.copyright = unescapeXml(rightsMatch[1]);
      }
    }
    pos += 2 + segLen;
  }
  return result;
}
