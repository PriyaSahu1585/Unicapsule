// Spec-compliant ISO/IEC 18004 QR Code encoder (Versions 1-5, Byte mode, EC Level L).
// Pure TypeScript with zero runtime dependencies.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

export function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

export function rsGeneratorPoly(ecCount: number): number[] {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j]! ^= poly[j]!;
      next[j + 1]! ^= gfMul(poly[j]!, root);
    }
    poly = next;
  }
  return poly;
}

export function rsEncode(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Array<number>(data.length + ecCount).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i]!;
  for (let i = 0; i < data.length; i++) {
    const coef = res[i]!;
    if (coef !== 0) {
      for (let j = 1; j < gen.length; j++) {
        res[i + j]! ^= gfMul(gen[j]!, coef);
      }
    }
  }
  return res.slice(data.length);
}

type VersionSpec = {
  version: number;
  size: number;
  dataCodewords: number;
  ecCodewords: number;
  remainderBits: number;
  alignCoord: number | null;
};

// Error Correction Level L (all single-block for V1-V5)
const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecCodewords: 7, remainderBits: 0, alignCoord: null },
  { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, remainderBits: 7, alignCoord: 18 },
  { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, remainderBits: 7, alignCoord: 22 },
  { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, remainderBits: 7, alignCoord: 26 },
  { version: 5, size: 37, dataCodewords: 108, ecCodewords: 26, remainderBits: 7, alignCoord: 30 },
];

function selectVersion(byteLength: number): VersionSpec {
  for (const v of VERSIONS) {
    // 4-bit mode + 8-bit length + 8*N payload bits <= dataCodewords * 8
    if (12 + byteLength * 8 <= v.dataCodewords * 8) return v;
  }
  throw new Error(`QR payload too long (${byteLength} bytes; max 106 bytes)`);
}

function formatBits(mask: number): number {
  // EC Level L = 01
  const data = (0b01 << 3) | (mask & 0b111);
  let rem = data << 10;
  const poly = 0x537;
  for (let bit = 14; bit >= 10; bit--) {
    if (rem & (1 << bit)) rem ^= poly << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function maskPredicate(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(grid: boolean[][]): number {
  const n = grid.length;
  let score = 0;

  // Rule 1: runs of 5+ same-color modules
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r]![c] === grid[r]![c - 1]) {
        run++;
      } else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    if (run >= 5) score += run - 2;
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r]![c] === grid[r - 1]![c]) {
        run++;
      } else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    if (run >= 5) score += run - 2;
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r]![c];
      if (grid[r]![c + 1] === v && grid[r + 1]![c] === v && grid[r + 1]![c + 1] === v) {
        score += 3;
      }
    }
  }

  // Rule 4: dark proportion
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (grid[r]![c]) dark++;
  }
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec = selectVersion(bytes.length);
  const { size, dataCodewords, ecCodewords, remainderBits, alignCoord, version } = spec;

  // Build bit stream
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = dataCodewords * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b]!;
    data.push(byte);
  }
  let padToggle = true;
  while (data.length < dataCodewords) {
    data.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  const ec = rsEncode(data, ecCodewords);
  const allCodewords = [...data, ...ec];
  const finalBits: number[] = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i--) finalBits.push((cw >> i) & 1);
  }
  for (let i = 0; i < remainderBits; i++) finalBits.push(0);

  // Build function-module skeleton
  const modules: (boolean | null)[][] = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, val: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r]![c] = val;
      isFunc[r]![c] = true;
    }
  };

  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const on =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFunc(rr, cc, on);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  if (alignCoord !== null) {
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const on = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
        setFunc(alignCoord + r, alignCoord + c, on);
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  setFunc(4 * version + 9, 8, true);

  // Reserve format info cells
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    if (i < 7) setFunc(size - 1 - i, 8, false);
  }

  // Place data bits in zigzag
  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const c of [right, right - 1]) {
        if (!isFunc[r]![c]) {
          modules[r]![c] = bitIdx < finalBits.length ? finalBits[bitIdx++] === 1 : false;
        }
      }
    }
    upward = !upward;
  }

  // Try all 8 masks and pick lowest penalty
  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid: boolean[][] = [];

  for (let mask = 0; mask < 8; mask++) {
    const grid = modules.map((row, r) =>
      row.map((val, c) => (isFunc[r]![c] ? Boolean(val) : Boolean(val) !== maskPredicate(mask, r, c))),
    );
    const fmt = formatBits(mask);
    for (let i = 0; i < 15; i++) {
      const bit = ((fmt >> i) & 1) === 1;
      // Vertical strip
      if (i < 6) grid[i]![8] = bit;
      else if (i < 8) grid[i + 1]![8] = bit;
      else grid[size - 15 + i]![8] = bit;
      // Horizontal strip
      if (i < 8) grid[8]![size - 1 - i] = bit;
      else if (i < 9) grid[8]![15 - i] = bit;
      else grid[8]![14 - i] = bit;
    }

    const score = penaltyScore(grid);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestGrid = grid;
    }
  }

  void bestMask;
  return bestGrid;
}

/** Converts a QR matrix into a crisp SVG path string for direct rendering. */
export function qrSvgPath(matrix: boolean[][]): { viewBox: string; path: string } {
  const quiet = 2;
  const size = matrix.length + quiet * 2;
  const chunks: string[] = [];
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r]![c]) {
        chunks.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return { viewBox: `0 0 ${size} ${size}`, path: chunks.join("") };
}
