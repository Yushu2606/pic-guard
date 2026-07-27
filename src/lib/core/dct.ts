/**
 * 8x8 二维 DCT-II / DCT-III（正交归一化），纯数学、零依赖。
 *
 * 这是自研盲水印算法（路线 b）的地基：分块方式与标准 JPEG 编码器完全一致
 * （8x8、从 (0,0) 起、不做重叠），所以水印系数所在的频率位置与 JPEG 量化表
 * 里对应位置的量化步长是可预期的——这也是"中频系数"抗压缩的原理来源。
 *
 * 实现用可分离（separable）矩阵乘法：D = C · B · Cᵀ，逆变换 B = Cᵀ · D · C，
 * C 是预计算好的正交基矩阵，C⁻¹ = Cᵀ。8x8 固定尺寸，不做通用 N 的推广，
 * 换来的是没有循环开销、易读、也方便在浏览器和 Node 测试脚本里跑出一样的数值。
 */

export const BLOCK_SIZE = 8;

// C[u][x] = alpha(u) * cos( (pi/8) * (x + 0.5) * u )
const BASIS: Float64Array = (() => {
  const N = BLOCK_SIZE;
  const c = new Float64Array(N * N);
  for (let u = 0; u < N; u++) {
    const alpha = u === 0 ? Math.sqrt(1 / N) : Math.sqrt(2 / N);
    for (let x = 0; x < N; x++) {
      c[u * N + x] = alpha * Math.cos((Math.PI / N) * (x + 0.5) * u);
    }
  }
  return c;
})();

// BASIS 的转置，避免在热路径里反复用 BASIS[x*N+u] 做非连续访问
const BASIS_T: Float64Array = (() => {
  const N = BLOCK_SIZE;
  const t = new Float64Array(N * N);
  for (let u = 0; u < N; u++) {
    for (let x = 0; x < N; x++) {
      t[x * N + u] = BASIS[u * N + x];
    }
  }
  return t;
})();

/** 8x8 行主序矩阵乘法：out(8x8) = A(8x8) · B(8x8)，三者可以是同一块内存以外的独立缓冲区。 */
function matmul8(a: Float64Array, b: Float64Array, out: Float64Array): void {
  const N = BLOCK_SIZE;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      let sum = 0;
      const ai = i * N;
      for (let k = 0; k < N; k++) {
        sum += a[ai + k] * b[k * N + j];
      }
      out[ai + j] = sum;
    }
  }
}

const scratchA = new Float64Array(64);
const scratchB = new Float64Array(64);

/** 正向 2D DCT-II：block 是长度 64 的行主序 8x8 像素/信号块，返回新分配的系数矩阵。 */
export function dct2d(block: Float64Array): Float64Array {
  const out = new Float64Array(64);
  // scratchA = BASIS · block
  matmul8(BASIS, block, scratchA);
  // out = scratchA · BASISᵀ
  matmul8(scratchA, BASIS_T, out);
  return out;
}

/** 反向 2D DCT-III（DCT-II 的正交逆变换）：coeffs 是系数矩阵，返回空间域 8x8 块。 */
export function idct2d(coeffs: Float64Array): Float64Array {
  const out = new Float64Array(64);
  // scratchB = BASISᵀ · coeffs
  matmul8(BASIS_T, coeffs, scratchB);
  // out = scratchB · BASIS
  matmul8(scratchB, BASIS, out);
  return out;
}
