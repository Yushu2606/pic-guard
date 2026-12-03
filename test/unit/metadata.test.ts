import { describe, it, expect } from "vitest";
import { writeCopyrightMetadata, readCopyrightMetadata } from "../../src/lib/pipeline/metadata";

function fakeJpegBlob(): Blob {
  return new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
}

describe("writeCopyrightMetadata / readCopyrightMetadata（EXIF+XMP 编排层）", () => {
  it("留空不写入时返回原 blob（大小不变）", async () => {
    const blob = fakeJpegBlob();
    const out = await writeCopyrightMetadata(blob, {});
    expect(out.size).toBe(blob.size);
  });

  it("只传空白字符串也视为不写入", async () => {
    const blob = fakeJpegBlob();
    const out = await writeCopyrightMetadata(blob, { artist: "   ", copyright: "" });
    expect(out.size).toBe(blob.size);
  });

  it("写入后能通过 readCopyrightMetadata 读回（EXIF 和 XMP 双写，优先信 XMP）", async () => {
    const blob = fakeJpegBlob();
    const out = await writeCopyrightMetadata(blob, {
      artist: "测试作者",
      copyright: "© 测试工作室",
    });
    expect(out.size).toBeGreaterThan(blob.size);

    const read = await readCopyrightMetadata(out);
    expect(read.artist).toBe("测试作者");
    expect(read.copyright).toBe("© 测试工作室");
  });

  it("前后空白会被裁剪", async () => {
    const blob = fakeJpegBlob();
    const out = await writeCopyrightMetadata(blob, { artist: "  测试工作室  " });
    const read = await readCopyrightMetadata(out);
    expect(read.artist).toBe("测试工作室");
  });
});
