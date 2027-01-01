import { useRef, useState, type ComponentProps } from "react";
import { ArrowRight, Compass, ImagePlus, LoaderCircle, Magnet, Move3D, Pencil, RotateCcw, Users, UserPlus, X } from "lucide-react";
import type { BackgroundGenerationTask, IllustratedRegionMapTile, RuntimeRegionGenerationOptions, SceneSnapshot, WorldCharacterState } from "../../types/game";
import { creationRegionRequest, creationExpansionSource, creationRegionScenes, creationSceneExits, creationSceneImage, moveCreationTile } from "../../lib/worldCreation";
import { getAvailableAdjacentMapTargets, ROOT_MAP_SPACE_ID } from "../../lib/worldExtensions";
import { LayeredIllustratedMapView } from "./LayeredIllustratedMapView";

type Props = {
  tiles: IllustratedRegionMapTile[];
  mapSpaces: ComponentProps<typeof LayeredIllustratedMapView>["mapSpaces"];
  mapPortals?: ComponentProps<typeof LayeredIllustratedMapView>["mapPortals"];
  scenes: Record<string, SceneSnapshot>;
  characters: Record<string, WorldCharacterState>;
  currentSceneId: string;
  initialTileId?: string;
  busy: boolean;
  tasks?: BackgroundGenerationTask[];
  onTiles: (tiles: IllustratedRegionMapTile[]) => void;
  onGenerate: (tile: IllustratedRegionMapTile, scene: SceneSnapshot, cell: { gridX: number; gridY: number }, wish: string, size: 3 | 5 | 7, retryOptions?: RuntimeRegionGenerationOptions) => void | Promise<void>;
  onVisitScene: (id: string) => void;
  onNewCharacter?: () => void;
  onEditCharacter?: (id: string) => void;
  onCharacterImage?: (id: string) => Promise<unknown>;
  onPlaceCharacter?: (id: string, sceneId: string) => Promise<unknown>;
};

export function WorldCreationPanel(props: Props) {
  const [tileId, setTileId] = useState(props.initialTileId || props.tiles[0]?.id || "");
  const [sceneId, setSceneId] = useState("");
  const [cell, setCell] = useState<{ gridX: number; gridY: number } | null>(null);
  const [wish, setWish] = useState("");
  const [size, setSize] = useState<3 | 5 | 7>(5);
  const [empty, setEmpty] = useState(false);
  const [direction, setDirection] = useState<"inward" | "up" | "down" | "special" | null>(null);
  const [snap, setSnap] = useState(true);
  const [characterId, setCharacterId] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [tool, setTool] = useState<"explore" | "arrange" | "characters">("explore");
  const [customize, setCustomize] = useState(false);
  const [dismissedTaskId, setDismissedTaskId] = useState("");
  const submitting = useRef(false);
  const tile = props.tiles.find(item => item.id === tileId) || props.tiles[0];
  const initialRegion = useRef(tile?.regionId);
  const scenes = creationRegionScenes(tile, props.scenes);
  const scene = scenes.find(item => item.id === sceneId) || scenes.find(item => item.id === props.currentSceneId) || scenes[0];
  const source = sceneId ? creationExpansionSource(scenes.filter(item => item.id === sceneId), sceneId)
    : creationExpansionSource(scenes, props.currentSceneId);
  const spaceId = tile?.mapSpaceId || ROOT_MAP_SPACE_ID;
  const targets = tile ? getAvailableAdjacentMapTargets({ tiles: props.tiles, sourceTileId: tile.id, mapSpaceId: spaceId }) : [];
  const validCell = cell && targets.find(target => target.gridX === cell.gridX && target.gridY === cell.gridY);
  const disabled = props.busy || working;
  const latestTask = props.tasks?.filter(item => item.mapExpansion?.placement.sourceTileId === tile?.id)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const task = latestTask?.id === dismissedTaskId ? undefined : latestTask;
  const placement = task?.mapExpansion?.placement;
  const taskCell = placement?.mode === "child" ? {gridX:0,gridY:0} : placement?.targetGridX != null && placement.targetGridY != null
    ? { gridX: placement.targetGridX, gridY: placement.targetGridY } : null;
  const previewCell = task && task.status !== "ready" ? (placement?.mode === "child" ? null : taskCell) : validCell || null;
  const chooseTile = (id: string) => {
    if (tile?.id === id) return;
    setDirection(null); setTileId(id); setSceneId(""); setCell(null); setMessage(""); setWish(""); setCustomize(false);
  };
  const move = (id: string, x: number, y: number, elevation?: number) => {
    try {
      const current = props.tiles.find(item => item.id === id);
      // The 3D controller has already snapped the edited axis; preserve the others.
      props.onTiles(moveCreationTile(props.tiles, id, x, y, elevation ?? current?.creatorLayout?.elevation ?? 0, false));
      setCell(null); setMessage("");
    } catch (error) { setMessage((error as Error).message); }
  };
  const run = async (action: () => Promise<unknown>, success: string) => {
    if (disabled) return;
    setWorking(true); setMessage("正在处理");
    try { await action(); setMessage(success); }
    catch (error) { setMessage((error as Error).message || "未完成，请重试。"); }
    finally { setWorking(false); }
  };
  const place = (id: string, targetTileId = tile?.id) => {
    const targetScenes = creationRegionScenes(props.tiles.find(item => item.id === targetTileId), props.scenes);
    const destination = targetTileId === tile?.id ? scene : targetScenes.find(item => creationSceneExits(item) >= 2) || targetScenes[0];
    if (!destination || !id) return;
    setCharacterId(id); chooseTile(targetTileId!); setSceneId(destination.id);
    if (props.onPlaceCharacter) void run(() => props.onPlaceCharacter!(id, destination.id), `已放置到${destination.title}`);
  };
  const expand = async (retry = false) => {
    if (disabled || submitting.current || !tile) return;
    const child = retry ? placement?.mode === "child" : Boolean(direction);
    const nextCell = retry ? taskCell : child ? {gridX:0,gridY:0} : validCell;
    const nextSource = retry ? props.scenes[task!.sourceSceneId] : source;
    if (!nextCell || !nextSource) return;
    if (!child && !targets.some(item => item.gridX === nextCell.gridX && item.gridY === nextCell.gridY)) {
      setMessage("这个落点已被占用，请重新选择空位。"); return;
    }
    submitting.current = true; setWorking(true); setMessage("");
    try {
      const idea = retry ? task!.mapExpansion!.wish : wish.trim() || `${tile.name}的新区域`;
      const options = creationRegionRequest(tile, nextSource, nextCell, idea, size).runtimeRegionOptions!;
      options.reviewMode = empty ? "empty" : "joint";
      if (direction) options.mapPlacement = { mode:"child", sourceTileId:tile.id, sourceMapSpaceId:spaceId, portalDirection:direction };
      await props.onGenerate(tile, nextSource, nextCell, idea,
        retry ? task!.mapExpansion?.options?.size || 3 : size, retry ? task!.mapExpansion?.options : options);
      setCell(null); setDirection(null); setCustomize(false);
    } catch (error) { setMessage((error as Error).message || "未能开始开拓，请重试。"); }
    finally { submitting.current = false; setWorking(false); }
  };
  const input = "wg-build-input";
  const icon = "wg-build-icon";
  const scenePicker = (label: string, expansion = false) => <select aria-label={label} value={expansion ? source?.id || "" : scene?.id || ""}
    disabled={disabled} onChange={event => setSceneId(event.target.value)} className={input}>
    {expansion && !source && <option value="">没有空余出口</option>}
    {scenes.map(item => <option key={item.id} value={item.id}
      disabled={expansion && (creationSceneExits(item) >= 4 || !creationSceneImage(item))}>{item.title}</option>)}
  </select>;
  return <div className="wg-world-build" data-testid="world-creation-panel" data-tool={tool}>
      <LayeredIllustratedMapView tiles={props.tiles} mapSpaces={props.mapSpaces} mapPortals={props.mapPortals}
        currentSceneId={props.currentSceneId} initialFocusRegionId={initialRegion.current}
        activeMapSpaceId={spaceId}
        creation={{
          tileId: tile?.id || "", tiles: props.tiles, snap, disabled, tool, targets,
          selectedCell: previewCell, previewStatus: task?.status,
          onSelectCell: (gridX, gridY) => { setDirection(null); setCell({ gridX, gridY }); if (task) setDismissedTaskId(task.id); setMessage(""); },
          onSelectTile: chooseTile, onMoveTile: move, onDropCharacter: place, onError: setMessage,
        }} />
    <div className="wg-build-location">
      <span>{tile?.name || "世界地图"}</span>
      {scene && <button className={icon} title={`预览${scene.title}`} aria-label={`预览${scene.title}`}
        disabled={disabled} onClick={() => props.onVisitScene(scene.id)}><ArrowRight size={18} /></button>}
    </div>
    {message && <div role="status" className="wg-build-message">{message}
      <button className={icon} aria-label="关闭消息" title="关闭消息" onClick={() => setMessage("")}><X size={14} /></button>
    </div>}
    {tool === "explore" && <div className="wg-build-action">
      {task ? <div className="wg-build-task" role="status" data-status={task.status}>
        <div className="wg-build-row">
          {task.status === "generating" && <LoaderCircle size={18} className="animate-spin" />}
          <strong>{task.status === "generating" ? "正在开拓" : task.status === "failed" ? "开拓未完成" : task.label}</strong>
          {task.status !== "generating" && <button className={icon} title="收起" aria-label="收起开拓结果"
            onClick={() => setDismissedTaskId(task.id)}><X size={16} /></button>}
        </div>
        <p>{task.message}</p>
        {task.status === "failed" && <button className="wg-build-primary" disabled={disabled}
          onClick={() => void expand(true)}><RotateCcw size={16} />重试开拓</button>}
        {task.status === "ready" && task.targetSceneId && props.scenes[task.targetSceneId] &&
          <button className="wg-build-primary" disabled={disabled}
            onClick={() => props.onVisitScene(task.targetSceneId!)}><ArrowRight size={16} />预览新区域</button>}
      </div> : validCell || direction ? <form onSubmit={event => { event.preventDefault(); void expand(); }}>
        <div className="wg-build-row"><span>{source ? `从${source.title}出发` : "暂无可用的场景画面或空余出口"}</span>
          <button type="button" className={icon} title="指定区域想法与起点" aria-label="指定区域想法与起点"
            aria-expanded={customize} disabled={disabled} onClick={() => setCustomize(!customize)}><Pencil size={16} /></button>
          <button type="button" className={icon} title="取消落点" aria-label="取消落点"
            disabled={disabled} onClick={() => { setDirection(null); setCell(null); }}><X size={16} /></button>
        </div>
        <div className="wg-build-customize">
          <input aria-label="新区域的想法" placeholder="这里有什么？例如：夜间集市，有烤鳗摊、茶馆和沿河小路" maxLength={700} value={wish}
            disabled={disabled} onChange={event => setWish(event.target.value)} className={input} />
          <label>地点数量 <select aria-label="新区地点数量" className={input} value={size} disabled={disabled}
            onChange={event => setSize(Number(event.target.value) as 3 | 5 | 7)}>
            <option value={3}>3 个 · 小片区</option><option value={5}>5 个 · 街区</option><option value={7}>7 个 · 大片区</option>
          </select></label>
          {direction && <label>区域位置 <select aria-label="区域位置" className={input} value={direction} disabled={disabled} onChange={e => setDirection(e.target.value as typeof direction)}>
            <option value="inward">内部</option><option value="up">上层</option><option value="down">下层</option><option value="special">独立空间</option>
          </select></label>}
          <label><input type="checkbox" checked={empty} disabled={disabled} onChange={e => setEmpty(e.target.checked)} /> 只扩空景，不安排人物</label>
          {customize && scenePicker("开拓起点", true)}
        </div>
        <button type="submit" disabled={!source || disabled} className="wg-build-primary">
          {working ? <LoaderCircle size={17} className="animate-spin" /> : <Compass size={17} />}{empty ? "规划区域" : "规划区域与人物"}</button>
      </form> : null}
    </div>}
    {tool === "characters" && props.onNewCharacter && <div className="wg-build-characters">
      <div className="wg-build-row">
      <button type="button" title="创建人物" aria-label="创建人物" className={icon} disabled={disabled} onClick={props.onNewCharacter}><UserPlus size={16} /></button>
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
        {Object.values(props.characters).map(character => {
          const reference = character.artProfile?.references?.find(item => item.id === character.artProfile?.selectedReferenceId) || character.artProfile?.references?.[0];
          return <button key={character.id} type="button" draggable={!disabled} disabled={disabled} aria-pressed={characterId === character.id}
            onDragStart={event => event.dataTransfer.setData("application/world-character", character.id)}
            onClick={() => setCharacterId(character.id)}
            className="wg-build-character">
            {reference?.image && <img src={reference.cutoutImage || reference.image} alt="" className="h-8 w-8 object-contain" draggable={false} />}
            {character.name}
          </button>;
        })}
      </div>
      </div>
      {characterId && <>
        <div className="wg-build-row">
        {scenePicker("人物落点")}
        <button title="编辑人物" aria-label="编辑人物" className={icon} disabled={disabled} onClick={() => props.onEditCharacter?.(characterId)}><Pencil size={15} /></button>
        <button title="生成人物外观" aria-label="生成人物外观" className={icon} disabled={disabled}
          onClick={() => void run(() => props.onCharacterImage!(characterId), "人物外观已更新")}><ImagePlus size={15} /></button>
        <button disabled={disabled || !scene} onClick={() => place(characterId)}
          className="wg-build-primary">放置人物</button>
        </div>
      </>}
    </div>}
    <div className="wg-build-tools" role="group" aria-label="世界工具">
      {([{ id: "explore", label: "开拓", Icon: Compass }, { id: "arrange", label: "摆放", Icon: Move3D },
        { id: "characters", label: "人物", Icon: Users }] as const).filter(item => item.id !== "characters" || props.onNewCharacter).map(({ id, label, Icon }) =>
        <button key={id} type="button" aria-pressed={tool === id} title={label} disabled={disabled}
          onClick={() => { setTool(id); setMessage(""); }}><Icon size={20} /><span>{label}</span></button>)}
      {tool === "arrange" && <button type="button" title="吸附地块" aria-label="吸附地块" aria-pressed={snap} disabled={disabled}
        onClick={() => setSnap(!snap)}><Magnet size={20} /></button>}
    </div>
    {tool === "explore" && !validCell && !direction && !task && !disabled && <div className="wg-build-action"><div className="wg-build-task">
      <span className="text-sm">点击地图上的「＋」添加相邻区域。</span><button disabled={disabled || !tile} className="wg-build-primary" onClick={() => setDirection("inward")}>添加内部或其他层</button></div></div>}
    {tool === "arrange" && <div className="wg-build-action"><p className="rounded-lg bg-black/70 px-4 py-3 text-sm">拖动地块调整地图布局；已有道路与出入口保持原样。</p></div>}
  </div>;
}
