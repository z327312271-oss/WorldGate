import { createContext, useEffect, useState, useSyncExternalStore } from "react";
import type { ReviewDesk, ReviewJob } from "../lib/reviewDesk";
import { clock, stagingRules } from "../lib/residentPlan";
import type { WorldCharacterArtReference, WorldCharacterState } from "../types/game";

export const ResidentPlanner = createContext<
  ((wish: string, ref?: WorldCharacterArtReference) => void) | null
>(null);
const button =
  "rounded-full border border-white/20 px-3 py-2 text-xs hover:bg-white/10 disabled:opacity-40";
const primary =
  "rounded-full bg-[#e8c77a] px-4 py-2 text-sm font-medium text-[#211a11] disabled:opacity-40";
type ReviewActions = {
  syncProfile?: (character: WorldCharacterState) => void;
  residentInfo?: (id: string) => {
    home?: string;
    location?: string;
    viewDossier: () => void;
    viewMap?: () => void;
  } | undefined;
};
type Picks = { syncToWorld?: boolean; excluded: string[]; portraits: boolean; staging: boolean; animation: boolean };
function Design({ job, close, picks, syncProfile }: ReviewActions & { job: ReviewJob; close: () => void; key?: string; picks: Picks }) {
  const { residents, region, reference } = job.draft!;
  const [chosen, setChosenState] = useState(residents.filter((p) => !picks.excluded.includes(p.name)));
  const setChosen = (next: typeof residents) => {
    picks.excluded = residents.filter((p) => !next.includes(p)).map((p) => p.name);
    setChosenState(next);
  };
  const [portraits, setPortraits] = useState(picks.portraits),
    [staging, setStaging] = useState(picks.staging),
    [animation, setAnimation] = useState(picks.animation);
  const [syncToWorld, setSyncToWorld] = useState(!region && !!syncProfile && !!picks.syncToWorld);
  const [feedback, setFeedback] = useState("");
  const newCount = chosen.filter((p) => !p.existingId).length;
  const [tools, setTools] = useState<"checking" | "ready" | "missing" | "unknown">("checking");
  const hasResidents = newCount > 0;
  useEffect(() => {
    if (!hasResidents) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let active = true;
    fetch("/api/character-animations/status", { signal: controller.signal })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (active) setTools(data?.available === true ? "ready" : data?.available === false ? "missing" : "unknown");
      })
      .catch(() => { if (active) setTools("unknown"); })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [hasResidents]);
  const canAnimate = tools === "ready";
  const places = {
    ...job.titles,
    ...Object.fromEntries((region?.scenes || []).map((s) => ["@" + s.index, s.name])),
  };
  const staged = chosen
    .filter((p) => p.existingId || portraits || reference)
    .reduce((n, p) => n + stagingRules(p).length, 0);
  const needPreview = !region && portraits && !reference;
  return (
    <div className="fixed inset-0 z-[10001] grid place-items-center bg-black/50 p-4" onClick={close}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="确认设计"
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#191a1e] text-sm text-white/90 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <strong>{region?.name || residents[0]?.name} · 文字方案</strong>
          <button onClick={close}>收起</button>
        </header>
        <div className="space-y-4 overflow-auto px-5 py-4 leading-relaxed">
          {region && (
            <div>
              <p>{region.description}</p>
              {region.scenes.map((s) => (
                <p key={s.id} className="mt-2 text-white/70">
                  <b className="text-[#e8c77a]">{s.name}　</b>
                  {s.description}
                </p>
              ))}
            </div>
          )}
          {reference && (
            <img
              src={reference.cutoutImage || reference.image}
              className="mx-auto max-h-64 max-w-full object-contain"
              alt="主立绘预览"
            />
          )}
          {residents.map((p) => (
            <article key={p.name} className="space-y-1 border-t border-white/10 pt-3">
              <label className="flex items-center gap-2 font-medium text-[#e8c77a]">
                {region && (
                  <input
                    type="checkbox"
                    checked={chosen.includes(p)}
                    onChange={(e) =>
                      setChosen(e.target.checked ? [...chosen, p] : chosen.filter((x) => x !== p))
                    }
                  />
                )}
                {p.name}{" "}
                {p.existingId
                  ? "· 原居民来访"
                  : `· 归处：${places[p.home]} · ${clock(p.hours[0])}–${clock(p.hours[1])}`}
              </label>
              {p.setting && <p>{p.setting}</p>}
              {p.appearance && <p className="text-white/65">{p.appearance}</p>}
              {p.rules.map((r) => (
                <p key={r.id} className="text-xs text-white/80">
                  {clock(r.startMinute)}–{clock(r.endMinute)}　{r.kind === "job" ? "固定" : "偏好"} ·{" "}
                  {r.locationName}　{r.activity}
                  {!region && staging && staged > 0 && stagingRules(p).includes(r) && (
                    <span className="ml-2 text-[#e8c77a]">入景</span>
                  )}
                </p>
              ))}
            </article>
          ))}
          <div className="flex items-center gap-2">
            <textarea
              aria-label="修改意见"
              className="min-w-0 flex-1 rounded-xl bg-white/5 p-3 outline-none focus:ring-1 focus:ring-[#e8c77a]"
              placeholder="想改哪里？"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              maxLength={2000}
            />
            <button
              className={button}
              disabled={!feedback.trim()}
              onClick={() => job.respond?.({ type: "revise", text: feedback })}
            >
              让 AI 修改
            </button>
          </div>
          {region && residents.length > 0 && (
            <button className={button} onClick={() => setChosen(chosen.length ? [] : residents)}>
              {chosen.length ? "只建空景，不安排居民" : "选中全部居民"}
            </button>
          )}
          <div className="flex flex-wrap gap-3 text-xs">
            {!!newCount && !reference && (
              <label>
                <input
                  type="checkbox"
                  checked={portraits}
                  onChange={(e) => setPortraits((picks.portraits = e.target.checked))}
                />{" "}
                主立绘 × {newCount}
              </label>
            )}
            {!!newCount && (portraits || reference) && (
              <label>
                <input
                  type="checkbox"
                  disabled={!canAnimate}
                  checked={canAnimate && animation}
                  onChange={(e) => setAnimation((picks.animation = e.target.checked))}
                />{" "}
                本机动态{tools === "ready" ? "（需兼容的 NVIDIA 显卡和看图接口）" :
                  tools === "checking" ? "（检查中）" : tools === "missing" ? "（需完整版）" : "（未能确认制作环境）"}
              </label>
            )}
            {!!staged && (
              <label>
                <input
                  type="checkbox"
                  checked={staging}
                  onChange={(e) => setStaging((picks.staging = e.target.checked))}
                />{" "}
                作息入景 × {staged}
              </label>
            )}
          </div>
          {hasResidents && (portraits || reference) && tools === "missing" && (
            <p className="text-xs text-white/75">
              轻量版可播放已有动态，也能生成静态立绘和入景。制作新动态请使用完整版。
            </p>
          )}
          {!region && syncProfile && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={syncToWorld}
                onChange={e => setSyncToWorld((picks.syncToWorld = e.target.checked))} />
              同步人物档案到世界本体（创作台与导出可见）
            </label>
          )}
          <p className="text-xs text-white/60">
            {syncToWorld ? "入景图仅保存在当前存档。" : "仅加入当前存档。"}{region ? `${region.size} 个全景及区域地图。` : ""}
            生成、修改和重试会使用所配接口，数量按素材计，不含重试。无动态环境保留静态立绘。
          </p>
          {job.message !== "设计完成，等待确认" && <p className="text-amber-200">{job.message}</p>}
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 p-3">
          <button className="mr-auto text-xs text-white/60" onClick={job.cancel}>
            放弃方案
          </button>
          {!region && reference && (
            <button className={button} onClick={() => job.respond?.({ type: "portrait" })}>
              重画主立绘
            </button>
          )}
          <button
            className={primary}
            disabled={!!feedback.trim()}
            onClick={() =>
              job.respond?.(
                needPreview
                  ? { type: "portrait" }
                  : {
                      type: "confirm",
                      choice: {
                        residents: chosen,
                        syncProfile: !region && syncToWorld ? syncProfile : undefined,
                        portraits: !!newCount && (portraits || !!reference),
                        staging: !!staged && staging,
                        animation: !!newCount && (portraits || !!reference) && canAnimate && animation,
                        reference,
                      },
                    },
              )
            }
          >
            {needPreview ? "生成主立绘预览" : region ? "确认并开始制作" : "确认创建"}
          </button>
        </footer>
      </section>
    </div>
  );
}
export function CreationReviews({ desk, syncProfile, residentInfo }: ReviewActions & { desk: ReviewDesk }) {
  const jobs = useSyncExternalStore(desk.subscribe, desk.get);
  const [options] = useState(() => new Map<string, Picks>());
  const [open, setOpen] = useState("");
  const current = jobs.find((j) => j.id === open && j.respond && j.draft);
  return (
    <>
      {jobs.length > 0 && (
        <aside
          aria-label="设计与制作"
          className="fixed left-3 top-[36%] z-[9990] max-h-[45vh] w-60 max-w-[68vw] space-y-1 overflow-auto text-white"
        >
          {jobs.map((j) => {
            const resident = j.residentId ? residentInfo?.(j.residentId) : undefined;
            return (
              <div key={j.id} className="rounded-xl border border-white/15 bg-black/85 p-3 text-xs shadow-lg">
                <div className="truncate text-[#e8c77a]">{j.label}</div>
                <p role="status" className="my-1 break-words">
                  {j.message}
                </p>
                {resident && (
                  <div className="mb-2 space-y-1">
                    {resident.home && <p className="text-white/65">归处：{resident.home}</p>}
                    {resident.location && <p>现在：{resident.location}</p>}
                    <div className="flex gap-2 py-1 text-[#e8c77a]">
                      <button onClick={resident.viewDossier}>查看档案</button>
                      {resident.viewMap && <button onClick={resident.viewMap}>在地图上查看</button>}
                    </div>
                  </div>
                )}
                {j.respond && (
                  <button
                    className={button}
                    onClick={() => {
                      if (!options.has(j.id))
                        options.set(j.id, { excluded: [], portraits: true, staging: true, animation: false });
                      setOpen(j.id);
                    }}
                  >
                    查看设计
                  </button>
                )}
                {j.retry && (
                  <button className={button} onClick={j.retry}>
                    重试未完成项
                  </button>
                )}
                {j.cancel && (
                  <button className="ml-2 text-white/60" onClick={j.cancel}>
                    取消
                  </button>
                )}
                {j.done && (
                  <button className={button} onClick={() => desk.dismiss(j.id)}>
                    收起
                  </button>
                )}
              </div>
            );
          })}
        </aside>
      )}
      {current && (
        <Design syncProfile={syncProfile} key={current.id} job={current} picks={options.get(current.id)!} close={() => setOpen("")} />
      )}
    </>
  );
}
