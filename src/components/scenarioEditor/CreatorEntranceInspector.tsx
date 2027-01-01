import React from "react";
import { Crosshair, LoaderCircle, MapPin } from "lucide-react";
import type { Scenario } from "../../types/game";
import type { CreatorEntranceRepairSelection } from "../../lib/creatorEntranceRepair";

export type CreatorEntranceOption = {
  id: string;
  name: string;
  position?: { x: number; y: number };
  issue?: string;
  selection?: CreatorEntranceRepairSelection;
};

export function creatorEntranceOptions(scenario: Scenario, locationId: string, imageUrl: string): CreatorEntranceOption[] {
  const allScenes = (scenario.openingScenes || []).flatMap(opening =>
    [opening.scene, ...(opening.scenes || [])].map(scene => ({ openingId: opening.id, scene })));
  const sources = allScenes.filter(({ scene }) => scene.state?.flags?.presetLocationId === locationId
    && scene.imageVariants.some(image => image.id === scene.activeImageId && image.url === imageUrl));
  const source = new Set(sources.map(item => item.scene.id)).size === 1 ? sources.at(-1) : undefined;
  const location = scenario.presetLocations?.find(item => item.id === locationId);
  const destinations = new Set([
    ...(location?.connections || []),
    ...(scenario.mapPortals || []).flatMap(portal => portal.sourceLocationId === locationId
      ? [portal.targetLocationId] : portal.targetLocationId === locationId ? [portal.sourceLocationId] : []),
  ]);
  return [...destinations].map(id => {
    const target = scenario.presetLocations?.find(item => item.id === id);
    const resolvesToTarget = (key: "id" | "locationKey", value: string) => {
      const targets = allScenes.filter(({ scene }) => scene[key] === value);
      return targets.length > 0 && targets.every(({ scene }) => scene.state?.flags?.presetLocationId === id);
    };
    const matches = source?.scene.hotspots?.filter(hotspot =>
      (hotspot.type === "entrance" || hotspot.type === "return")
      && (!hotspot.baseImageId || hotspot.baseImageId === source.scene.activeImageId)
      && (!hotspot.sourceSceneId || hotspot.sourceSceneId === source.scene.id)
      && (!hotspot.generationStatus || hotspot.generationStatus === "ready")
      && Boolean(hotspot.targetSceneId || hotspot.targetLocationKey)
      && (!hotspot.targetSceneId || resolvesToTarget("id", hotspot.targetSceneId))
      && (!hotspot.targetLocationKey || resolvesToTarget("locationKey", hotspot.targetLocationKey))) || [];
    const hotspot = matches.length === 1 ? matches[0] : undefined;
    const position = hotspot && [hotspot.x, hotspot.y].every(value =>
      typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)
      ? { x: hotspot.x, y: hotspot.y } : undefined;
    return {
      id, name: target?.name || id, position,
      selection: source && hotspot ? { openingId: source.openingId, sceneId: source.scene.id, hotspotId: hotspot.id } : undefined,
      issue: !source ? "当前画面没有唯一的实机场景版本，暂不能校准。"
        : !hotspot ? "当前图片的入口缺失、重复或目标不一致，暂不能校准。" : undefined,
    };
  });
}

export function CreatorEntranceInspector({
  imageUrl, name, entrances, busy, message, error, onRepair,
}: {
  imageUrl: string;
  name: string;
  entrances: CreatorEntranceOption[];
  busy: boolean;
  message: string;
  error: string;
  onRepair: (destinationId: string, instruction: string) => void;
}) {
  const [selectedId, setSelectedId] = React.useState("");
  const [instruction, setInstruction] = React.useState("");
  const selected = entrances.find(entrance => entrance.id === selectedId) || entrances[0];
  React.useEffect(() => setInstruction(""), [imageUrl, selected?.id]);
  if (!entrances.length) return null;
  return (
    <details className="mt-3 border-t border-white/10 pt-3" data-testid="creator-entrance-inspector">
      <summary className="cursor-pointer text-xs text-white/65">入口定位</summary>
      <div className="mt-3 flex min-w-0 items-center gap-2">
        <select aria-label="待校准的入口" value={selected?.id || ""}
          disabled={busy} onChange={event => setSelectedId(event.target.value)}
          className="h-11 min-w-0 flex-1 rounded border border-white/15 bg-[#191b1c] px-2 text-sm text-white disabled:opacity-45">
          {entrances.map(entrance => <option key={entrance.id} value={entrance.id}>{entrance.name}</option>)}
        </select>
        <button type="button" aria-label="重新识别此入口" title="重新识别此入口"
          disabled={busy || !selected || Boolean(selected.issue)}
          onClick={() => selected && onRepair(selected.id, instruction.trim())}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-white/15 text-sky-200 hover:bg-white/10 disabled:opacity-40">
          {busy ? <LoaderCircle size={18} className="animate-spin" /> : <Crosshair size={18} />}
        </button>
      </div>
      <input type="text" aria-label="入口位置说明（可选）" placeholder="入口位置说明（可选）"
        value={instruction} maxLength={600} disabled={busy}
        onChange={event => setInstruction(event.target.value)}
        className="mt-2 h-11 w-full min-w-0 rounded border border-white/15 bg-[#191b1c] px-3 text-sm text-white placeholder:text-white/40 disabled:opacity-45" />
      <div className="relative mt-2 aspect-[2/1] w-full overflow-hidden bg-black">
        <img src={imageUrl} alt={`${name}的入口定位图`} className="h-full w-full object-contain" draggable={false} />
        {entrances.map(entrance => entrance.position && (
          <button key={entrance.id} type="button" aria-label={`选择入口：${entrance.name}`}
            title={entrance.name} aria-pressed={selected?.id === entrance.id}
            disabled={busy} onClick={() => setSelectedId(entrance.id)}
            style={{ left: `${entrance.position.x * 100}%`, top: `${entrance.position.y * 100}%` }}
            className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center ${
              selected?.id === entrance.id ? "text-amber-300" : "text-white"}`}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-current bg-black/80">
              <MapPin size={17} />
            </span>
          </button>
        ))}
      </div>
      {selected?.issue && <p role="status" className="mt-2 text-xs text-amber-200">{selected.issue}</p>}
      {error ? <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>
        : message && <p role="status" className="mt-2 text-xs text-emerald-200">{message}</p>}
    </details>
  );
}
