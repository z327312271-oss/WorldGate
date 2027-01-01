import type { Express } from "express";
import { studioRegionHandler } from "./studioRegion";

export function registerNewLayerRegionRoute(app: Express) {
  app.post("/api/creator-new-layer-region", studioRegionHandler(true));
}
