import type { Express } from "express";
import { buildScenePresenceSummary } from "../../src/lib/scenePresence";
import { buildScenarioProfileFromCharacterDossier } from "../../src/lib/characterDossiers";
import { buildInteractionCgPrompt, parseCgMoment } from "../../shared/interactionCg";
import { IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT } from "../providerUtils";
import { collectCharacterReferenceImagesForPlan } from "../routes/scene/sceneUtils";
import { resolveImageInputToDataUrl } from "./imageUtils";
import { callCharacterTextJsonWithImages, generateCharacterPackageEditImage } from "./modelCalls";
import {
  extractRecentWorldRumorsForPrompt,
  normalizeOptionalWorldRumor,
  sanitizeSecondPersonMetaNarration,
} from "./director";

export function objectInteractionActor(body: any) {
  if (!["item", "mechanism"].includes(body.hotspot?.entityKind || body.entityKind)) {
    throw new Error("请先框选一个物品或机关。");
  }
  const id = String(body.selectedCharacterId || "").trim();
  if (!id) return null;
  const presence = buildScenePresenceSummary({ scene: body.currentScene,
    worldCharacters: body.worldCharacters, worldState: body.worldState, eventBoard: body.eventBoard });
  const character = body.worldCharacters?.[id];
  if (!character || !presence.ledger.presentCharacterIds.includes(id)) {
    throw new Error("所选角色已不在当前场景，请重新选择。");
  }
  const baseProfile = body.scenarioCharacterProfiles?.find((p: any) =>
    p.id === character.profileId || p.id === id || p.name === character.name);
  const profile = buildScenarioProfileFromCharacterDossier({ character, baseProfile });
  return { id, character, profile };
}

function formatWorldClockForInteraction(worldState: any, fallbackTimeOfDay?: string) {
  const totalMinutes = Number(worldState?.runtime?.totalMinutes);
  if (Number.isFinite(totalMinutes) && totalMinutes >= 0) {
    const day = Math.floor(totalMinutes / 1440) + 1;
    const minsOfDay = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
    const hour = Math.floor(minsOfDay / 60);
    const minute = minsOfDay % 60;
    const period =
      hour < 5 ? "深夜" : hour < 8 ? "清晨" : hour < 12 ? "上午" : hour < 14 ? "正午" : hour < 17 ? "午后" : hour < 20 ? "傍晚" : "夜晚";
    return `第 ${day} 天 ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}（${period}）`;
  }
  return String(fallbackTimeOfDay || "").trim();
}

export function buildObjectInteractionPrompt(body: any) {
  const actor = objectInteractionActor(body);
  const history = Array.isArray(body.dialogueHistory) ? body.dialogueHistory : [];
  const timeLabel = formatWorldClockForInteraction(body.worldState, body.currentScene?.timeOfDay);
  const recentWorldRumors = extractRecentWorldRumorsForPrompt(body);
  // An object remembers every turn, but a witness only receives rounds she actually joined.
  const witnessed = actor ? history.filter((turn: any, index: number) => {
    const reply = turn.role === "player" ? history[index + 1] : turn;
    return (reply?.interactionCg?.characterId || reply?.speakerId) === actor.id;
  }) : history;
  return [
    "玩家正在对眼前的物品做一件事。用中文写这一次的可见结果，然后停下来等玩家继续。",
    "不替玩家补写台词、心理、决定或下一步动作。物品不会自己说话。玩家说的金额只作为故事事实，不扣钱、不显示余额、数值或奖励，不改写全景或物品热点。",
    "text是直接给玩家阅读的故事，用第二人称「你」称呼对方、人物用她的名字或人称称呼，严禁出现「玩家」「用户」「NPC」「角色」「系统」「剧情」「参考图中的人物」、图片编号、提示词等出戏元词或制作术语。下文关于参考图的称呼仅用于cgMoment.brief。",
    actor ? "只有选中的这一位人物参与反应，写旁白、她看得见的动作、她的回应和台词。她只知道自己亲历、亲见、被告知和公共常识，不可使用别人的秘密或未见事件。"
      : "没有选中人物，只写玩家观察或操作的旁白，不让任何角色出现、说话或获得记忆。",
    `当前地点：${body.currentScene?.title || ""}${timeLabel ? ` · 时刻：${timeLabel}` : ""}。物品：${body.hotspot?.entityName || body.entityName || ""}。`,
    recentWorldRumors.length && actor ? `世界近期公开传闻（仅作街坊传闻参考，非亲眼所见）：\n${recentWorldRumors.map((line) => `- ${line}`).join("\n")}` : "",
    // Once interaction starts, content holds the latest reply and may belong to another witness.
    history.length ? "" : `物品已有观察：${String(body.hotspot?.content || "").slice(0, 1200)}`,
    actor ? `选中人物：${JSON.stringify({ id: actor.id, name: actor.character.name,
      isFollowingPlayer: Boolean(actor.character.companion || actor.character.mobilityMode === "following"),
      currentState: actor.character.currentStateLabel || undefined,
      description: actor.profile.description, personality: actor.profile.personality,
      speakingStyle: actor.profile.speakingStyle, memory: actor.character.memory,
      relationship: actor.character.relationship })}` : "",
    `最近互动${actor ? "（仅含所选人物亲历的轮次）" : ""}：${JSON.stringify(witnessed.slice(-12).map((t: any) => ({ role: t.role, text: t.text })))}`,
    `玩家本轮输入：${String(body.playerText || "").slice(0, 3000)}`,
    "cgMoment.worthy：仅在这一轮有鲜明的可见动作或变化瞬间时为true；纯问问题、纯聊天为false。cgMoment.brief无论worthy是否为真都写一两句中文，只描述本轮实际出现的一个可见瞬间：动作、神态、物品状态。不要写用途、游戏流程、生成原因、全景要求；不要把未发生的动作编成已发生。仅在brief中将人物称作‘参考图中的人物’，不复述外貌。",
    "worldRumor：只要本次互动发生了具体、有趣、搞怪、惹人注目、公开拌嘴或值得当地人随口一提的现场小插曲（不必是大事，比如往物件里塞怪东西、闹出笑话、惹恼在场角色或公开摆弄稀奇物），就填一句不超过28字的公开传闻简述（只写外人能传开的表面趣事）；单纯平淡查看才返回 null。",
    actor ? `可选表情：${JSON.stringify((actor.profile.portraitVariants || []).map(p => ({ id: p.id, mood: p.mood, label: p.label })))}` : "",
    "只返回 JSON：",
    JSON.stringify({ text: "旁白和选中人物的反应（不选人就只有旁白）", cgMoment: { worthy: false, brief: "本轮画面中看得见的一瞬" },
      portraitVariantId: "已有表情id，没选人则为空", portraitMood: "表情情绪，没选人则为空",
      worldRumor: null,
      worldUpdates: actor ? [{ kind: "character", operation: "memory", id: actor.id, content: "必须写一句该角色本轮亲眼看见的事，不包含其他人的知识" }] : [] }),
  ].filter(Boolean).join("\n\n");
}

export function normalizeObjectInteractionResult(body: any, parsed: any) {
  const actor = objectInteractionActor(body);
  const text = sanitizeSecondPersonMetaNarration(
    typeof parsed?.text === "string" ? parsed.text.trim().slice(0, 5000) : "",
    { isActionOrNarration: !actor },
  );
  const cgMoment = parseCgMoment(parsed?.cgMoment);
  if (!text || !cgMoment) throw new Error("这次互动回复不完整，请重试；没有更改记忆或场景。");
  const memory = actor && Array.isArray(parsed.worldUpdates) ? parsed.worldUpdates.find((u: any) =>
    u.kind === "character" && u.operation === "memory" && u.id === actor.id && typeof u.content === "string" && u.content.trim()) : null;
  if (actor && !memory) throw new Error("这次互动缺少所选人物的亲见记录，请重试。");
  const variants = actor?.profile.portraitVariants || [];
  const portrait = variants.find(p => p.id === parsed.portraitVariantId) ||
    variants.find(p => p.mood === parsed.portraitMood || p.label === parsed.portraitMood);
  return { text, cgMoment, statusUpdates: [], hotspotUpdates: {},
    worldRumor: normalizeOptionalWorldRumor(parsed?.worldRumor),
    worldUpdates: memory ? [{ kind: "character", operation: "memory", id: actor!.id,
      name: actor!.character.name, content: memory.content.trim().slice(0, 600) }] : [],
    portraitVariantId: portrait?.id || "", portraitMood: actor ? String(parsed.portraitMood || "").slice(0, 40) : "" };
}

export async function generateObjectInteractionText(body: any) {
  const prompt = buildObjectInteractionPrompt(body);
  const crop = await resolveImageInputToDataUrl(body.hotspot?.focusReferenceImageUrl);
  if (!crop) throw new Error("物品参考图无法读取，请重新框选。");
  const result = await callCharacterTextJsonWithImages({ settings: body.settings, prompt,
    images: [{ label: "框选物品", url: crop }], label: "object-interaction-text",
    promptId: "object-interaction-text", attemptLimit: 1, providerRetries: 0, webSearch: false,
    captureAudit: body.previewOnly === true });
  const normalized = normalizeObjectInteractionResult(body, body.previewOnly ? result.parsed : result);
  const actor = objectInteractionActor(body);
  let characterReferenceImage: string | undefined;
  if (actor) {
    // Same selected design reference as character placement; missing art must not discard a successful text turn.
    try {
      characterReferenceImage = collectCharacterReferenceImagesForPlan(body,
        { candidates: [{ characterId: actor.id, characterName: actor.character.name }] })[0]?.url;
    } catch { /* The image request will report missing art; the text and memory remain usable. */ }
  }
  return { ...normalized, characterReferenceImage,
    ...(body.previewOnly ? { audit: result.audit } : {}) };
}

export async function generateInteractionCg(body: any) {
  const brief = typeof body.brief === "string" ? body.brief.trim().slice(0, 1200) : "";
  if (!brief) throw new Error("缺少这一幕的画面说明。");
  const hasCharacter = Boolean(body.characterId);
  const referenceUrls = hasCharacter ? [body.characterReferenceImage, body.objectReferenceImage] : [body.objectReferenceImage];
  const images = await Promise.all(referenceUrls.map(resolveImageInputToDataUrl));
  if (images.some(image => !image)) throw new Error("人物或物品参考图缺失，请补齐后再画；没有改用纯文字生图。");
  const prompt = buildInteractionCgPrompt(brief, String(body.worldStyle || "").slice(0, 4000), hasCharacter)
    + "\n\n" + IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT;
  const settings = { ...body.settings, imageModel: body.settings?.interactionCgModel?.trim() || body.settings?.imageModel };
  const result = await generateCharacterPackageEditImage({ settings, prompt, referenceImage: images[0],
    extraReferenceImages: images.slice(1).map(url => ({ label: "互动的物品", url })),
    size: "1536x864", quality: "high", prefix: "interaction_cg", label: "interaction-cg-image",
    promptId: "interaction-cg-image", imageFieldName: "image[]", providerRetries: 1,
    normalizeReturnedSize: false });
  return { imageUrl: result.url, sourceSize: result.sourceSize, prompt: result.prompt };
}

export function registerInteractionCgRoute(app: Express) {
  app.post("/api/generate-interaction-cg", async (req, res) => {
    try { res.json(await generateInteractionCg(req.body)); }
    catch (error) { res.status(500).json({ error: error instanceof Error ? error.message : "这一幕没画出来" }); }
  });
}
