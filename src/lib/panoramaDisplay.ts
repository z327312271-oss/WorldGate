// A composed PNG is local to its display owner. Only the two region request
// paths need a portable data URL. Do not retain old scenes in the viewer cache.
export type PanoramaPng = { blob: Blob; width: number; height: number };
const displayed = new Map<string, PanoramaPng>();

export function displayPanorama(source: PanoramaPng | string): string {
  if (typeof source === "string") return source;
  const url = URL.createObjectURL(source.blob);
  displayed.set(url, source);
  return url;
}

export function displayedPanorama(url: string) {
  return url.startsWith("blob:") ? displayed.get(url) : undefined;
}

export function releasePanorama(url: string | null) {
  if (url?.startsWith("blob:") && displayed.delete(url)) URL.revokeObjectURL(url);
}

export function panoramaRequestUrl(url: string): string | Promise<string> {
  if (!url.startsWith("blob:")) return url;
  // Capture synchronously: the player can leave while the background task reads.
  const png = displayedPanorama(url);
  if (!png) throw new Error("这张临时全景已不可用，请重新框选。");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.onabort = () => reject(new Error("读取框选全景已取消。"));
    reader.readAsDataURL(png.blob);
  });
}
