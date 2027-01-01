export type MaskLayers = {
  cw: number; ch: number;
  basePx: Uint8ClampedArray; compPx: Uint8ClampedArray; silPx: Uint8ClampedArray;
};

export function combineCharacterMask({ cw, ch, basePx, compPx, silPx }: MaskLayers) {
  // Union exact YOLOE silhouette with ONLY connected, nearby non-sky |patch - base| foreground pixels!
  // Seed BFS from YOLOE silhouette so accessories missed by YOLOE (e.g. tall red hair ribbons, hats, lace)
  // are captured pixel-precisely, while disconnected redrawn sky/cloud patches above the character stay 0!
  const totalPx = cw * ch;
  const diffAlphaArr = new Uint8Array(totalPx);
  const unionMask = new Uint8Array(totalPx);
  const distFromSil = new Uint8Array(totalPx);
  distFromSil.fill(255);

  const queue = new Int32Array(totalPx);
  let qHead = 0;
  let qTail = 0;
  let hasSilSeeds = false;

  for (let p = 0, i = 0; p < totalPx; p += 1, i += 4) {
    const cr = compPx[i];
    const cg = compPx[i + 1];
    const cb = compPx[i + 2];
    const dr = Math.abs(cr - basePx[i]);
    const dg = Math.abs(cg - basePx[i + 1]);
    const db = Math.abs(cb - basePx[i + 2]);
    const maxDiff = Math.max(dr, dg, db);
    const meanDiff = (dr + dg + db) / 3;
    const score = maxDiff * 0.65 + meanDiff * 0.35;
    const isBlueSkyPixel = cb > cr + 10 && cb > 95;
    const isWhiteCloudPixel = cb > 160 && cr > 150 && cg > 155 && Math.abs(cr - cb) < 28;
    const diffAlpha =
      isBlueSkyPixel || isWhiteCloudPixel || score <= 30
        ? 0
        : score >= 64
          ? 255
          : Math.round(((score - 30) / 34) * 255);
    diffAlphaArr[p] = diffAlpha;

    const silAlpha = silPx[i];
    if (silAlpha >= 110) {
      hasSilSeeds = true;
      unionMask[p] = silAlpha;
      distFromSil[p] = 0;
      queue[qTail++] = p;
    }
  }

  const MAX_GROW_DIST = 26; // ~26px on 1024x512: captures tall red ribbons/hats touching hair, blocks clouds
  if (hasSilSeeds) {
    while (qHead < qTail) {
      const p = queue[qHead++];
      const d = distFromSil[p];
      if (d >= MAX_GROW_DIST) continue;
      const x = p % cw;
      const y = (p - x) / cw;
      const nd = d + 1;
      const neighbors = [
        y * cw + ((x + 1) % cw),
        y * cw + ((x - 1 + cw) % cw),
        y > 0 ? (y - 1) * cw + x : -1,
        y < ch - 1 ? (y + 1) * cw + x : -1,
      ];
      for (const np of neighbors) {
        if (np < 0 || distFromSil[np] <= nd) continue;
        const da = diffAlphaArr[np];
        if (da >= 72) {
          distFromSil[np] = nd;
          if (da > unionMask[np]) unionMask[np] = da;
          queue[qTail++] = np;
        }
      }
    }
  } else {
    // Fallback if a custom patch has no YOLOE silhouette file: keep only high-confidence non-sky diffs
    for (let p = 0; p < totalPx; p += 1) {
      if (diffAlphaArr[p] >= 120) unionMask[p] = diffAlphaArr[p];
    }
  }

  // 1-pass 3x3 speckle removal: drops stray 1-2px isolated noise dots from YOLOE/diff before dilation
  const cleanMask = new Uint8Array(totalPx);
  for (let y = 0; y < ch; y += 1) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(ch - 1, y + 1);
    for (let x = 0; x < cw; x += 1) {
      const idx = y * cw + x;
      const val = unionMask[idx];
      if (val < 32) continue;
      let activeNeighbors = 0;
      for (let ny = y0; ny <= y1; ny += 1) {
        const row = ny * cw;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = (x + dx + cw) % cw;
          if (unionMask[row + nx] >= 64) activeNeighbors += 1;
        }
      }
      if (activeNeighbors >= 4) cleanMask[idx] = val;
    }
  }

  // Solid dense 3px max-dilation (separable H + V passes: fast, solid, zero dotted snowflake patterns!)
  const tmpDilate = new Uint8Array(totalPx);
  const dilateMask = new Uint8Array(totalPx);
  const R = 3;
  for (let y = 0; y < ch; y += 1) {
    const row = y * cw;
    for (let x = 0; x < cw; x += 1) {
      let m = 0;
      for (let dx = -R; dx <= R; dx += 1) {
        const v = cleanMask[row + ((x + dx + cw) % cw)];
        if (v > m) m = v;
      }
      tmpDilate[row + x] = m;
    }
  }
  for (let y = 0; y < ch; y += 1) {
    const y0 = Math.max(0, y - R);
    const y1 = Math.min(ch - 1, y + R);
    const row = y * cw;
    for (let x = 0; x < cw; x += 1) {
      let m = 0;
      for (let ny = y0; ny <= y1; ny += 1) {
        const v = tmpDilate[ny * cw + x];
        if (v > m) m = v;
      }
      dilateMask[row + x] = m;
    }
  }

  const dst = new Uint8ClampedArray(totalPx * 4);
  for (let p = 0, i = 0; p < totalPx; p += 1, i += 4) {
    dst[i] = cleanMask[p];
    dst[i + 1] = dilateMask[p];
    dst[i + 2] = 0;
    dst[i + 3] = 255;
  }
  return dst;
}
