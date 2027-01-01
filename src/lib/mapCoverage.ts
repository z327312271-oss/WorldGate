// Three samples the green channel of alphaMap. Keep the two original
// 8-bit components in RG layout for both the overview and the photo.
export function packMapCoverage(rgba: Uint8ClampedArray) {
  const rg = new Uint8Array(rgba.length / 2);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rg[j++] = rgba[i];
    rg[j++] = rgba[i + 1];
  }
  return rg;
}
