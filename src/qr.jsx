// qr.jsx: a small QR code maker, written from scratch so the web application needs no extra library.
// It makes the code for the share link, so a phone can open the same workspace by scanning the screen.
// Supports text up to 180 bytes (QR versions 1 to 9, error correction level M).

// ---- maths for the error-correction part (Reed-Solomon over GF(256)) ----
const EXP = new Array(512);
const LOG = new Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= mul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly; // highest power first
}

function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const res = data.concat(new Array(ecCount).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) for (let j = 0; j < gen.length; j++) res[i + j] ^= mul(gen[j], coef);
  }
  return res.slice(data.length);
}

// ---- tables for error-correction level M: [ecPerBlock, [blocks, dataPerBlock], [blocks, dataPerBlock]] ----
const BLOCKS = {
  1: [10, [1, 16]],
  2: [16, [1, 28]],
  3: [26, [1, 44]],
  4: [18, [2, 32]],
  5: [24, [2, 43]],
  6: [16, [4, 27]],
  7: [18, [4, 31]],
  8: [22, [2, 38], [2, 39]],
  9: [22, [3, 36], [2, 37]],
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46] };

const dataCapacity = (v) => BLOCKS[v].slice(1).reduce((n, [b, d]) => n + b * d, 0);

function bch(value, poly) {
  const digits = (n) => 32 - Math.clz32(n);
  let d = value;
  while (digits(d) >= digits(poly)) d ^= poly << (digits(d) - digits(poly));
  return d;
}

function makeCodewords(bytes, version) {
  const total = dataCapacity(version);
  const bits = [];
  const push = (value, count) => {
    for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(4, 4); // byte mode
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  for (let i = 0; i < 4 && bits.length < total * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0; data.length < total; pad++) data.push(pad % 2 === 0 ? 0xec : 0x11);

  // split into blocks, add error correction, then interleave
  const [ec, ...groups] = BLOCKS[version];
  const blocks = [];
  let pos = 0;
  groups.forEach(([count, size]) => {
    for (let i = 0; i < count; i++) {
      const part = data.slice(pos, pos + size);
      pos += size;
      blocks.push({ data: part, ec: rsRemainder(part, ec) });
    }
  });
  const out = [];
  const longest = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < longest; i++) blocks.forEach((b) => i < b.data.length && out.push(b.data[i]));
  for (let i = 0; i < ec; i++) blocks.forEach((b) => out.push(b.ec[i]));
  return out;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r * c) % 3) + ((r + c) % 2)) % 2 === 0,
];

function build(codewords, version, mask) {
  const size = 17 + 4 * version;
  const m = Array.from({ length: size }, () => new Array(size).fill(null));

  const finder = (row, col) => {
    for (let r = -1; r <= 7; r++) {
      if (row + r < 0 || row + r >= size) continue;
      for (let c = -1; c <= 7; c++) {
        if (col + c < 0 || col + c >= size) continue;
        m[row + r][col + c] = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      }
    }
  };
  finder(0, 0);
  finder(size - 7, 0);
  finder(0, size - 7);

  const centers = ALIGN[version];
  centers.forEach((row) =>
    centers.forEach((col) => {
      if (m[row][col] !== null) return; // would overlap a finder
      for (let r = -2; r <= 2; r++)
        for (let c = -2; c <= 2; c++) m[row + r][col + c] = r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0);
    })
  );
  for (let i = 8; i < size - 8; i++) {
    if (m[i][6] === null) m[i][6] = i % 2 === 0;
    if (m[6][i] === null) m[6][i] = i % 2 === 0;
  }

  const formatBits = (maskId) => {
    const data = (0 << 3) | maskId; // 0 = level M
    return ((data << 10) | bch(data << 10, 0x537)) ^ 0x5412;
  };
  const putFormat = (maskId) => {
    const bits = formatBits(maskId);
    for (let i = 0; i < 15; i++) {
      const bit = ((bits >> i) & 1) === 1;
      if (i < 6) m[i][8] = bit;
      else if (i < 8) m[i + 1][8] = bit;
      else m[size - 15 + i][8] = bit;
      if (i < 8) m[8][size - i - 1] = bit;
      else if (i < 9) m[8][15 - i - 1 + 1] = bit;
      else m[8][15 - i - 1] = bit;
    }
    m[size - 8][8] = true; // the always-dark module
  };
  putFormat(0); // reserve the space first

  if (version >= 7) {
    const bits = (version << 12) | bch(version << 12, 0x1f25);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >> i) & 1) === 1;
      m[Math.floor(i / 3)][(i % 3) + size - 8 - 3] = bit;
      m[(i % 3) + size - 8 - 3][Math.floor(i / 3)] = bit;
    }
  }

  // place the data bits in the zigzag order the standard asks for
  let inc = -1;
  let row = size - 1;
  let bitIndex = 7;
  let byteIndex = 0;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (;;) {
      for (let c = 0; c < 2; c++) {
        if (m[row][col - c] === null) {
          let dark = false;
          if (byteIndex < codewords.length) dark = ((codewords[byteIndex] >>> bitIndex) & 1) === 1;
          if (MASKS[mask](row, col - c)) dark = !dark;
          m[row][col - c] = dark;
          bitIndex--;
          if (bitIndex === -1) {
            byteIndex++;
            bitIndex = 7;
          }
        }
      }
      row += inc;
      if (row < 0 || row >= size) {
        row -= inc;
        inc = -inc;
        break;
      }
    }
  }
  putFormat(mask);
  return m;
}

function penalty(m) {
  const size = m.length;
  let score = 0;
  const lines = [];
  for (let i = 0; i < size; i++) {
    lines.push(m[i]);
    lines.push(m.map((r) => r[i]));
  }
  const bad1 = [true, false, true, true, true, false, true, false, false, false, false];
  const bad2 = [...bad1].reverse();
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    for (let i = 0; i + 11 <= size; i++) {
      let a = true;
      let b = true;
      for (let k = 0; k < 11; k++) {
        if (line[i + k] !== bad1[k]) a = false;
        if (line[i + k] !== bad2[k]) b = false;
      }
      if (a || b) score += 40;
    }
  }
  for (let r = 0; r < size - 1; r++)
    for (let c = 0; c < size - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) score += 3;
  const dark = m.reduce((n, r) => n + r.filter(Boolean).length, 0);
  score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  return score;
}

// Returns a grid of true/false (true = dark square), or null if the text is too long.
export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let version = 1;
  while (version <= 9 && bytes.length > (dataCapacity(version) * 8 - 12) / 8) version++;
  if (version > 9) return null;
  const codewords = makeCodewords(bytes, version);
  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = build(codewords, version, mask);
    const s = penalty(grid);
    if (s < bestScore) {
      best = grid;
      bestScore = s;
    }
  }
  return best;
}

// The picture: white background (scanners need it), dark squares, a quiet border of 4 squares.
export function QrCode({ text, label }) {
  const grid = qrMatrix(text);
  if (!grid) return <p className="hint">The link is too long for a code.</p>;
  const n = grid.length;
  const pad = 4;
  let d = "";
  grid.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) d += `M${c + pad} ${r + pad}h1v1h-1z`;
    })
  );
  return (
    <svg className="qr" viewBox={`0 0 ${n + pad * 2} ${n + pad * 2}`} role="img" aria-label={label || "QR code for the share link"} shapeRendering="crispEdges">
      <rect width={n + pad * 2} height={n + pad * 2} rx="1.5" fill="#ffffff" />
      <path d={d} fill="#0b1030" />
    </svg>
  );
}
