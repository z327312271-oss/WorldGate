import React from "react";
import { indexRegionScenes } from "./sceneIndex";
import { StudioBatchSceneSelection } from "./StudioBatchSceneSelection";
import { Check, Download, MapPin, RefreshCcw, UserRound } from "lucide-react";
import type {
  StudioCharacter,
  StudioCharacterBatchControls,
  StudioRegion,
  StudioScene,
} from "./studioTypes";

const dot: Record<StudioRegion["status"], string> = {
  white: "bg-white/30", text: "bg-border-gold", drawing: "bg-sky-300 animate-pulse", drawn: "bg-emerald-300",
};

function RosterPortrait({ imageUrl }: { imageUrl?: string }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { setFailed(false); }, [imageUrl]);
  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        loading="lazy"
        decoding="async"
        alt=""
        onError={() => setFailed(true)}
        className="h-14 w-10 shrink-0 rounded object-cover object-top"
      />
    );
  }
  return (
    <span className="flex h-14 w-10 shrink-0 items-center justify-center rounded border border-white/10 bg-white/5 text-white/35">
      <UserRound size={18} />
    </span>
  );
}

export function StudioRoster({
  regions,
  scenes,
  characters,
  selectedRegionId,
  selectedSceneId,
  onSelectRegion,
  onSelectScene,
  onEditCharacter,
  characterBatch,
}: {
  regions: StudioRegion[];
  scenes: StudioScene[];
  characters: StudioCharacter[];
  selectedRegionId: string;
  selectedSceneId: string;
  onSelectRegion: (id: string) => void;
  onSelectScene: (id: string) => void;
  onEditCharacter: (id: string) => void;
  characterBatch?: StudioCharacterBatchControls;
}) {
  const [importOpen, setImportOpen] = React.useState(false);
  const [importQuery, setImportQuery] = React.useState("");
  const [selectedImportKeys, setSelectedImportKeys] = React.useState<Set<string>>(() => new Set());
  const [packMode, setPackMode] = React.useState<"smart_pack" | "all_assigned">("smart_pack");
  const scenesByRegion = React.useMemo(() => indexRegionScenes(scenes), [scenes]);
  const planKey = JSON.stringify([packMode, characterBatch?.scenePlans.map(p =>
    [p.locationId, p.alreadyPainted, p.isCoreOrPacked, p.allDesignsConfirmed])]);

  const filteredReusable = React.useMemo(() => {
    const items = characterBatch?.reusableCharacters || [];
    const q = importQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.profile.name.toLowerCase().includes(q) ||
        item.sourceScenarioTitle.toLowerCase().includes(q) ||
        String(item.profile.role || "").toLowerCase().includes(q),
    );
  }, [characterBatch?.reusableCharacters, importQuery]);

  const toggleImportKey = (key: string) => {
    setSelectedImportKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#07080a] px-6 py-5" data-testid="studio-roster">
      <section>
        <h4 className="mb-3 text-xs font-medium text-white/55">区域与场景（{regions.length} 区 · {scenes.length} 景）</h4>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {regions.map(region => <div key={region.id}
            className={`rounded-lg border p-3 transition ${region.id === selectedRegionId ? "border-border-gold/70 bg-[#11141a]" : "border-white/10 bg-[#0b0d11]"}`}>
            <button type="button" onClick={() => onSelectRegion(region.id)} className="flex w-full items-center gap-2 text-left">
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot[region.status]}`} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-white/90">{region.name}</span>
              <span className="text-[11px] text-white/40">{region.layerName}</span>
            </button>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {scenesByRegion.get(region.id)?.map(scene => <button key={scene.id} type="button"
                onClick={() => onSelectScene(scene.id)}
                className={`rounded border px-2 py-0.5 text-[11px] ${scene.id === selectedSceneId ? "border-border-gold text-border-gold"
                  : scene.imageUrl ? "border-emerald-400/35 text-white/80" : scene.briefReady ? "border-white/20 text-white/70" : "border-white/10 text-white/40"}`}>{scene.name}</button>)}
            </div>
          </div>)}
        </div>
      </section>

      <section className="mt-8" data-testid="studio-roster-characters"
        style={{ contentVisibility: "auto", containIntrinsicSize: "auto 900px" }}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-medium text-white/55">人物（{characters.length}）</h4>
          {characterBatch && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => onEditCharacter("__new__")} disabled={characterBatch.busy}
                className="h-7 rounded-md border border-white/15 px-2.5 text-xs text-white/80 hover:text-border-gold disabled:opacity-40"
                data-testid="studio-new-character">＋ 新建人物</button>
              {characterBatch.reusableCharacters.length > 0 && (
                <button
                  type="button"
                  onClick={() => setImportOpen((v) => !v)}
                  disabled={characterBatch.busy}
                  data-testid="studio-batch-import-toggle"
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition disabled:opacity-40 ${
                    importOpen
                      ? "border-border-gold/60 bg-border-gold/16 text-border-gold"
                      : "border-white/12 bg-[#11141a] text-white/80 hover:border-border-gold/45 hover:text-border-gold"
                  }`}
                >
                  <Download size={13} />
                  <span>从已有世界导入</span>
                </button>
              )}
              {characters.length > 0 && (
                <button
                  type="button"
                  onClick={characterBatch.onPlanLocations}
                  disabled={characterBatch.busy}
                  data-testid="studio-batch-plan-locations"
                  title="从每位角色自身视角查看全图，安排真实活动地点与主要归处（RULES C3）"
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border-gold/40 bg-border-gold/12 px-2.5 text-xs font-medium text-border-gold transition hover:border-border-gold/65 hover:bg-border-gold/20 disabled:opacity-40"
                >
                  {characterBatch.activeTask === "plan" ? (
                    <RefreshCcw size={13} className="animate-spin" />
                  ) : (
                    <MapPin size={13} />
                  )}
                  <span>{characterBatch.activeTask === "plan" ? "正在排去处…" : "角色视角排去处"}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {characterBatch && (characterBatch.statusMessage || characterBatch.errorMessage) && (
          <div className="mb-3 space-y-1.5">
            {characterBatch.statusMessage && (
              <div
                data-testid="studio-batch-status"
                className="rounded-md border border-border-gold/25 bg-border-gold/[0.06] px-3 py-2 text-xs text-border-gold/90"
              >
                {characterBatch.statusMessage}
                {characterBatch.progress
                  ? ` (${characterBatch.progress.completed}/${characterBatch.progress.total})`
                  : ""}
              </div>
            )}
            {characterBatch.errorMessage && (
              <div
                role="alert"
                data-testid="studio-batch-error"
                className="rounded-md border border-red-400/35 bg-red-950/35 px-3 py-2 text-xs text-red-200"
              >
                {characterBatch.errorMessage}
              </div>
            )}
          </div>
        )}

        {characterBatch && importOpen && (
          <div
            data-testid="studio-batch-import-tray"
            className="mb-4 rounded-lg border border-border-gold/30 bg-[#0d1016] p-3.5"
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <input
                type="search"
                value={importQuery}
                onChange={(e) => setImportQuery(e.target.value)}
                placeholder="筛选角色名或来源世界…"
                data-testid="studio-batch-import-search"
                className="h-7 w-56 rounded-md border border-white/12 bg-[#07080a] px-2.5 text-xs text-white/90 outline-none focus:border-border-gold/55"
              />
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-white/45">
                  保留原立绘与表情差分（0 额外立绘生图）
                </span>
                <button
                  type="button"
                  disabled={selectedImportKeys.size === 0 || characterBatch.busy}
                  data-testid="studio-batch-import-confirm"
                  onClick={() => {
                    characterBatch.onImportCharacters(Array.from(selectedImportKeys));
                    setSelectedImportKeys(new Set());
                    setImportOpen(false);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-[#e8c77a] px-3 text-xs font-semibold text-[#14110b] transition hover:bg-[#f2d58b] disabled:opacity-40"
                >
                  <Check size={13} />
                  <span>导入已选 ({selectedImportKeys.size})</span>
                </button>
              </div>
            </div>
            <div className="grid max-h-60 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredReusable.map((item) => {
                const picked = selectedImportKeys.has(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={item.alreadyInCurrentWorld}
                    onClick={() => toggleImportKey(item.key)}
                    data-testid={`studio-reusable-char-${item.profile.name}`}
                    className={`flex items-center gap-2.5 rounded-md border p-2 text-left transition ${
                      item.alreadyInCurrentWorld
                        ? "cursor-default border-white/6 bg-white/[0.02] opacity-45"
                        : picked
                          ? "border-border-gold bg-border-gold/14"
                          : "border-white/10 bg-[#11141a] hover:border-border-gold/40"
                    }`}
                  >
                    <RosterPortrait imageUrl={item.previewImageUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-white/92">
                          {item.profile.name}
                        </span>
                        {item.alreadyInCurrentWorld && (
                          <span className="shrink-0 rounded bg-white/10 px-1 py-0.5 text-[10px] text-white/60">
                            已在世界
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-white/45">
                        {item.sourceScenarioTitle}
                        {item.variantCount > 0 ? ` · ${item.variantCount} 差分` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
              {!filteredReusable.length && (
                <p className="col-span-full py-4 text-center text-xs text-white/40">
                  没有匹配的可复用角色。
                </p>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {characters.map(character => <button key={character.id} type="button" onClick={() => onEditCharacter(character.id)}
            className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#0b0d11] p-2 text-left transition hover:border-border-gold/45 hover:bg-[#11141a]">
            <RosterPortrait imageUrl={character.imageUrl} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-white/90">{character.name}</span>
              <span className="block truncate text-[11px] text-white/40">{character.locationNames.join("、") || character.role || "未安排去处"}</span>
              <span className="mt-1 flex flex-wrap gap-1">
                {character.designConfirmed && (
                  <span className="rounded bg-emerald-400/12 px-1.5 py-0.5 text-[10px] text-emerald-200/85">可入景</span>
                )}
              </span>
            </span>
          </button>)}
          {!characters.length && <p className="text-xs text-white/40">还没有人物。可点右上「从已有世界导入」快速载入已有角色。</p>}
        </div>

        {characterBatch && characterBatch.scenePlans.length > 0 && (
          <StudioBatchSceneSelection key={planKey} characterBatch={characterBatch}
            packMode={packMode} setPackMode={setPackMode} />
        )}
      </section>
    </div>
  );
}
