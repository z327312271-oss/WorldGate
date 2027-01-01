// The server sends browsers a smaller delivery copy of generated images
// (server/deliveryImages.ts). Code that reads pixels to composite, crop,
// compare or send to a model must use the full-quality master instead.
export function masterImageUrl(src: string) {
  if (!src || src.startsWith("data:") || src.startsWith("blob:")) return src;
  const marker = "/generated-images/";
  if (!src.includes(marker) || /[?&]master=1(?:&|$)/.test(src)) return src;
  return `${src}${src.includes("?") ? "&" : "?"}master=1`;
}
