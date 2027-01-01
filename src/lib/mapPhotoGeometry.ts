import { BufferAttribute, PlaneGeometry, Sphere } from "three";
import { makeMapPhotoGeometry, type MapDepthField } from "./illustratedMapDepth";

export type PhotoRequest = {
  url: string; width: number; height: number; columns: number; rects: number[][]; strength: number;
};

export function buildPhoto(request: PhotoRequest, image: HTMLImageElement | ImageBitmap, canvas: HTMLCanvasElement | OffscreenCanvas) {
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  context.drawImage(image, 0, 0);
  const field: MapDepthField = {
    pixels: context.getImageData(0, 0, image.width, image.height).data, width: image.width, height: image.height,
  };
  const { width, height, columns, rects, strength } = request;
  return { field, geometry: makeMapPhotoGeometry(width, height, columns, field, rects, strength) };
}

export function packPhoto({ field, geometry }: ReturnType<typeof buildPhoto>) {
  const { parameters, attributes, boundingSphere } = geometry;
  const buffers = Object.keys(attributes).map(name => ({ name, array: attributes[name].array, size: attributes[name].itemSize }));
  return { field, parameters, buffers, index: geometry.index!.array, center: boundingSphere!.center.toArray(), radius: boundingSphere!.radius };
}

export type PackedPhoto = ReturnType<typeof packPhoto>;

export function unpackPhoto({ field, parameters, buffers, index, center, radius }: PackedPhoto) {
  const geometry = new PlaneGeometry();
  Object.assign(geometry.parameters, parameters);
  for (const { name, array, size } of buffers) geometry.setAttribute(name, new BufferAttribute(array, size));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.boundingSphere = new Sphere();
  geometry.boundingSphere.center.fromArray(center);
  geometry.boundingSphere.radius = radius;
  return { field, geometry };
}
