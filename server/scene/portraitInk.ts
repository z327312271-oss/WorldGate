/** Rescue only broad areas of original, opaque ink on a uniform key background.
 * Similar hue is not evidence that the interior of a face, dress or prop is spill.
 * Never recolor retained pixels or restore the thin antialiased key fringe. */
export function rescuePortraitInk(
  source: { width:number; height:number; rgba:Buffer }, rgba: Buffer,
  key: {r:number; g:number; b:number},
) {
  const {width:w,height:h,rgba:raw} = source;
  const white = Math.min(key.r,key.g,key.b) >= 245;
  const threshold = white ? 11 : 48;
  const different = (i:number) => raw[i+3] > 240 && Math.max(
    Math.abs(raw[i]-key.r), Math.abs(raw[i+1]-key.g), Math.abs(raw[i+2]-key.b),
  ) > threshold;
  // Do not attempt this correction on scenery, a gradient or a multicolor border.
  let border = 0, other = 0;
  for (let x=0;x<w;x+=4) for (const y of [0,h-1]) { border++; if (different((y*w+x)*4)) other++; }
  for (let y=0;y<h;y+=4) for (const x of [0,w-1]) { border++; if (different((y*w+x)*4)) other++; }
  if (other > border*.02) return 0;
  const lost = new Uint8Array(w*h);
  let count=0;
  for (let j=0;j<lost.length;j++) if (!rgba[4*j+3] && different(4*j)) { lost[j]=1; count++; }
  const minArea = Math.max(40,Math.round(w*h*.000055));
  if (count < minArea) return 0;
  const queue = new Int32Array(count);
  let restored=0;
  for (let start=0;start<lost.length;start++) {
    if (!lost[start]) continue;
    let size=0, thick=false;
    const enqueue=(j:number)=> { if(lost[j]) {lost[j]=0;queue[size++]=j;} };
    enqueue(start);
    for (let i=0;i<size;i++) {
      const j=queue[i],x=j%w;
      if (x) enqueue(j-1);
      if (x+1<w) enqueue(j+1);
      if (j>=w) enqueue(j-w);
      if (j+w<w*h) enqueue(j+w);
      if (!thick && x>=3 && x+3<w && j>=3*w && j+3*w<w*h) {
        thick = [j-3,j+3,j-w*3,j+w*3].every(k=>!rgba[k*4+3] && different(k*4));
      }
    }
    if (!thick || size<minArea) continue;
    // Uniform, shaded remnants of the key (including enclosed shadows) are
    // deliberately removed. Painted details have varied tones within the loss.
    if (!white) {
      const tones = new Set<number>();
      for (let i=0;i<size && tones.size<12;i++) {
        const j=queue[i]*4;
        tones.add((raw[j]>>4)*256+(raw[j+1]>>4)*16+(raw[j+2]>>4));
      }
      if (tones.size<12) continue;
    }
    for (let i=0;i<size;i++) {
      const j=queue[i]*4;
      rgba[j]=raw[j]; rgba[j+1]=raw[j+1]; rgba[j+2]=raw[j+2]; rgba[j+3]=raw[j+3];
    }
    restored+=size;
  }
  return restored;
}
