import { SCENE_ACTIVITY_BRIEF, REGION_IDENTITY_BRIEF, DISTINCT_PLACES_BRIEF } from "./stagingBriefs";
import { residentContract, revisionContext } from "./residentPlan";
import { readResidents } from "../../src/lib/residentPlan";
// Extracted from ../routes/sceneRoutes.ts without behavior changes.
import sharp from "sharp";
import { runtimeRegionSearchEnabled, sceneReferenceContext, SCENE_LOOKUP_GUIDANCE } from "./sceneReferenceContext";
import { AI_PROMPT_IDS } from "../../shared/aiPromptCatalog";
import { normalizeRuntimeRegionPlan } from "../../src/lib/runtimeRegionPlan";
import { prepareModelReferenceImage } from "../modelReferenceImage";
import { dataUrlToBuffer, GENERATED_IMAGE_ROUTE } from "./breachCutout";
import { localImageUrlToDataUrl } from "./imageUtils";
import { callCharacterTextJsonWithImages, cleanLightSceneText } from "./modelCalls";
import { getTransitionReferenceImage } from "./lightScene";

async function prepareCompactRuntimeRegionVisionImage(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith("data:image")) return "";
  try {
    const parsed = dataUrlToBuffer(dataUrl);
    if (!parsed) return dataUrl;
    const compact = await sharp(parsed.buffer)
      .resize(1024, 512, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    return `data:image/jpeg;base64,${compact.toString("base64")}`;
  } catch {
    return prepareModelReferenceImage(dataUrl, "runtime region plan context");
  }
}

export function getRuntimeRegionKnownCharacters(reqBody: any) {
  const candidates = [
    ...Object.values(reqBody?.worldCharacters || {}),
    ...(!reqBody?.runtimeRegionOptions?.reviewMode && Array.isArray(reqBody?.scenarioCharacterProfiles)
      ? reqBody.scenarioCharacterProfiles
      : []),
  ] as any[];
  const seen = new Set<string>();
  return candidates
    .flatMap((candidate) => {
      const name = cleanLightSceneText(candidate?.name, 80);
      const id = cleanLightSceneText(
        candidate?.id || candidate?.profileId,
        120,
      );
      const key = `${id.toLocaleLowerCase()}::${name.toLocaleLowerCase()}`;
      if (!id || !name || seen.has(key)) return [];
      seen.add(key);
      return [
        {
          id,
          name,
          identity: cleanLightSceneText(
            candidate?.identity || candidate?.role,
            180,
          ),
          personality: cleanLightSceneText(candidate?.personality, 180),
          currentSceneId: cleanLightSceneText(candidate?.currentSceneId, 120),
          currentLocationKey: cleanLightSceneText(
            candidate?.currentLocationKey,
            120,
          ),
          presence: cleanLightSceneText(candidate?.presence, 30),
          currentStateLabel: cleanLightSceneText(
            candidate?.currentStateLabel,
            100,
          ),
          activityTags: Array.isArray(candidate?.activityTags)
            ? candidate.activityTags
                .map((tag: unknown) => cleanLightSceneText(tag, 60))
                .filter(Boolean)
                .slice(0, 8)
            : [],
        },
      ];
    })
    .slice(0, reqBody?.runtimeRegionOptions?.reviewMode ? 800 : 30);
}

export function buildRuntimeRegionPlanPrompt(
  reqBody: any,
  knownCharacters: Array<{ id: string; name: string }>,
) {
  const worldSourceMode = cleanLightSceneText(reqBody?.scenarioWorldSourceMode, 40);
  const worldSourceName = cleanLightSceneText(reqBody?.scenarioWorldSourceName, 120);
  if (reqBody?.runtimeRegionOptions?.fastProgressive === true) {
    const joint = reqBody.runtimeRegionOptions.reviewMode === "joint";
    const currentScene = reqBody?.currentScene || {};
    const transitionReference = reqBody?.transitionReferenceImage || {};
    const requestedSize = [3, 5, 7].includes(Number(reqBody.runtimeRegionOptions.size))
      ? Number(reqBody.runtimeRegionOptions.size)
      : 3;
    const newCharacterCount = Math.max(
      0,
      Math.min(20, Math.round(Number(reqBody.runtimeRegionOptions.newCharacterCount) || 0)),
    );
    const locationDescriptions = (
      Array.isArray(reqBody.runtimeRegionOptions.locationDescriptions)
        ? reqBody.runtimeRegionOptions.locationDescriptions
        : []
    )
      .slice(0, requestedSize)
      .map((description: unknown) => cleanLightSceneText(description, 500));
    const existingLocations = (
      Array.isArray(reqBody?.existingLocations) ? reqBody.existingLocations : []
    )
      .map((location: any) => ({
        sceneId: cleanLightSceneText(location?.sceneId, 120),
        title: cleanLightSceneText(location?.title, 80),
      }))
      .filter((location: any) => location.sceneId && location.title)
      .slice(0, joint ? 1000 : 100);
    const mapPlacement = reqBody?.mapContext || {};
    const attachedSpaceRule =
      mapPlacement?.placementMode === "child"
        ? `这个区域位于名为“${cleanLightSceneText(mapPlacement.childSpaceName, 100) || "附属空间"}”的独立空间。第 0 个地点要保留与“${cleanLightSceneText(mapPlacement.portalVisibleFeature, 200) || "玩家选择的入口"}”对应的返回路线（向下入口则明显向上返回，向上入口则明显向下返回，向内入口则可见回外面的门廊）。`
        : "这个区域位于当前地表地图中，第 0 个地点自然承接玩家框选的入口，并保留能一眼认出返回上一地点的门洞或来路。";
    const sourceWorkGuidance =
      worldSourceMode === "fanwork" && worldSourceName
        ? `- 本世界是《${worldSourceName}》同人世界。设计地点时必须优先选取《${worldSourceName}》里这片区域最具辨识度、大家一眼认得出的经典空间与标志性建筑气质（例如经典建筑形制、标志性色彩、华丽/独特的结构焦点、归属人物的鲜明风格），不要画成平庸空荡的普通通用房间！\n- 若需要新增人物，必须优先选取《${worldSourceName}》中真正属于这片区域的原作常驻角色（使用原作正式姓名、性格、口癖与标志性外观衣装），禁止在原作已有明确常驻角色时凭空捏造无名路人原创角色。`
        : "- 设计地点时赋予每个空间鲜明的建筑语言、结构层次与记忆点，让玩家一进门就能感受到完整而讲究的场景设计，不要做成空荡单调的模板房间。";
    return `
你是一名顶尖的游戏场景建筑与视觉设计师。玩家正在游玩中实时框选了一处入口，请一次性设计一片由 ${requestedSize} 个相连地点组成的精彩区域，并直接写出可直接交给 360° 全景画师作画的画面内容与光影。

【入口与意图】
${JSON.stringify({
  actionText:
    cleanLightSceneText(transitionReference.actionText || reqBody?.regionAction?.actionText, joint ? 2000 : 240) || "进入框选区域",
  sourceSceneTitle: cleanLightSceneText(transitionReference.sourceSceneTitle || currentScene.title, 100),
  size: requestedSize,
  newCharacterCount: joint ? "与地点一起提议居民，只写入 residents" :
    reqBody.runtimeRegionOptions.automaticCharacters === true
      ? "按地点需要复用已有角色或新增0-2位贴合该区域的代表角色"
      : newCharacterCount,
  newCharacterDescription: cleanLightSceneText(reqBody.runtimeRegionOptions.newCharacterDescription, 600),
  locationDescriptions,
  entrySide: cleanLightSceneText(mapPlacement.entrySide, 20) || "left",
})}

【世界背景】
${JSON.stringify({
  title: cleanLightSceneText(reqBody?.scenarioTitle, 100),
  worldSourceMode: worldSourceMode || "unspecified",
  worldSourceName: worldSourceName || "",
  description: cleanLightSceneText(reqBody?.scenarioDescription, 400),
  worldRules: cleanLightSceneText(reqBody?.scenarioPrompt, 1200),
  visualStyle: cleanLightSceneText(reqBody?.scenarioImagePrompt, 600),
})}

【已有角色（仅在允许时自然顺路来访，不改其原地点）】
${JSON.stringify(knownCharacters.slice(0, joint ? 800 : reqBody.runtimeRegionOptions.reviewMode === "empty" ? 0 : 20).map((c: any) => ({ id: c.id, name: c.name, identity: c.identity })))}

【已有地点（仅供新角色扩展活动地点参考）】
${JSON.stringify(existingLocations.slice(0, joint ? 1000 : reqBody.runtimeRegionOptions.reviewMode === "empty" ? 0 : 40))}

【设计硬标准】
${sourceWorkGuidance}
- ${REGION_IDENTITY_BRIEF}${DISTINCT_PLACES_BRIEF}
- scenes 恰好返回 ${requestedSize} 项，sceneIndex 依次为 0 到 ${requestedSize - 1}，按 0-1-2${requestedSize >= 5 ? "-3-4" : ""}${requestedSize >= 7 ? "-5-6" : ""} 顺序自然走通；每个地点都要有独立、鲜明、值得走进来的视觉主题，绝不把大空间切成几段同质化通道。
- ${attachedSpaceRule}
- **光照与氛围判定（全题材通用）**：
  - 凡是**封闭室内、拉着厚重帷幔的洋馆/古堡大厅或图书馆、地下室、地底岩窟、酒馆、殿堂、彩绘玻璃厅、密室或夜景/霓虹室内**，只要它的经典美感依赖室内吊灯、烛火、壁灯、彩绘玻璃微光或人工氛围光，就把该地点的 lightMode 设为 "fixed"，并在 fixedLight 与 lighting 里写出**有明暗纵深与色彩张力的本地光源**（例如暖金水晶吊灯、烛台微光、彩绘玻璃光晕、霓虹与冷白灯带）——绝不强行写成“明亮白天天光、灯具未点亮”。
  - 其余跟随世界时间的地点设为 lightMode 为 "world"：若该地点本身有鲜明的光线氛围（如薄雾海港、发光森林、室内暖灯与灯笼、霓虹夜街等）就在 lighting 里自然写 1–2 句；若只是普通自然采光的常规场景，lighting 可直接留空 ""，交给画风与画师自由发挥。
- **visualContent（直接交给 360° 全景画师的画面正文，120–200 字）**：
  - 第一句必须以“画面内容是<地点名>，”开头，说清空间类型、建筑格局与鲜明归属/设计气质（建筑结构、挑高穹顶、雕花柱廊、器物陈设与日常烟火细节皆可按地点本来面貌自然描写）。${SCENE_ACTIVITY_BRIEF}只写地点确有的标识，不另编装饰性题字。
  - 不要画人物，不要写画风词、全景规格、视角高度或“前方/后方/左侧/右侧/正面/一侧”等以观看者为基准的方位词，也不要写“没有别的门/没有别的东西”等否定句。
  - 每个直接相连的出口（第 0 地点含返回上一地点的入口和通向地点 1 的出口；中间地点含前后两个出口；末尾地点含回上一个地点的出口和一处可继续向外延伸的边界门/路）都要自然长在建筑主体里，分清主次，主出口写一句透过门洞或通路能瞥见的另一边景物，不写热点、坐标、路牌字样或“可以前往”等后台词。
  - 最后一句写其余四周被什么围着（例如“其余地方被高耸的雕花红木书架、深红天鹅绒帷幔与哥特石拱围着。”）。
- **lighting（选填，1–2 句自然中文光影）**：与 lightMode 一致；fixed 光源或自带鲜明光影氛围的地点必填，普通自然采光的常规地点可留空 ""。
- **mapLandmark**：简短的俯视地貌或建筑词（如“红砖尖顶洋馆与喷泉庭院”），不含UI或路线词。
- **mapPosition**：x、y 在 0.12 到 0.88 之间，彼此间距 ≥ 0.18，呈自然二维分布；第 0 地点靠近 ${cleanLightSceneText(mapPlacement.entrySide, 20) || "left"} 边缘。
- **人物**：${joint ? residentContract(false) : reqBody.runtimeRegionOptions.reviewMode === "empty" ? "只设计场景。characters、sceneCharacterAssignments 均填空数组，不增人或安排访客。" : newCharacterCount === 0 ? "本次 newCharacterCount 为 0，严禁创建新人物（source='new' 必须为 0 人）；可从上方已有角色中选 0–2 位真正会来这里串门的熟人登记到新区 activityLocations，也可返回空数组 []。sceneCharacterAssignments 返回空数组 []。" : `精确创建 ${newCharacterCount} 位新人物（source='new'），并填写完整 identity、personality、speakingStyle、appearance 与只写可见外观衣装的 visualPrompt；可额外复用 0–2 位已有角色。sceneCharacterAssignments 返回空数组 []。`}

只返回合法 JSON（不要 Markdown 包裹，不要解释）：
{
  "region": {
    "name": "简短有辨识度的区域名",
    "description": "这片区域的定位与氛围",
    "visualGuide": "整片区域统一的建筑语言、主色调、材质与光影基调",
    "lightMode": "world 或 fixed",
    "fixedLight": "若整片区域偏室内/暗光则写共用室内光源，否则留空"
  },
  "scenes": [
    {
      "sceneIndex": 0,
      "name": "地点名",
      "description": "地点简介与空间特色",
      "painterPlaceDescription": "给画师看的简短普通空间短语",
      "mapLandmark": "俯视地图上的一处地标词",
      "mapPosition": { "x": 0.22, "y": 0.55 },
      "lightMode": "world 或 fixed",
      "fixedLight": "lightMode 为 fixed 时的室内恒定光源描述，否则留空",
      "visualContent": "画面内容是……（120-200字，无方位词，无画风词，无否定封闭句，自然包含主次出口与其余围合）",
      "lighting": "选填；fixed 光源或需要交代特定光影氛围时写 1-2 句，普通自然采光地点留空 \"\"",
      "imagePrompt": "与 visualContent 对应的一句简短摘要"
    }
  ],
  ${joint ? '"residents": [], "characters": [],' : reqBody.runtimeRegionOptions.reviewMode === 'empty' ? '"characters": [],' : `  "characters": [
    {
      "source": "existing 或 new",
      "characterId": "已有角色准确 id 或新角色英文短 id",
      "characterName": "角色姓名",
      "identity": "新角色必填",
      "personality": "新角色必填",
      "speakingStyle": "新角色必填",
      "appearance": "新角色必填",
      "visualPrompt": "新角色必填，只写清晰可见的外观、发型、瞳色与经典衣装",
      "activityLocations": [
        { "sceneIndex": 0, "weight": 100 }
      ],
      "fixedSchedule": [
        { "id": "duty", "start": "09:00", "end": "18:00", "sceneIndex": 0 }
      ]
    }
  ],
`}
  "sceneCharacterAssignments": []
}
`.trim();
  }
  if (reqBody?.runtimeRegionOptions) {
    const currentScene = reqBody?.currentScene || {};
    const transitionReference = reqBody?.transitionReferenceImage || {};
    const requestedSize = [3, 5, 7].includes(
      Number(reqBody.runtimeRegionOptions.size),
    )
      ? Number(reqBody.runtimeRegionOptions.size)
      : 5;
    const mainSceneCount = Math.ceil(requestedSize / 2);
    const connectingSceneCount = Math.floor(requestedSize / 2);
    const newCharacterCount = Math.max(
      0,
      Math.min(
        20,
        Math.round(Number(reqBody.runtimeRegionOptions.newCharacterCount) || 0),
      ),
    );
    const locationDescriptions = (
      Array.isArray(reqBody.runtimeRegionOptions.locationDescriptions)
        ? reqBody.runtimeRegionOptions.locationDescriptions
        : []
    )
      .slice(0, requestedSize)
      .map((description: unknown) => cleanLightSceneText(description, 700));
    const existingLocations = (
      Array.isArray(reqBody?.existingLocations) ? reqBody.existingLocations : []
    )
      .map((location: any) => ({
        sceneId: cleanLightSceneText(location?.sceneId, 120),
        locationKey: cleanLightSceneText(location?.locationKey, 120),
        title: cleanLightSceneText(location?.title, 100),
      }))
      .filter((location: any) => location.sceneId && location.title)
      .slice(0, 160);
    const mapPlacement = reqBody?.mapContext || {};
    const attachedSpaceRule =
      mapPlacement?.placementMode === "child"
        ? `这个区域位于名为“${cleanLightSceneText(mapPlacement.childSpaceName, 100) || "附属空间"}”的独立空间。建筑、地形、视线或光线应让它与入口原空间的关系可以看出来。第 0 个地点要保留与“${cleanLightSceneText(mapPlacement.portalVisibleFeature, 240) || "玩家选择的入口"}”对应的返回路线。入口方向为向下时，返回路线应明显向上；入口方向为向上时，返回路线应明显向下；入口方向为向内时，应能看出返回外面的路。imagePrompt 不写空间层级、内部流程或程序字段。`
        : "这个区域仍在当前地表地图中。地图位置已经由玩家选定，不要另行改变扩展方向，也不要在 imagePrompt 中说明地图坐标。";
    return `
你是一名场景设计师。

请根据入口、地点想法和世界背景，设计一片由 ${requestedSize} 个地点组成的区域。先想清楚整片地方是什么，再决定其中有哪些值得分别进入的地点。

这些地点属于同一片地方，彼此能够自然走通，但每个地点都要有独立身份。人只看名称，就应该知道这里是什么，并对进入它产生不同预期。

设计 ${mainSceneCount} 个各有明确身份的主要地点，并在相邻地点之间安排 ${connectingSceneCount} 个自然经过的连接空间。连接空间也要像一个真实地点，不能只是把主要地点缩小或切成一段。

当前只设计场景和人物。普通环境物可以自然出现在画面里，但不要为物品安排功能。

请先阅读下面的资料，再完成设计。

【委托资料】
玩家选择的入口：
${JSON.stringify({
  actionText:
    cleanLightSceneText(
      transitionReference.actionText || reqBody?.regionAction?.actionText,
      300,
    ) || "进入框选区域",
  recognizedTarget: cleanLightSceneText(
    transitionReference.recognizedTarget,
    160,
  ),
  sourceSceneTitle: cleanLightSceneText(
    transitionReference.sourceSceneTitle || currentScene.title,
    100,
  ),
})}

地点和人物想法：
${JSON.stringify({
  size: requestedSize,
  newCharacterCount: reqBody.runtimeRegionOptions.automaticCharacters === true ? "按地点需要新增0至4人，优先复用已有角色" : newCharacterCount,
  newCharacterDescription: cleanLightSceneText(
    reqBody.runtimeRegionOptions.newCharacterDescription,
    1200,
  ),
  locationDescriptions,
})}

地图位置：
${JSON.stringify({
  mode: cleanLightSceneText(mapPlacement.placementMode, 20),
  mapSpaceName: cleanLightSceneText(mapPlacement.childSpaceName, 100),
  portalDirection: cleanLightSceneText(mapPlacement.portalDirection, 20),
  portalLabel: cleanLightSceneText(mapPlacement.portalLabel, 120),
  portalVisibleFeature: cleanLightSceneText(
    mapPlacement.portalVisibleFeature,
    240,
  ),
  targetGridX: Number(mapPlacement.targetGridX),
  targetGridY: Number(mapPlacement.targetGridY),
})}

地点想法按 scenes 的返回顺序一一对应。玩家写了具体想法时，保留它的实际意思；玩家留空时，只补全缺少的地点。

世界背景：
${JSON.stringify({
  title: reqBody?.scenarioTitle,
  description: reqBody?.scenarioDescription,
  playerIdentity: reqBody?.scenarioPlayerIdentity,
  mainObjective: reqBody?.scenarioMainObjective,
  worldRules: String(reqBody?.scenarioPrompt || "").slice(0, 2200),
  visualStyle: String(reqBody?.scenarioImagePrompt || "").slice(0, 1400),
  locationDesignGuide: String(reqBody?.scenarioLocationDesignGuide || "").slice(
    0,
    1400,
  ),
})}

已有角色：
${JSON.stringify(knownCharacters)}

已有地点（只有新角色可以安排到这里）：
${JSON.stringify(existingLocations)}

交付时请遵守这些事实：
- scenes 恰好返回 ${requestedSize} 项，sceneIndex 依次为 0 到 ${requestedSize - 1}。${REGION_IDENTITY_BRIEF}${DISTINCT_PLACES_BRIEF}地点只按 0-1-2${requestedSize >= 5 ? "-3-4" : ""}${requestedSize >= 7 ? "-5-6" : ""} 相连。
- 主要地点的 sceneIndex 固定为 ${Array.from({ length: mainSceneCount }, (_, index) => index * 2).join("、")}；连接地点固定为 ${Array.from({ length: connectingSceneCount }, (_, index) => index * 2 + 1).join("、")}。人物活动地点和首次出场名单都按这组编号填写。
- 主要地点可以准备人物贴片，每个地点最多 4 人。连接地点在新区首次生成时只生成空场景，不放入 sceneCharacterAssignments；角色以后仍可把它登记为 activityLocations。
- 同一角色在同一地点最多出现一次。sceneCharacterAssignments 是生成图片前确定的完整首次出场名单。
- 不要返回功能物、休息点、储物点、资源、物品热点、商店、货币、装备、制作、任务、饥饿、疲劳、天气或其他新系统。普通环境物只属于场景描述。
- 已有角色可以按需要安排到新区，但不要修改他们原来登记的地点。${reqBody.runtimeRegionOptions.automaticCharacters === true ? "由地点的实际需要决定新增 0 至 4 人；优先复用已有同名同身份角色的 id，不制造另一个实例。没有需要可以不新增。玩家明确点名经营者时尊重此要求。" : `新角色恰好创建 ${newCharacterCount} 人，可以安排到新区和已有地点。`}
- 每个新角色都要填写具体的 identity、personality、speakingStyle、appearance 和 visualPrompt；玩家给了人物想法时应当遵守。visualPrompt 只写看得见的人物设计，不写生成、裁切或后续处理。
- activityLocations 中，新区地点使用 sceneIndex，已有地点使用上方给出的准确 sceneId，每项 weight 为 1 到 1000 的整数。
- 角色登记了某个主要地点，就要在 sceneCharacterAssignments 中填写一次该角色在此处的首次状态。连接地点只登记 activityLocations，首次人物包留到以后生成。
- 提交前逐人核对：activityLocations 中每一个主要地点的 sceneIndex 都必须有同角色、同 sceneIndex 的 sceneCharacterAssignments；不能只写该角色最重要的一处。只安排实际需要的活动地点。
- fixedSchedule 只用于确实固定的日常职责，可以不填。每段使用 HH:MM 的 start 和 end，并用 sceneIndex 指向一个新区地点；不要虚构完整的一日作息。
- 第 0 个地点从玩家选择的入口自然延续，并保留能认出的返回路线。它会在生成时读取真实入口图。
- 主要地点根据文字分别生成。连接地点之后会读取两侧的真实全景图；此处的 imagePrompt 仍然只写连接地点本身。
- 连接地点的 imagePrompt 只写当前连接空间本身的样子，需要时用地势交代它为什么长这样，两端各有与空间结构相符的出口，出口外的样式、材质和颜色与对应参考图一致，不重复参考图已有的内容。不要写前后左右、正面、背后或一侧，不写地点名或项目用途；出口写进主体、分主次，其余地方被本地环境围着。lighting 单独写当前光源和明暗，与两个端点同一时刻，不在 imagePrompt 写画风或全景规格。默认不画人物，街道只可有远处看不清脸的行人，特殊种族不当路人。
- painterPlaceDescription 是给没有读过作者资料的画师看的普通地点短语，要说清空间类型和室内外位置，不使用作者私设名称，也不以作画命令开头。
- mapLandmark 只用很短的词说明俯视地图上应能认出的主要地貌或建筑，不写地点名称、光线、镜头、风格、UI、坐标或路线用途。
- 每个地点的 mapPosition 都不同，x 和 y 使用 0.1 到 0.9。根据真实地理、地形、入口和路线转折做二维分布；相邻地点保持连通，但不能全部排成一条水平线或垂直线。
- 第 0 个地点靠近新地图的 ${cleanLightSceneText(reqBody?.mapContext?.entrySide, 20) || "对应"} 边缘，最后一个地点要为向外继续延伸留出空间。
- ${attachedSpaceRule}
- 不要把作者私设的地点名称原样复制到 imagePrompt。

只返回符合下面结构的 JSON：
{
  "region": {
    "name": "short region name",
    "description": "what this region is",
    "visualGuide": "shared visible materials, light and spatial language"
  },
  "scenes": [
    {
      "sceneIndex": 0,
      "name": "place name",
      "description": "concrete place description",
      "painterPlaceDescription": "plain visible place description for a painter who has not read this project; no project-private name and no drawing command",
      "mapLandmark": "one short visible terrain or building phrase",
      "mapPosition": { "x": 0.2, "y": 0.7 },
      "imagePrompt": "自然中文，只描述当前可见地点和必要特征",
      "lighting": "按当前环境写光源与明暗，连接地点与两个端点同一时刻"
    }
  ],
  "characters": [
    {
      "source": "existing | new",
      "characterId": "exact Known character id, or stable new id",
      "characterName": "name",
      "identity": "required for new character",
      "personality": "required for new character",
      "speakingStyle": "required for new character",
      "appearance": "required for new character",
      "visualPrompt": "required for new character; only visible design details",
      "activityLocations": [
        { "sceneIndex": 0, "weight": 100 },
        { "sceneId": "exact existing sceneId, new characters only", "weight": 30 }
      ],
      "fixedSchedule": [
        { "id": "sleep", "start": "23:00", "end": "07:00", "sceneIndex": 0 }
      ]
    }
  ],
  "sceneCharacterAssignments": [
    {
      "sceneIndex": 0,
      "characterId": "exact characters[].characterId",
      "stateLabel": "short action label",
      "visualDescription": "concrete full-body pose, expression, orientation and only visible held or used props",
      "dialogueContext": "what interaction means in this state",
      "initialInteractionText": "first natural response"
    }
  ]
}
`.trim();
  }
  const currentScene = reqBody?.currentScene || {};
  const transitionReference = reqBody?.transitionReferenceImage || {};
  const playerAction =
    cleanLightSceneText(
      transitionReference.actionText || reqBody?.regionAction?.actionText,
      300,
    ) || "进入框选区域";
  return `
You fill one program-owned runtime-region form for a 360-degree AI world-card game.

The program, not you, owns the mechanics:
- Exactly five scenes: hub branches to characterScene and to gathering -> secondaryScene -> boundary. "secondaryScene" is an ordinary distinct place, not a mandatory workshop or processing station.
- characterScene is the required character-centered environment, but a character is not locked inside it. Registered character actions may also belong to hub, gathering, secondaryScene, or boundary when that activity is spatially reasonable.
- Program-owned functions are fixed gameplay blocks. The hub's rest and shared-storage objects are the only mandatory ones in this form; never invent or move their mechanics.
- The hub always contains one rest object and one shared-storage object. It must not contain or depict renewable resources or a resource-refresh point.
- The gathering scene alone owns the renewable resource pool. It must not contain or depict the rest object or shared-storage object.
- The pool always contains exactly 8 concrete resources. The program assigns rarity by order: first 5 common, next 2 uncommon, last 1 rare. Only 3-4 are visible per day.
- None of the 8 pickup resources may be painted into any panorama. Their transparent object sprites are generated separately, and the program overlays only today's 3-4 resources on plausible clean support surfaces in the gathering scene.
- secondaryScene has no mandatory processing station, exchange device, shop, crafting system, or other fixed gameplay function. Design it simply as a worthwhile, spatially coherent place between gathering and boundary.
- The boundary always contains a clearly visible route that can grow the next region later.
- Register 1 or 2 existing characters. Prefer 1 unless the destination clearly needs 2. You may only use exact ids from Known characters. Never invent a new character here.
- Before any character image is generated, define that character's complete reusable action library and 24-hour schedule. These are hard program data, not prose suggestions.
- Each character must have 8-12 named actions. Prefer 8 for the primary character. Every action belongs to one exact sceneSlot and needs a concrete full-body visualDescription that can be drawn and mechanically cropped as one character patch.
- Group each character's actions into 2-3 meaningful activity scenes. Do not scatter 1-2 actions across every functional scene. characterScene must contain actions.
- Across all characters, every scene that has character actions must contain 3-4 actions total. Three is the default target; use four only when the schedule genuinely needs one additional reusable action. A scene with no scheduled character activity must contain zero actions.
- Each schedule must cover every minute from 00:00 through 24:00 exactly once, with no gap or overlap. Cross-midnight blocks such as 21:00-06:00 are allowed.
- Every schedule block contains 1-4 weighted action candidates. Every action must be referenced by at least one block. The program makes one stable weighted draw per character/day/block; re-entering a scene or refreshing never redraws it.

Your job is only to fill world-specific content. Do not add shops, combat, crafting systems, processing stations, locked doors, quests, currencies, new status ids, or new gameplay functions.
Keep the five scenes spatially coherent with each other and with the selected boundary. Keep each scene faithful to its assigned purpose. Give every functional object a concrete in-world appearance and name.
Resources must be eight distinct hand-sized things that can really enter inventory. Put ordinary resources first and the rarest last.

The real player's selected entrance and action apply to the hub only. Silently complete: "I enter the selected place. Inside it, ..." for hub.description and hub.imagePrompt; do not output your reasoning.
- For characterScene, gathering, secondaryScene, and boundary, do not repeat or paraphrase that one original player action. Instead, pre-plan one different concrete destination situation in each description and imagePrompt. After each parent panorama exists, a separate vision step will act as the player again, inspect the real visible route, and turn this destination brief into that transition's own actionText.
- Do not return an empty architectural interior or generic atmosphere. Every imagePrompt must name one concrete visual situation worth entering for: an existing character doing a specific activity, a distinctive resource habitat with clean sprite landing surfaces, a world-specific secondary place, or the outward route at the boundary.
- Preserve threshold continuity: the hub must be visibly reachable from the selected part of the current scene and keep a recognizable way back. Preserve compatible materials and geography near the threshold, but do not copy the previous scene's whole composition, room type, or focal objects into every new scene.
- The scene descriptions and imagePrompts should prepare believable spaces for the registered actions. The later original character-state-package flow draws, visually locates, mechanically crops, and overlays those exact actions.

Player-selected entrance:
${JSON.stringify({
  actionText: playerAction,
  recognizedTarget: cleanLightSceneText(
    transitionReference.recognizedTarget,
    160,
  ),
  sourceSceneTitle: cleanLightSceneText(
    transitionReference.sourceSceneTitle || currentScene.title,
    100,
  ),
})}

World card:
${JSON.stringify({
  title: reqBody?.scenarioTitle,
  description: reqBody?.scenarioDescription,
  playerIdentity: reqBody?.scenarioPlayerIdentity,
  mainObjective: reqBody?.scenarioMainObjective,
  worldRules: String(reqBody?.scenarioPrompt || "").slice(0, 2200),
  visualStyle: String(reqBody?.scenarioImagePrompt || "").slice(0, 1400),
  locationDesignGuide: String(reqBody?.scenarioLocationDesignGuide || "").slice(
    0,
    1400,
  ),
})}

Current progress:
${JSON.stringify({
  statusValues: reqBody?.statusValues || {},
  worldState: reqBody?.worldState || {},
  currentScene: {
    id: currentScene.id,
    title: currentScene.title,
    locationKey: currentScene.locationKey,
    narrativeText: String(currentScene.narrativeText || "").slice(0, 1000),
    sceneTags: currentScene.sceneTags,
  },
  recentScenes: (Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory
    : []
  )
    .slice(-6)
    .map((scene: any) => ({
      title: scene?.title,
      locationKey: scene?.locationKey,
      sceneTags: scene?.sceneTags,
    })),
})}

Known characters:
${JSON.stringify(knownCharacters)}

Return valid JSON only:
{
  "region": {
    "name": "short world-specific region name",
    "description": "what this whole region is and why it fits here",
    "visualGuide": "shared materials, light, spatial language and atmosphere"
  },
  "hub": {
    "name": "hub scene name",
    "description": "coherent scene description",
    "imagePrompt": "360 panorama visual description; visibly include the rest and storage objects",
    "restObjectName": "world-specific skin for rest",
    "restObjectDescription": "what the player sees",
    "storageObjectName": "world-specific skin for shared storage",
    "storageObjectDescription": "what the player sees"
  },
  "characterScene": {
    "name": "character-centered scene name",
    "description": "a real place used by one or more registered character actions",
    "imagePrompt": "360 panorama environment prepared for its registered actions; no other scene mechanics"
  },
  "gathering": {
    "name": "renewable-resource scene name",
    "description": "coherent gathering scene description",
    "imagePrompt": "360 panorama environment only; leave plausible clean surfaces for separate pickup sprites, but paint none of the 8 resources and exclude rest/storage objects"
  },
  "secondaryScene": {
    "name": "distinct secondary scene name",
    "description": "coherent scene description",
    "imagePrompt": "360 panorama visual description for an ordinary worthwhile place; no mandatory station or new gameplay function"
  },
  "boundary": {
    "name": "boundary scene name",
    "description": "coherent edge description",
    "imagePrompt": "360 panorama visual description with one unmistakable outward continuation"
  },
  "selectedCharacterId": "compatibility copy of characters[0].characterId",
  "characters": [
    {
      "characterId": "exact Known characters id",
      "actionBudget": 8,
      "actions": [
        {
          "id": "stable_ascii_snake_case_id",
          "sceneSlot": "hub | character | gathering | secondary | boundary",
          "stateLabel": "short unique action name",
          "visualDescription": "concrete full-body pose, activity, expression, orientation, and only small held/worn props",
          "dialogueContext": "what interaction means while this action is active",
          "initialInteractionText": "distinct first response matching this action"
        }
      ],
      "schedule": [
        {
          "id": "stable block id",
          "start": "HH:MM",
          "end": "HH:MM",
          "candidates": [
            { "actionId": "an exact actions[].id", "weight": 70 }
          ]
        }
      ]
    }
  ],
  "resources": [
    { "name": "concrete item", "description": "short inventory description" }
  ]
}
`.trim();
}

export async function planRuntimeRegion(reqBody: any) {
  const regionId = cleanLightSceneText(reqBody?.regionId, 120);
  if (!regionId) throw new Error("缺少程序生成的区域 id。");
  const knownCharacters = getRuntimeRegionKnownCharacters(reqBody);
  const transitionReference = getTransitionReferenceImage(reqBody);
  const rawImage = String(
    reqBody?.imageDataUrl || transitionReference?.dataUrl || "",
  );
  const imageDataUrl = rawImage.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
    ? await localImageUrlToDataUrl(rawImage)
    : rawImage;
  const isFastProgressive = reqBody?.runtimeRegionOptions?.fastProgressive === true;
  // Compact 1024x512 JPEG for region planning slashes upload + vision latency
  // (~55 KB vs ~1.16 MB) while keeping entrance architecture completely clear.
  const visionImageDataUrl = imageDataUrl.startsWith("data:image")
    ? await prepareCompactRuntimeRegionVisionImage(imageDataUrl)
    : imageDataUrl;
  const images = visionImageDataUrl.startsWith("data:image")
    ? [
        {
          label: "player-selected region boundary (compact context)",
          url: visionImageDataUrl,
        },
      ]
    : [];
  const search = runtimeRegionSearchEnabled(reqBody);
  const place = [reqBody?.currentScene?.title, reqBody?.regionAction?.actionText, transitionReference?.actionText,
    ...(Array.isArray(reqBody?.runtimeRegionOptions?.locationDescriptions) ? reqBody.runtimeRegionOptions.locationDescriptions : [])].join(" ");
  const basePrompt = buildRuntimeRegionPlanPrompt(reqBody, knownCharacters) + revisionContext(reqBody?.runtimeRegionOptions?.revision) + "\n" + sceneReferenceContext(reqBody?.sceneKnowledge, place, false) + (reqBody?.mapContext?.suggestLayerName
    ? "\n这是世界中新出现的数字层（层号 " + reqBody.mapContext.layer + "）。在 region.layerName 填能概括整层的简短名称，依据世界设定。不确定时填空字符串。" : "");
  let validationError = "";
  let previousForm: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const planPrompt = validationError
      ? `${basePrompt}\n\nYour previous complete form was rejected by the program validator:\n${validationError}\nPrevious form:\n${JSON.stringify(previousForm)}\nReturn the entire corrected JSON form. Keep every valid field, but fix all contract violations.`
      : basePrompt + (search ? "\n" + SCENE_LOOKUP_GUIDANCE : "");
    let raw: any;
    let audit: any = null;
    try {
      const response = await callCharacterTextJsonWithImages({
        settings: reqBody?.settings,
        prompt: planPrompt,
        images,
        promptId: AI_PROMPT_IDS.runtimeRegionPlan,
        label: attempt
          ? "runtime region form repair"
          : isFastProgressive
            ? "runtime region fast plan"
            : "runtime region form fill",
        timeoutMs: isFastProgressive ? 120000 : 180000,
        stream: false,
        providerRetries: isFastProgressive ? 1 : undefined,
        attemptLimit: isFastProgressive ? 1 : undefined,
        webSearch: search && attempt === 0,
        reasoningEffort: "low",
        maxTokens: reqBody?.runtimeRegionOptions?.reviewMode === "joint" ? 8192 : isFastProgressive ? 3600 : 4096,
        captureAudit:
          reqBody?.previewOnly === true &&
          process.env.NODE_ENV !== "production",
        rulebookInsertBefore: isFastProgressive ? "【设计硬标准】" : "交付时请遵守这些事实：",
      });
      raw = response?.parsed ?? response;
      audit = response?.audit ?? null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const searchUnsupported = search && attempt === 0 && message.includes("不支持 web_search");
      if (search && attempt === 0 && !searchUnsupported) throw error;
      if (!searchUnsupported && (!images.length || /\b(401|403)\b/.test(message))) throw error;

      // 有些兼容 OpenAI 的供应商能处理普通文字请求，但视觉审核/视觉路由
      // 会单独超时或暂时不可用。新区规划仍然可以依靠框选动作、入口名称和
      // 当前地点文字完成；这时退回文字模式，不能把整条扩展流程判成失败。
      console.warn(searchUnsupported ? "[runtime-region-plan:search-unavailable]" : "[runtime-region-plan:vision-fallback]", {
        reason: message.slice(0, 240),
        imageCount: images.length,
      });
      const response = await callCharacterTextJsonWithImages({
        settings: reqBody?.settings,
        prompt: searchUnsupported ? `${basePrompt}\n本轮没有联网，只按现有资料规划，不推测未核实的原作设定。` : `${planPrompt}\n\nVisual reference note: the provider did not return a usable vision result. Use only the textual boundary information above; keep scene 0 as a plausible continuation with a recognizable route back.`,
        images: searchUnsupported ? images : [],
        maxTokens: reqBody?.runtimeRegionOptions?.reviewMode === "joint" ? 8192 : undefined,
        promptId: AI_PROMPT_IDS.runtimeRegionPlan,
        label: attempt
          ? "runtime region form repair text fallback"
          : "runtime region form text fallback",
        timeoutMs: isFastProgressive ? 90000 : 70000,
        stream: false,
        providerRetries: isFastProgressive ? 1 : undefined,
        attemptLimit: isFastProgressive ? 1 : undefined,
        webSearch: false,
        reasoningEffort: "low",
        captureAudit:
          reqBody?.previewOnly === true &&
          process.env.NODE_ENV !== "production",
        rulebookInsertBefore: isFastProgressive ? "【设计硬标准】" : "交付时请遵守这些事实：",
      });
      raw = response?.parsed ?? response;
      audit = response?.audit ?? null;
    }
    try {
      const mode = reqBody?.runtimeRegionOptions?.reviewMode;
      const form = raw?.plan || raw;
      // The legacy builder owns only the empty stages. A reviewed cast is materialized separately.
      const plan = normalizeRuntimeRegionPlan(mode ? {...form, characters:[],sceneCharacterAssignments:[]} : raw, {
        regionId,
        sourceSceneTitle:
          cleanLightSceneText(reqBody?.currentScene?.title, 100) ||
          "当前区域边缘",
        worldSourceMode: cleanLightSceneText(reqBody?.scenarioWorldSourceMode, 40) || undefined,
        worldSourceName: cleanLightSceneText(reqBody?.scenarioWorldSourceName, 120) || undefined,
        knownCharacters,
        options: reqBody?.runtimeRegionOptions,
        existingLocations: Array.isArray(reqBody?.existingLocations)
          ? reqBody.existingLocations.map((location: any) => ({
              sceneId: cleanLightSceneText(location?.sceneId, 120),
              locationKey: cleanLightSceneText(location?.locationKey, 120),
              title: cleanLightSceneText(location?.title, 100),
            }))
          : [],
      });
      if (plan.version === 6 && mode) {
        plan.residents = mode === 'joint' ? readResidents(form.residents, {
          people: knownCharacters,
          scenes: [...plan.scenes.map(x=>({ id:'@'+x.index,title:x.name })), ...(reqBody.existingLocations||[]).map((x:any)=>({ id:x.sceneId,title:x.title }))],
        }) : [];
      }
      return reqBody?.previewOnly === true &&
        process.env.NODE_ENV !== "production"
        ? {
            plan,
            rawPlan: raw,
            audit: audit ? { ...audit, normalized: plan } : undefined,
          }
        : plan;
    } catch (error) {
      validationError = error instanceof Error ? error.message : String(error);
      previousForm = raw;
      const rejectedForm = raw?.plan || raw;
      console.warn("[runtime-region-plan:validation]", JSON.stringify({
        regionId, attempt: attempt + 1, error: validationError,
        scenes: Array.isArray(rejectedForm?.scenes) ? rejectedForm.scenes.map((scene: any) => ({ sceneIndex: scene?.sceneIndex, name: scene?.name })) : [],
        characters: Array.isArray(rejectedForm?.characters) ? rejectedForm.characters.map((character: any) => ({ characterId: character?.characterId, activityLocations: character?.activityLocations })) : [],
        assignments: Array.isArray(rejectedForm?.sceneCharacterAssignments) ? rejectedForm.sceneCharacterAssignments.map((assignment: any) => ({ characterId: assignment?.characterId, sceneIndex: assignment?.sceneIndex, sceneId: assignment?.sceneId })) : [],
      }));
      if (attempt) throw error;
    }
  }
  throw new Error(validationError || "区域合同校验失败。");
}
