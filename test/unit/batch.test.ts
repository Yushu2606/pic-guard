import { describe, it, expect } from "vitest";
import { suggestOutputName, zipResults, type PipelineResult } from "../../src/lib/pipeline/process";

function fakeResult(fileName: string): PipelineResult {
  return {
    fileName,
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
    width: 100,
    height: 100,
    originalBytes: 100,
    outputBytes: 3,
    darkWatermark: {
      attempted: false,
      skipped: false,
      truncated: false,
      usedBytes: 0,
      usedText: "",
      capacityBytes: 32,
      averageRedundancy: 0,
    },
    elapsedMs: 1,
  };
}

describe("suggestOutputName", () => {
  it("替换扩展名为 _pic-guard.jpg", () => {
    expect(suggestOutputName("照片.png")).toBe("照片_pic-guard.jpg");
    expect(suggestOutputName("photo.jpeg")).toBe("photo_pic-guard.jpg");
  });

  it("没有扩展名时也能正常处理", () => {
    expect(suggestOutputName("noext")).toBe("noext_pic-guard.jpg");
  });
});

describe("zipResults（批量打包）", () => {
  it("能把多个结果打成一个 zip blob", async () => {
    const results = [fakeResult("a.png"), fakeResult("b.png")];
    const blob = await zipResults(results);
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toMatch(/zip|application/);
  });

  it("同名文件不会互相覆盖（自动加序号）", async () => {
    const JSZip = (await import("jszip")).default;
    const results = [fakeResult("same.png"), fakeResult("same.png"), fakeResult("same.png")];
    const blob = await zipResults(results);
    // 同上：loadAsync 直接吃 Blob 在 Node 里走 FileReader 路径会失败，测试里手动转 ArrayBuffer
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files);
    expect(names.length).toBe(3);
    expect(new Set(names).size).toBe(3); // 三个文件名互不相同
  });
});
