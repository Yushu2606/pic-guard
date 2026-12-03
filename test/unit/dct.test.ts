import { describe, it, expect } from "vitest";
import { dct2d, idct2d, BLOCK_SIZE } from "../../src/lib/core/dct";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("dct2d / idct2d", () => {
  it("往返（先正变换再逆变换）应该几乎精确还原原始块", () => {
    const rnd = mulberry32(1);
    const block = new Float64Array(64);
    for (let i = 0; i < 64; i++) block[i] = rnd() * 255;

    const coeffs = dct2d(block);
    const back = idct2d(coeffs);

    for (let i = 0; i < 64; i++) {
      expect(back[i]).toBeCloseTo(block[i], 8);
    }
  });

  it("常数块的 DCT 只有 DC（0,0）非零，其余系数应接近 0", () => {
    const block = new Float64Array(64).fill(100);
    const coeffs = dct2d(block);
    for (let u = 0; u < BLOCK_SIZE; u++) {
      for (let v = 0; v < BLOCK_SIZE; v++) {
        if (u === 0 && v === 0) continue;
        expect(Math.abs(coeffs[u * BLOCK_SIZE + v])).toBeLessThan(1e-9);
      }
    }
  });

  it("对多组随机块都应满足往返一致性", () => {
    const rnd = mulberry32(42);
    for (let trial = 0; trial < 20; trial++) {
      const block = new Float64Array(64);
      for (let i = 0; i < 64; i++) block[i] = rnd() * 255;
      const back = idct2d(dct2d(block));
      for (let i = 0; i < 64; i++) {
        expect(back[i]).toBeCloseTo(block[i], 8);
      }
    }
  });
});
