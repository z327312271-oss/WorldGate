/// <reference lib="webworker" />

type PatchRect = { x: number; y: number; width: number; height: number; wraps?: boolean };
type Message =
  | { type: "start"; image: ImageBitmap }
  | { type: "patch"; image: ImageBitmap; rect: PatchRect }
  | { type: "finish" };

let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;

function drawPatch(image: ImageBitmap, rect: PatchRect) {
  if (!context || !canvas) throw new Error("全景合成画布尚未初始化");
  const draw = (x: number, width: number, sourceX = 0, sourceWidth = image.width) => {
    context!.drawImage(image, sourceX, 0, sourceWidth, image.height, x, rect.y, width, rect.height);
  };
  if (rect.wraps) {
    const rightWidth = canvas.width - rect.x;
    const leftWidth = Math.max(0, rect.width - rightWidth);
    const rightSourceWidth = Math.max(1, Math.round((rightWidth / rect.width) * image.width));
    draw(rect.x, rightWidth, 0, rightSourceWidth);
    if (leftWidth > 0) draw(0, leftWidth, rightSourceWidth, image.width - rightSourceWidth);
  } else {
    draw(rect.x, rect.width);
  }
}

self.onmessage = async (event: MessageEvent<Message>) => {
  const message = event.data;
  try {
    if (message.type === "start") {
      canvas = new OffscreenCanvas(message.image.width, message.image.height);
      context = canvas.getContext("2d");
      if (!context) throw new Error("浏览器无法建立全景合成画布");
      try { context.drawImage(message.image, 0, 0); }
      finally { message.image.close(); }
      self.postMessage({ type: "ready" });
      return;
    }
    if (message.type === "patch") {
      try { drawPatch(message.image, message.rect); }
      finally { message.image.close(); }
      self.postMessage({ type: "drawn" });
      return;
    }
    if (!canvas) throw new Error("全景合成画布尚未初始化");
    const blob = await canvas.convertToBlob({ type: "image/png" });
    self.postMessage({ type: "done", blob, width: canvas.width, height: canvas.height });
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
