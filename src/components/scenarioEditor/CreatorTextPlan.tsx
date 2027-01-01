import React from "react";
import { ArrowRight, Check, CircleDashed, Ellipsis, Map, MapPin, MousePointer2, Pencil, Users } from "lucide-react";
import type { Scenario, ScenarioCharacterCoreScheduleEntry } from "../../types/game";
import { isCompleteCharacterDossier } from "../../lib/characterDossiers";

export type CreatorTextProgress = { label: string; detail: string; ready: boolean };

function Text({ value }: { value?: string }) {
  return <p className="whitespace-pre-wrap break-words text-sm leading-7 text-neutral-200 [overflow-wrap:anywhere]">
    {value || <span className="text-neutral-500">尚未生成</span>}
  </p>;
}

function Field({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return <div className="py-2"><h4 className="mb-1 text-xs text-neutral-400">{label}</h4><Text value={value} /></div>;
}

function Schedule({ entries, name }: {
  entries?: ScenarioCharacterCoreScheduleEntry[];
  name: (id: string) => string;
}) {
  const time = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  return entries?.length ? <ul className="my-2 space-y-1 text-sm leading-6 text-neutral-300">
    {entries.map(entry => <li key={entry.id}>
      {entry.kind === "gravity" ? "偏好" : "固定"} · {time(entry.startMinute)}–{time(entry.endMinute)} · {name(entry.locationId)} · {entry.activity}
    </li>)}
  </ul> : null;
}

// Read the original card; editing delegates to the existing object editors.
export function CreatorTextPlan({ scenario, progress, map, onPreview, busy = false, onSceneEdit, onCharacterEdit }: {
  scenario: Scenario;
  progress: CreatorTextProgress[];
  map: React.ReactNode;
  onPreview: (image: string, title: string) => void;
  busy?: boolean;
  onSceneEdit?: (id: string) => void;
  onCharacterEdit?: (id: string) => void;
}) {
  const id = React.useId();
  const [section, setSection] = React.useState("regions");
  const [sceneRegion, setSceneRegion] = React.useState("");
  const [focusedEntry, setFocusedEntry] = React.useState<{ kind: "scene" | "person"; id: string } | null>(null);
  const root = React.useRef<HTMLElement>(null);
  const more = React.useRef<HTMLDetailsElement>(null);
  React.useEffect(() => {
    root.current?.querySelector<HTMLElement>(`[data-section="${section}"]`)?.focus();
  }, [section]);
  React.useEffect(() => {
    if (!focusedEntry) return;
    const entry = document.getElementById(`${id}-${focusedEntry.kind}-${encodeURIComponent(focusedEntry.id)}`) as HTMLDetailsElement | null;
    if (!entry) return;
    entry.open = true;
    const summary = entry.querySelector("summary");
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView({ block: "start" });
  }, [focusedEntry, id]);
  const selectSection = (key: string) => {
    setSection(key);
    if (more.current) more.current.open = false;
    root.current?.parentElement?.scrollTo({ top: 0 });
  };
  const brief = scenario.creativeBrief;
  const locations = scenario.presetLocations || [];
  const regions = scenario.mapRegions || [];
  const roster = brief?.characterRoster || [];
  const profiles = scenario.characterProfiles || [];
  const locationName = (key: string) => locations.find(item => item.id === key)?.name || `失效地点：${key}`;
  const regionName = (key: string) => regions.find(item => item.id === key)?.name || key;
  const people = [...roster, ...profiles.filter(profile =>
    !roster.some(entry => entry.id === profile.id || entry.name.trim().toLocaleLowerCase() === profile.name.trim().toLocaleLowerCase()),
  ).map(profile => ({ id: profile.id, name: profile.name, role: profile.role }))];
  const personLocationIds = (personId: string) => {
    const entry = roster.find(person => person.id === personId);
    return [...new Set([entry?.primaryLocationId, ...(entry?.frequentLocationIds || [])].filter((key): key is string => Boolean(key)))];
  };
  const visitScene = (sceneId: string) => {
    const scene = locations.find(item => item.id === sceneId);
    if (!scene) return;
    setSceneRegion(regions.some(region => region.id === scene.regionId) ? scene.regionId! : "__unassigned");
    selectSection("scenes");
    setFocusedEntry({ kind: "scene", id: scene.id });
  };
  const visitPerson = (personId: string) => {
    selectSection("people");
    setFocusedEntry({ kind: "person", id: personId });
  };
  const objectLink = "inline-flex min-h-9 items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.03] px-2.5 py-1 text-xs text-emerald-200 hover:border-emerald-200/50 hover:bg-emerald-300/10 focus-visible:outline-sky-300 disabled:opacity-40";
  const sections = [
    { key: "regions", label: "区域", count: regions.length, Icon: Map },
    { key: "scenes", label: "场景", count: locations.length, Icon: MapPin },
    { key: "people", label: "人物", count: people.length, Icon: Users },
  ];
  const secondarySections = [["overview", "世界概览与规则"], ["style", "画风与实例"], ["progress", "生成完成情况"]] as const;
  const sectionClass = "px-4 py-4 sm:px-6";
  const regionOptions = [...regions, ...(locations.some(location => !regions.some(region => region.id === location.regionId))
    ? [{ id: "", name: "未分配区域", description: "" }] : [])];
  return <article ref={root} data-testid="creator-text-plan" className="min-w-0">
    <div className="sticky top-0 z-20 flex items-center border-b border-white/10 bg-[#101112] px-3 sm:px-5">
      <nav aria-label="世界内容" className="min-w-0 flex-1">
        <div role="tablist" aria-label="文字内容" className="flex">
          {sections.map(({ key, label, count, Icon }, index) => <button key={key} type="button" role="tab"
            id={`${id}-tab-${key}`} aria-controls={`${id}-${key}`} aria-selected={section === key}
            tabIndex={section === key || !sections.some(item => item.key === section) && index === 0 ? 0 : -1}
            onClick={() => selectSection(key)}
            onKeyDown={event => {
              const next = event.key === "ArrowRight" ? (index + 1) % sections.length
                : event.key === "ArrowLeft" ? (index + sections.length - 1) % sections.length
                  : event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault();
              selectSection(sections[next].key);
              document.getElementById(`${id}-tab-${sections[next].key}`)?.focus();
            }}
            className={`flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 px-1 text-sm focus-visible:outline-sky-300 sm:flex-none sm:px-5 ${section === key ? "border-emerald-300 text-emerald-200" : "border-transparent text-neutral-400 hover:text-white"}`}>
            <Icon size={15} aria-hidden="true" className="hidden shrink-0 sm:block" />
            {label}<span className="text-xs tabular-nums text-neutral-400">{count}</span>
          </button>)}
        </div>
      </nav>
      <details ref={more} className="relative ml-2 shrink-0"
        onKeyDown={event => {
          if (event.key === "Escape") {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}>
        <summary aria-label="更多内容" title="更多内容"
          className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded text-neutral-400 hover:bg-white/10 hover:text-white focus-visible:outline-sky-300 [&::-webkit-details-marker]:hidden">
          <Ellipsis size={19} aria-hidden="true" />
        </summary>
        <nav aria-label="补充内容" className="absolute right-0 top-full z-30 mt-1 w-44 rounded border border-white/15 bg-[#1b1d1e] p-1 shadow-xl">
          {secondarySections.map(([key, label]) => <button type="button" key={key}
            aria-current={section === key ? "page" : undefined}
            onClick={() => selectSection(key)}
            className="block min-h-10 w-full rounded px-3 text-left text-sm text-neutral-200 hover:bg-white/10 focus-visible:outline-sky-300">
            {label}
          </button>)}
        </nav>
      </details>
    </div>
    <section hidden={section !== "progress"} data-section="progress" tabIndex={-1} aria-label="文字规划完成情况" className={sectionClass}>
      <h3 className="mb-4 text-base font-medium">生成完成情况</h3>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
        {progress.map(item => <div key={item.label} className="flex min-w-0 items-start gap-2 text-xs leading-5">
          {item.ready ? <Check size={15} className="mt-0.5 shrink-0 text-emerald-300" />
            : <CircleDashed size={15} className="mt-0.5 shrink-0 text-amber-200" />}
          <div className="min-w-0"><dt className="text-neutral-200">{item.label}</dt>
            <dd className="break-words text-neutral-400">{item.detail}</dd></div>
        </div>)}
      </dl>
    </section>
    <section hidden={section !== "overview"} data-section="overview" tabIndex={-1} className={sectionClass}>
      <h3 className="mb-4 text-base font-medium">世界概览</h3>
      <Field label="最初的想法" value={brief?.wish} />
      <div data-testid="creator-original-overview" className="my-4"><Text value={brief?.planText} /></div>
      <Field label="世界介绍" value={scenario.description} />
      <Field label="玩家身份" value={scenario.playerIdentity} />
      <Field label="起始地点" value={scenario.startingLocation} />
      <Field label="空间与地图层级" value={brief?.worldSpaceStructure} />
      <Field label="人物构成" value={brief?.worldCharacterStructure} />
      <details className="mt-3 border-t border-white/10 pt-3">
        <summary className="cursor-pointer text-sm text-neutral-300">世界规则与补充设定</summary>
        <Field label="世界规则" value={scenario.systemPrompt} />
        <Field label="主要目标" value={scenario.mainObjective} />
        <Field label="经济设定" value={scenario.economyGuide} />
        <Field label="场景设计要求" value={scenario.locationDesignGuide} />
        {brief?.gameplayLoops?.map(loop => <div key={loop.id}>
          <h4 className="mt-3 text-sm text-neutral-200">{loop.title}</h4>
          <Field label="行动" value={loop.coreAction} /><Field label="推进" value={loop.progress} />
          <Field label="反馈" value={loop.feedback} /><Field label="动机" value={loop.motivation} />
        </div>)}
      </details>
    </section>
    <section hidden={section !== "style"} data-section="style" tabIndex={-1} className={sectionClass}>
      <h3 className="mb-4 text-base font-medium">画风与实例</h3>
      <div className="grid gap-6 lg:grid-cols-3">
        {[
          { title: "场景画风", text: scenario.imagePrompt, image: brief?.sceneStyleReferenceImage?.image },
          { title: "人物画风", text: scenario.characterArtStyle?.prompt, image: brief?.characterStyleReferenceImage?.image },
          { title: "大地图画风", text: scenario.illustratedMapArtGuide, image: scenario.illustratedMapArtReferenceImage },
        ].map(style => <div key={style.title} className="min-w-0">
          <h4 className="mb-2 text-sm text-neutral-300">{style.title}</h4>
          {style.image ? <button type="button" onClick={() => onPreview(style.image!, style.title)}
            aria-label={`放大${style.title}实例`} className="mb-3 block aspect-video w-full bg-black/20 focus-visible:outline-sky-300">
            <img src={style.image} alt={`${style.title}实例`} loading="lazy" className="h-full w-full object-contain" />
          </button> : <p className="mb-3 border-l-2 border-white/15 pl-2 text-xs text-neutral-500">
            {style.title === "大地图画风" ? "未设置参考图" : "画风实例尚未生成"}
          </p>}
          <Text value={style.text} />
        </div>)}
      </div>
    </section>
    <section hidden={section !== "regions"} id={`${id}-regions`} role="tabpanel" aria-labelledby={`${id}-tab-regions`} className={sectionClass}>
      {regions.length > 0 && <div className="mb-3 flex items-start gap-2 text-xs leading-5 text-neutral-300">
        <MousePointer2 size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#d6bd82]" />
        <p>点地图选一个区域，再点里面的场景，就能查看和修改。</p>
      </div>}
      {regions.length > 0 && section === "regions" && <div className="relative isolate mb-4 h-[min(540px,60dvh)] min-h-80 min-w-0 overflow-hidden rounded-lg border border-white/10 [&>*]:h-full [&>*]:min-w-0" data-testid="creator-plan-map">{map}</div>}
      {!regionOptions.length && <Text />}
      {regionOptions.map(region => {
        const scenes = locations.filter(location => region.id ? location.regionId === region.id
          : !regions.some(item => item.id === location.regionId));
        return <details key={region.id} className="border-t border-white/10 py-3">
          <summary className="cursor-pointer break-words text-sm font-medium">{region.name} <span className="ml-2 text-xs font-normal text-neutral-400">{scenes.length} 场景</span></summary>
          <Field label="区域说明" value={region.description} />
          <Field label="相邻区域" value={region.connectedRegionIds?.map(regionName).join("、")} />
          <Field label="所属空间" value={scenario.mapSpaces?.find(space => space.id === region.mapSpaceId)?.name} />
          <button type="button" onClick={() => { setSceneRegion(region.id || "__unassigned"); selectSection("scenes"); }}
            className="my-2 inline-flex items-center gap-2 text-sm text-sky-200 hover:underline focus-visible:outline-sky-300">
            <MapPin size={15} aria-hidden="true" />查看 {scenes.length} 个场景
          </button>
          <div className="flex flex-wrap gap-2" aria-label={`${region.name}的人物`}>
            {people.filter(person => personLocationIds(person.id).some(key => scenes.some(scene => scene.id === key))).map(person =>
              <button type="button" key={person.id} onClick={() => visitPerson(person.id)} className={objectLink}>
                <Users size={13} aria-hidden="true" />{person.name}
              </button>)}
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-neutral-400">区域设计细节</summary>
            <Field label="区域画面" value={region.visualGuide} />
            <Field label="场景职能" value={region.sceneFunctions?.join("、")} />
          </details>
        </details>;
      })}
    </section>
    <section hidden={section !== "scenes"} id={`${id}-scenes`} role="tabpanel" aria-labelledby={`${id}-tab-scenes`} className={sectionClass}>
      <p className="mb-3 text-xs leading-5 text-neutral-400">点开一个场景；沿着相邻地点继续看，也可以找到在这里活动的人。</p>
      <label className="mb-4 flex items-center gap-3 text-xs text-neutral-400">
        所属区域
        <select aria-label="场景所属区域" value={sceneRegion} onChange={event => setSceneRegion(event.target.value)}
          className="h-9 min-w-0 max-w-full flex-1 rounded border border-white/15 bg-[#1b1d1e] px-2 text-sm text-neutral-200 sm:max-w-72">
          <option value="">全部区域</option>
          {regionOptions.map(region => <option key={region.id} value={region.id || "__unassigned"}>{region.name}</option>)}
        </select>
      </label>
      {!locations.length && <Text />}
      {locations.filter(scene => !sceneRegion || (sceneRegion === "__unassigned"
        ? !regions.some(region => region.id === scene.regionId) : scene.regionId === sceneRegion)).map(scene => {
            const neighbors = [...new Set([...(scene.connections || []), ...(scenario.mapPortals || []).flatMap(portal =>
              portal.sourceLocationId === scene.id ? [portal.targetLocationId] : portal.targetLocationId === scene.id ? [portal.sourceLocationId] : [])])];
            const residents = people.filter(person => personLocationIds(person.id).includes(scene.id));
            return <details key={scene.id} id={`${id}-scene-${encodeURIComponent(scene.id)}`}
              className={`rounded-md border-t px-2 py-3 ${focusedEntry?.kind === "scene" && focusedEntry.id === scene.id ? "border-[#d6bd82]/40 bg-[#d6bd82]/[0.04]" : "border-white/10"}`}>
              <summary className="scroll-mt-16 cursor-pointer break-words text-sm focus-visible:outline-sky-300">{scene.name}
                <span className="ml-2 text-xs text-neutral-500">{regionName(scene.regionId || "")}</span>
              </summary>
              {onSceneEdit && <button type="button" disabled={busy} onClick={() => onSceneEdit(scene.id)}
                aria-label={`修改场景：${scene.name}`} className={`${objectLink} my-3`}>
                <Pencil size={13} aria-hidden="true" />修改这个场景
              </button>}
              <Field label="场景描述" value={scene.description} />
              <div className="py-2">
                <h4 className="mb-2 text-xs text-neutral-400">从这里可以去</h4>
                <div className="flex flex-wrap gap-2">
                  {neighbors.map(key => <button type="button" key={key} onClick={() => visitScene(key)}
                    disabled={!locations.some(location => location.id === key)} className={objectLink}
                    aria-label={`查看相邻场景：${locationName(key)}`}>
                    <ArrowRight size={13} aria-hidden="true" />{locationName(key)}
                  </button>)}
                  {!neighbors.length && <span className="text-xs text-neutral-500">连接尚未生成</span>}
                </div>
              </div>
              {residents.length > 0 && <div className="py-2">
                <h4 className="mb-2 text-xs text-neutral-400">会在这里活动的人</h4>
                <div className="flex flex-wrap gap-2">{residents.map(person => <button type="button" key={person.id}
                  onClick={() => visitPerson(person.id)} className={objectLink} aria-label={`查看人物：${person.name}`}>
                  <Users size={13} aria-hidden="true" />{person.name}
                </button>)}</div>
              </div>}
              <Field label="互动内容" value={scene.interactionFocus} />
              <Field label="通行说明" value={scene.navigationHint} />
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-neutral-400">作画说明与画面细节</summary>
                <Field label="作画说明" value={scene.imagePromptHint} />
              {scene.visualFacts && <Field label="画面事实" value={[
                scene.visualFacts.spaceType, scene.visualFacts.viewpoint, scene.visualFacts.viewFocus,
                ...(scene.visualFacts.visibleStructure || []), ...(scene.visualFacts.visibleObjects || []), scene.visualFacts.visibleContinuation,
              ].filter(Boolean).join("\n")} />}
              </details>
            </details>;
      })}
    </section>
    <section hidden={section !== "people"} id={`${id}-people`} role="tabpanel" aria-labelledby={`${id}-tab-people`} className={sectionClass}>
      {people.length > 0 && <p className="mb-3 text-xs leading-5 text-neutral-400">点开人物看档案，点活动地点回到场景。想改谁，就在谁的档案里修改。</p>}
      {!people.length && <Text />}
      {people.map(person => {
        const profile = profiles.find(item => item.id === person.id)
          || profiles.find(item => item.name.trim().toLocaleLowerCase() === person.name.trim().toLocaleLowerCase());
        const entry = roster.find(item => item.id === person.id);
        const draft = brief?.characterTextDraft?.locationDraft?.characters.find(item => item.characterId === person.id);
        const assigned = [...new Set([entry?.primaryLocationId, ...(entry?.frequentLocationIds || [])].filter((key): key is string => Boolean(key)))];
        return <details key={person.id} id={`${id}-person-${encodeURIComponent(person.id)}`}
          className={`rounded-md border-t px-2 py-3 ${focusedEntry?.kind === "person" && focusedEntry.id === person.id ? "border-[#d6bd82]/40 bg-[#d6bd82]/[0.04]" : "border-white/10"}`}>
          <summary className="scroll-mt-16 cursor-pointer break-words text-sm font-medium focus-visible:outline-sky-300">
            {person.name} <span className="ml-2 text-xs font-normal text-neutral-400">
              {profile && isCompleteCharacterDossier(profile) ? "档案完整" : "档案未完成"} · {assigned.length ? `${assigned.length} 个活动地点` : "活动安排未完成"}
            </span>
          </summary>
          {profile && onCharacterEdit && <button type="button" disabled={busy}
            onClick={() => onCharacterEdit(profile.id)} aria-label={`修改人物：${person.name}`} className={`${objectLink} my-3`}>
            <Pencil size={13} aria-hidden="true" />修改这个人物
          </button>}
          <Field label="身份" value={profile?.identity} />
          <Field label="角色定位" value={person.role} />
          <div className="py-2">
            <h4 className="mb-2 text-xs text-neutral-400">已登记活动地点</h4>
            <div className="flex flex-wrap gap-2">{assigned.map(key => <button type="button" key={key}
              onClick={() => visitScene(key)} disabled={!locations.some(location => location.id === key)} className={objectLink}
              aria-label={`查看活动地点：${locationName(key)}`}>
              <MapPin size={13} aria-hidden="true" />{locationName(key)}
            </button>)}</div>
            {!assigned.length && <span className="text-xs text-neutral-500">尚未完成</span>}
          </div>
          {profile && <>
            <Field label="别名" value={profile.aliases} />
            <Field label="年龄" value={profile.age} /><Field label="性别" value={profile.gender} />
            <Field label="身高" value={profile.heightCm ? `${profile.heightCm} cm` : undefined} />
            <Field label="人物描述" value={profile.description} />
            <Field label="性格" value={profile.personality} />
            <Field label="说话方式" value={profile.speakingStyle} />
            <Field label="对话示例" value={profile.speechExamples?.join("\n")} />
            <Field label="外貌" value={profile.appearance} />
            <Field label="当前状态" value={profile.currentStateLabel} />
            <Field label="人物档案" value={profile.dossierNotes} />
          </>}
          <Schedule entries={entry?.coreSchedule || profile?.coreSchedule} name={locationName} />
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-neutral-400">安排依据与制作细节</summary>
            <Field label="活动地点权重" value={assigned.filter(key => entry?.activityLocationWeights?.[key] !== undefined)
              .map(key => `${locationName(key)}：${entry!.activityLocationWeights![key]}`).join("\n")} />
            <Field label="入选依据" value={entry?.selectionReason} />
            <Field label="流动范围与原因" value={entry?.mobilityReason} />
            <Field label="人物作画说明" value={profile?.visualPrompt} />
            <Field label="出现规则" value={profile?.presenceRules} />
            <Field label="出场要求" value={profile?.appearanceRules} />
          {draft && !assigned.length && <div className="mt-3 border-l-2 border-amber-300/50 pl-3">
            <h4 className="mb-2 text-xs text-amber-200">个人选点草稿 · 尚未通过最终安排</h4>
            <Text value={draft.plan.assignments.map(item => `${locationName(item.locationId)} · ${item.anchor ? "核心" : "普通"} · 权重 ${item.weight}`).join("\n")} />
            <Schedule entries={draft.plan.coreSchedule} name={locationName} />
            <Field label="选点说明" value={draft.plan.notes.join("\n")} />
          </div>}
          </details>
        </details>;
      })}
    </section>
  </article>;
}
