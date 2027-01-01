import {
  appendGlobalImagePromptRules,
  IMAGE2_GLOBAL_QUALITY_PROMPT,
  IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT,
  normalizeTokenStationModelAlias,
} from "./providerUtils";
import { DEFAULT_IMAGE_MODEL } from "../src/config/defaultSettings";
import { applyRuntimePromptPatches } from "./runtimePromptPatches";
import { buildRuntimeMapImagePrompt } from "./routes/sceneRoutes";
import { buildCreatorRegionPlanInput } from "../shared/creatorRegionPlan";
import { buildCreatorRegionPlanPrompt, buildCreatorRegionResearchPrompt } from "./creatorRegionPlan";
import { buildLocationVisualBriefPrompt } from "./locationVisualBriefPrompt";
import { compactSceneImagePrompt } from "./routes/sceneRoutes";
import { summarizeConnectedLocationForVisualBrief } from "../shared/locationVisualBriefContext";
import { buildCreatorVisualBriefRequest } from "../shared/creatorTextRequests";
import { buildCreatorSceneGenerationPlan, creatorSceneModeOptions } from "../src/lib/creatorWorldPlan";

type PromptLayer = {
  id: "action" | "runtime" | "boundary" | "quality";
  label: string;
  text: string;
  applied: boolean;
};

type ImageRequestPreview = {
  method: "POST";
  endpoint: string;
  transport: string;
  model: string;
  outputFormat: "jpeg";
  outputCompression: 95;
  quality: string;
};

type PreviewCall = {
  id: string;
  kind: "text" | "image" | "vision";
  promptId: string;
  label: string;
  apiPath: string;
  prompt: string;
  inputImages: Array<{ label: string }>;
  repeat?: string;
  source?: string;
  basePrompt?: string;
  promptLayers?: PromptLayer[];
  promptCoverage?: "action-template" | "common-image-exit";
  dynamicAdditions?: string[];
  request?: ImageRequestPreview;
  role?:
    | "direct-text-output"
    | "image-prompt-author"
    | "image-generation"
    | "vision-registration";
  roleLabel?: string;
  outputTarget?: string;
  rulebookMode?: "all" | "custom-only";
};

const STEP_LABELS: Record<number, string> = {
  1: "企划与画风",
  2: "区域与空间",
  3: "地点、场景与地图",
  4: "人物与立绘",
  5: "互动与完成",
};

function text(value: unknown, limit = 12000) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function json(value: unknown, limit = 18000) {
  return JSON.stringify(value ?? null).slice(0, limit);
}

function imagePrompt(parts: unknown[]) {
  return parts
    .map((part) => text(part, 2400))
    .filter(Boolean)
    .join("\n");
}

function imageRequestPreview(
  settings: any,
  apiPath: string,
): ImageRequestPreview {
  const imageBaseUrl = text(settings?.imageBaseUrl, 500);
  let transport = text(settings?.imageApiType, 40) || "custom";
  if (transport === "custom") transport = "OpenAI 兼容图片接口";
  const model =
    normalizeTokenStationModelAlias(
      imageBaseUrl,
      text(settings?.imageModel, 120),
    ) || DEFAULT_IMAGE_MODEL;
  return {
    method: "POST",
    endpoint: apiPath,
    transport,
    model,
    outputFormat: "jpeg",
    outputCompression: 95,
    quality: "Image2 quality=high（若供应商支持）",
  };
}

function dynamicImageAdditions(id: string): string[] {
  if (id.startsWith("step1-style-")) {
    return ["实际请求会按 kind 选择场景/人物画风参考图的专用作画句。"];
  }
  if (id.startsWith("step3-scene-")) {
    return [
      "服务端会根据真实场景状态决定是否加入入口连续性、过渡构图或文字重置说明。",
      "连接场景会把真实相邻全景作为图片输入；普通地点通常不带参考图。",
    ];
  }
  if (id === "step4-design-image") {
    return [
      "服务端还会加入抠图用纯色背景、主体留边，以及参考图只锁定人物身份、不继承动作、构图、背景和画风的说明。",
      "开启联网核验时，还会把核验得到的外观信息加入提示词并附带联网图片参考。",
    ];
  }
  if (id === "step4-portraits") {
    return [
      "实际每次会把所选差分动作、舞台身高、抠图底色和当前人物设计图一起发送。",
      "差分模式、数量和动作由按钮参数决定，所以每次重复调用的正文可能不同。",
    ];
  }
  if (id === "step5-state-image") {
    return [
      "真实请求会把动作规划结果压缩成每人一句短动作，并注明图1与人物参考图的对应关系。",
      "人物定位、裁切和贴回由程序处理，不写入 Image2 提示词。",
    ];
  }
  if (id === "step5-runtime-map") {
    return [
      "服务端会把当前区域说明、已登记地点地标和相邻绘卷边缘接图指令加入。",
      "图片完成后还会另调一次视觉模型定位真实地点；那不是图片提示词的一部分。",
    ];
  }
  return [];
}

function classifyCall(
  call: PreviewCall,
): Pick<PreviewCall, "role" | "roleLabel" | "outputTarget"> {
  if (call.kind === "image") {
    return {
      role: "image-generation",
      roleLabel: "图片模型 · 按提示词与参考图生成",
      outputTarget: "输出图片，随后交给程序校验、裁切或保存。",
    };
  }
  if (call.kind === "vision") {
    return {
      role: "vision-registration",
      roleLabel: "视觉模型 · 看图识别并登记",
      outputTarget:
        "输出图片中的可见事实、位置或置信度，交给程序写入结构化数据。",
    };
  }
  if (
    call.id.startsWith("step3-brief-") ||
    call.id.startsWith("step3-map-brief-") ||
    call.id === "step5-state-package"
  ) {
    return {
      role: "image-prompt-author",
      roleLabel: "文字模型 · 为图片模型准备输入",
      outputTarget:
        call.id === "step5-state-package"
          ? "输出逐人物动作与场景安排，下一次图片调用会据此生成状态母图。"
          : call.id.startsWith("step3-map-brief-")
            ? "一次输出全部区域 id 对应的可见景物概述；玩家绘卷画风不经过文字模型。"
            : "输出每个地点的 content 和 lighting；程序插入眼高并保存为 imagePromptHint，随后交给图片模型。",
    };
  }
  return {
    role: "direct-text-output",
    roleLabel: "文字模型 · 直接产出结构化资料",
    outputTarget:
      "输出世界、区域、地点或人物字段，由程序整理并写入当前创作草稿。",
  };
}

function finalizeImageCall(call: PreviewCall, settings: any): PreviewCall {
  const basePrompt = call.prompt.trim();
  const runtimePrompt = applyRuntimePromptPatches(settings, basePrompt, {
    target: "image",
    promptId: call.promptId,
    label: call.label,
    rulebookMode: call.rulebookMode || (
      call.promptId === "character-package-full-state-image"
        ? "custom-only"
        : "all"),
  });
  const qualityDisabled = settings?.disableImage2GlobalQualityPrompt === true;
  const prompt = appendGlobalImagePromptRules(runtimePrompt, !qualityDisabled);
  const runtimeLayerText =
    runtimePrompt === basePrompt
      ? "当前设置没有为这条图片调用追加或替换运行时规则。"
      : runtimePrompt.startsWith(basePrompt)
        ? runtimePrompt.slice(basePrompt.length).trim()
        : `运行时规则替换了动作正文：\n${runtimePrompt}`;
  const dynamicAdditions = dynamicImageAdditions(call.id);
  const promptLayers: PromptLayer[] = [
    { id: "action", label: "动作正文", text: basePrompt, applied: true },
    {
      id: "runtime",
      label: "当前设置的运行时规则",
      text: runtimeLayerText,
      applied: runtimePrompt !== basePrompt,
    },
    {
      id: "boundary",
      label: "统一可见内容边界",
      text: IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT,
      applied: prompt.includes(IMAGE_GLOBAL_VISIBLE_CONTENT_PROMPT),
    },
    {
      id: "quality",
      label: "供应商统一质量提示句",
      text: IMAGE2_GLOBAL_QUALITY_PROMPT,
      applied: prompt.includes(IMAGE2_GLOBAL_QUALITY_PROMPT),
    },
  ];
  return {
    ...call,
    basePrompt,
    prompt,
    promptLayers,
    promptCoverage: "common-image-exit",
    dynamicAdditions,
    request: imageRequestPreview(settings, call.apiPath),
  };
}

function makeCall(
  call: Omit<PreviewCall, "inputImages"> & {
    inputImages?: Array<{ label: string }>;
  },
): PreviewCall {
  return { ...call, inputImages: call.inputImages || [] };
}

export function buildCreatorPromptPreview(body: any) {
  const scenario = body?.scenario || {};
  const settings = body?.settings || {};
  const step = Math.min(5, Math.max(1, Math.round(Number(body?.step) || 1)));
  const actionId = text(body?.actionId, 100);
  const instruction = text(body?.instruction, 2000);
  const phase = text(body?.phase, 40);
  const targetRegionId = text(body?.targetRegionId, 100);
  const brief = scenario.creativeBrief || {};
  const regions = Array.isArray(scenario.mapRegions) ? scenario.mapRegions : [];
  const locations = Array.isArray(scenario.presetLocations)
    ? scenario.presetLocations
    : [];
  const profiles = Array.isArray(scenario.characterProfiles)
    ? scenario.characterProfiles
    : [];
  const roster = Array.isArray(brief.characterRoster)
    ? brief.characterRoster
    : [];
  const targetRegions = targetRegionId
    ? regions.filter((region: any) => region.id === targetRegionId)
    : regions;
  const calls: PreviewCall[] = [];
  const notes: string[] = [
    "创作者文字设计任务在同一次请求中提供 web_search，由模型按需使用；已保存研究仅作参考。检索记录以服务商返回的调用状态为准，纯图片生成和图后坐标登记不直接联网。",
    "图片卡里的主提示词已经展开当前设置规则、统一可见内容边界和质量句；参考图、尺寸和供应商参数会单独列出。",
    "标记为‘运行时补充’的内容依赖这次真正执行时才产生的区域、人物状态、入口或差分数据，因此只显示补充合同，不假装编造一段不存在的最终正文。",
    "右侧创作对话另有 /api/creator-assistant-chat：它先理解玩家命令，必要时读取项目资料或图片，再决定是否执行当前步骤；下面展示的是执行阶段实际对应的动作提示词。",
  ];
  const add = (call: PreviewCall) => {
    const classifiedCall = { ...call, ...classifyCall(call) };
    calls.push(
      classifiedCall.kind === "text"
        ? {
            ...classifiedCall,
            prompt: applyRuntimePromptPatches(settings, classifiedCall.prompt, {
              target: "text",
              promptId: classifiedCall.promptId,
              label: classifiedCall.label,
              rulebookMode: classifiedCall.rulebookMode,
            }),
            promptCoverage: "action-template",
          }
        : classifiedCall.kind === "image"
          ? finalizeImageCall(classifiedCall, settings)
          : { ...classifiedCall, promptCoverage: "action-template" },
    );
  };
  const include = (id: string) => !actionId || actionId === id;
  const worldContext = [
    "世界名称：" + (text(scenario.title, 120) || "未命名世界"),
    "创作者原话：" + (text(brief.wish, 1800) || "无"),
    "世界概览：" +
      (text(brief.planText || scenario.systemPrompt, 7000) || "无"),
    "玩家身份：" + (text(scenario.playerIdentity, 600) || "无"),
    "本次补充：" + (instruction || "无"),
  ].join("\n");

  if (step === 1) {
    if (include("step1-generate-plan"))
      add(
        makeCall({
          id: "step1-generate-plan",
          kind: "text",
          promptId: "world-card-creator",
          label: "生成世界设定草稿",
          apiPath: "/api/generate-creative-world-plan",
          prompt: [
            "把创作者的简单想法整理成一份可继续修改的中文世界概览。只写已经成立的世界事实、玩家身份、人物与区域的整体构成；不列完整人物和地点名单，不预写故事、任务、开场和结局。",
            worldContext,
            "返回 JSON：planText、recommendedRegionCount、recommendedCharacterCount、各自理由和 notes。",
          ].join("\n\n"),
          source: "buildCreativePlanPrompt",
        }),
      );
    if (include("step1-apply-plan"))
      add(
        makeCall({
          id: "step1-apply-plan",
          kind: "text",
          promptId: "apply-creative-plan",
          label: "生成文字方向 / 应用企划",
          apiPath: "/api/apply-creative-world-plan",
          prompt: [
            "把已经确认的世界概览拆成世界卡实际字段。只整理标题、简介、玩家身份、世界规则、场景画风文字、地点设计原则和人物画风文字；不要在这里创建具体区域、地点、人物名单或剧情。",
            worldContext,
            "当前世界卡：" + json(scenario, 14000),
            "返回合法 JSON，不要 Markdown。",
          ].join("\n\n"),
          source: "buildApplyCreativePlanPrompt",
        }),
      );
    if (include("step1-style-images")) {
      add(
        makeCall({
          id: "step1-style-scene",
          kind: "image",
          promptId: "generate-creator-concept-image",
          label: "场景画风参考图",
          apiPath: "/api/generate-creator-concept-image",
          prompt: imagePrompt([
            "生成一张场景画风参考图。",
            "场景画风：" + (text(scenario.imagePrompt, 600) || "尚未填写。"),
            "画面主题：" +
              (text(brief.sceneConceptPrompt || scenario.description, 600) ||
                "当前世界最有代表性的环境。"),
            "画面中不出现人物、文字或标注。",
          ]),
          repeat: "点击一次生成一张；选择全部时与人物画风参考并发。",
          source: "buildCreatorConceptImagePrompt",
        }),
      );
      add(
        makeCall({
          id: "step1-style-character",
          kind: "image",
          promptId: "generate-creator-concept-image",
          label: "人物画风参考图",
          apiPath: "/api/generate-creator-concept-image",
          prompt: imagePrompt([
            "生成单个的完整人物立绘图。",
            "人物画风：" +
              (text(
                scenario.characterArtStyle?.prompt ||
                  scenario.characterArtGuide,
                800,
              ) || "尚未填写。"),
          ]),
          repeat: "点击一次生成一张；选择全部时与场景画风参考并发。",
          source: "buildCreatorConceptImagePrompt",
        }),
      );
    }
  }

  if (step === 2 && include("step2-plan-regions")) {
    const input = buildCreatorRegionPlanInput(scenario, String(body?.instruction || ""));
      add(makeCall({
        id: "step2-research-regions", kind: "text", promptId: "map-creator",
        label: "确定区域清单与范围", apiPath: "/api/generate-map-region-plan",
      prompt: buildCreatorRegionResearchPrompt(input), source: "buildCreatorRegionResearchPrompt（与实际请求共用）",
    }));
    add(
      makeCall({
        id: "step2-plan-regions",
        kind: "text",
        promptId: "map-creator",
          label: "按清单补全风貌、连接与白模",
        apiPath: "/api/generate-map-region-plan",
          prompt: buildCreatorRegionPlanPrompt({ ...input, regionCatalog: scenario.creativeBrief?.regionCatalog || {
            regions: [], mapSpaces: [], review: { notes: ["运行时注入第一段实际区域清单；空数组仅为预览占位，不是零区域要求。"] },
          } }),
        source: "buildCreatorRegionPlanPrompt（与实际请求共用）",
      }),
    );
  }
    if (step === 2) notes.push("同一个按钮分两段：第一段确定结构化区域清单，按需检索（完整同人与未指定来源的新世界必须检索）；清单保存到工程后，第二段不再联网或改名单，只补风貌、连接与白模。可先确认清单；失败后输入未变则只续跑第二段。已改变输入的旧清单不会复用；预览中旧清单只作格式对照。来源记录不等于事实已全部核实。");

  if (step === 3) {
    if (include("step3-design-locations")) {
      const expansionTargets =
        phase === "locations" ? targetRegions : targetRegions.slice(0, 1);
      expansionTargets.forEach((region: any, index: number) =>
        add(
          makeCall({
            id: "step3-expand-" + (region.id || index),
            kind: "text",
            promptId: "map-creator",
            label: "设计区域地点：" + (region.name || "当前区域"),
            apiPath: "/api/expand-map-region-locations",
            prompt: [
              "按当前缺少地点的区域并发补齐地点文字、稳定视觉事实和区域内部连接，不重做第二步区域地图，不生成图片，不写剧情。地点设计阶段登记 visualFacts、connectionRole 和 connectionCandidateRegionIds；随后同一个‘设计地点与连接’操作会统一建立全世界具体路线和跨空间入口。",
              "创作者选择的每区域场景数量范围：" +
                json({
                  min: scenario.creativeBrief?.regionLocationCountMin ?? 3,
                  max: scenario.creativeBrief?.regionLocationCountMax ?? 5,
                }) +
                "。每个区域可在范围内按实际需要自行决定数量。",
              "作者的地点设计要求（本次地点文字设计的直接约束，优先级最高）：" +
                (text(scenario.locationDesignGuide, 1600) || "无。"),
              "地点必须返回名称、简短说明、观看位置、主要空间结构、少量可见物、可见空间延续、connectionRole（leaf / ordinary / hub）和可选入口候选。visualFacts 不写天气、时间、人物、邻近地点或路线；generationMode 在本阶段统一为 text。",
              worldContext,
              "目标区域：" + json(region),
              "区域已有地点：" +
                json(
                  locations.filter(
                    (location: any) => location.regionId === region.id,
                  ),
                ),
              "返回 locations 和 notes 的合法 JSON。",
            ].join("\n\n"),
            repeat: "每个缺少地点的区域各调用一次。",
            source: "expand-map-region-locations route prompt",
          }),
        ),
      );
      if (!expansionTargets.length) notes.push("当前没有可预览的目标区域。");
    }
    if (include("step3-build-connections")) {
      targetRegions.forEach((region: any, index: number) =>
        add(
          makeCall({
            id: "step3-build-connections-" + (region.id || index),
            kind: "text",
            promptId: "map-creator",
            label: "规划区域动线：" + (region.name || "当前区域"),
            apiPath: "/api/generate-map-blueprint-draft",
            prompt: [
              "只规划当前区域内部的直接相邻关系，并为第二步已经确认的每个邻区选择一个本区域入口；不改地点，不设计其他区域内部路线，不生成图片或剧情。独立房间、店铺和住宅不充当无关地点的必经走廊；共享、开放和过渡空间可以承担分流。每个地点最多3个出口，优先1到2个，只有必要时才用第3个；保持可达，能少连就少连，不为回环增加路线。",
              "当前区域：" + json(region),
              "本区域地点：" +
                json(
                  locations.filter(
                    (location: any) => location.regionId === region.id,
                  ),
                ),
              "全部已确认区域关系：" +
                json(
                  regions.map((item: any) => ({
                    id: item.id,
                    connectedRegionIds: item.connectedRegionIds || [],
                    parentRegionId: item.parentRegionId,
                    parentRegionIds: item.parentRegionIds,
                  })),
                ),
              "地点设计要求：" +
                (text(scenario.locationDesignGuide, 1200) || "无"),
              "返回本区域 routePairs、neighborEndpoints 和 notes 的合法 JSON。程序只验收区域内部可达、出口上限与入口齐全，然后把各区域选择的端点配对；不重铺内部路线。",
            ].join("\n\n"),
            repeat:
              "每个区域并发调用一次；只有未通过结构检查的区域再局部修正一次。",
            source: "generate-map-blueprint-draft regional connection prompt",
          }),
        ),
      );
    }
    if (include("step3-location-visual-briefs")) {
      targetRegions.forEach((region: any, index: number) => {
        const regionLocations = locations.filter(
          (location: any) => location.regionId === region.id,
        );
        if (!regionLocations.length) return;
        add(
          makeCall({
            id: "step3-brief-" + (region.id || index),
            kind: "text",
            promptId: "location-visual-briefs",
            label: "生成地点图片句：" + (region.name || "当前区域"),
            apiPath: "/api/generate-location-visual-briefs",
            prompt: buildLocationVisualBriefPrompt({
              title: scenario.title,
              description: scenario.description,
              worldSetting: scenario.systemPrompt,
              worldImageStyle: scenario.imagePrompt,
              worldTimeOfDay: scenario.worldTimeOfDay,
              worldSourceMode: scenario.creativeBrief?.worldSourceMode,
              worldSourceName: scenario.creativeBrief?.worldSourceName,
              locationDesignGuide: scenario.locationDesignGuide,
              targetRegion: region,
              generationInstruction: instruction,
              locations: buildCreatorVisualBriefRequest({
                scenario, targetRegion: region, locations: regionLocations,
              }).locations,
            }),
            rulebookMode: "custom-only",
            repeat:
              "该区域 " +
              regionLocations.length +
              " 个地点一次返回多条图片句。",
            source: "buildLocationVisualBriefPrompt",
          }),
        );
      });
    }
    if (include("step3-scenes")) {
      if (targetRegions.length) {
        add(
          makeCall({
            id: "step3-map-brief-all",
            kind: "text",
            promptId: "illustrated-map-visual-briefs",
            label: "一次整理全部区域的俯视地图说明",
            apiPath: "/api/generate-illustrated-map-visual-briefs",
            prompt: [
              "一次理解全部已经确认的区域和地点资料，为每个区域 id 返回关键地标短句和普通背景短句，程序机械拼成一段地图尺度的简短自然描述。",
              "全部地点只是帮助理解区域的素材，不逐地点列出。只保留俯视地图上可见的主要地貌、关键建筑和大致位置关系；同类森林、道路和空地合并概括，室内陈设全部省略。",
              "不同类型的关键建筑要分别保留，每一种性质不同的关键地标单独用一句短话说明，不能把店铺和宅邸合并。程序会从地点名提供不带专名的 mapTypeHint；店铺、神社、村落、宅邸、瀑布和湖泊等普通地标类型要保留，但人物、种族、组织和作品专名必须删除。",
              "程序还会把每区必保留的普通地标汇总为 requiredLandmarkTypes；来自不同地点的宅邸和店铺必须写成两座不同建筑，不能合成一座‘宅邸兼店铺’。",
              "店铺、宅邸、宗教建筑和聚落汇总为 independentLandmarkTypes，每个 landmarkSentences 项目只描述其中一种；瀑布、湖泊、森林、道路和地形统一写进一个 backgroundSentence。",
              "专有地点名要结合世界资料、场景资料和确实存在的公共视觉共识，翻译成普通画师能理解的建筑或地貌；没有依据时使用保守的普通类型，不猜具体风格。",
              "直接说画面里有什么，不写成地理报告；不用‘广大、沿途分布、有限道路’等概括，也不把瘴气、幽暗、神秘或危险等气氛评价当作地图主体。最后只用一句话合并普通森林和道路。",
              "全部区域：" + json(targetRegions),
              "全部地点：" + json(locations),
              "返回 briefs[{id,landmarkSentences,backgroundSentence}] 和 notes 的合法 JSON；程序随后生成 mapDescription。",
            ].join("\n\n"),
            inputImages: [],
            repeat:
              "全部区域只调用一次；每区只返回一段地图概述，漏项由程序使用已有可见资料机械补齐，玩家绘卷画风原样交给图片模型。",
            source: "buildIllustratedMapVisualBriefPrompt",
          }),
        );
      }
      const generationPlan = locations.length
        ? buildCreatorSceneGenerationPlan(locations, scenario.mapPortals || [], { allowDisconnected: true, ...creatorSceneModeOptions(scenario) })
        : { connectorTasks: [] };
      locations.slice(0, 60).forEach((location: any, index: number) => {
        const locationPrompt =
          location.imagePromptHint ||
          location.description ||
          "画出" + (location.name || "当前地点") + "。";
        const acceptedAssembly = settings.enablePanorama !== false;
        const connector = generationPlan.connectorTasks.find(task => task.locationId === location.id);
        const references = connector ? [...new Set([connector.leftLocationId, connector.rightLocationId])].map(id => {
          const endpoint = locations.find((item: any) => item.id === id)!;
          return { sceneId: id, description: summarizeConnectedLocationForVisualBrief(endpoint) };
        }) : undefined;
        add(
          makeCall({
            id: "step3-scene-" + (location.id || index),
            kind: "image",
            promptId: "generate-scene-image",
            label: "生成地点全景：" + (location.name || "未命名地点"),
            apiPath: "/api/generate-scene-image",
            prompt: compactSceneImagePrompt({
              settings,
              scenarioImagePrompt: scenario.imagePrompt,
              scene: {
                imagePrompt: locationPrompt,
                state: { flags: {} },
              },
              creatorImageMode: acceptedAssembly ? "panorama" : undefined,
              connectorReferences: references,
            }),
            rulebookMode: acceptedAssembly ? "custom-only" : "all",
            inputImages:
              location.generationMode === "connector"
                ? (references.length === 1 ? [{ label: "相邻地点真实全景" }] : [{ label: "左侧真实全景" }, { label: "右侧真实全景" }])
                : [],
            repeat:
              location.generationMode === "connector"
                ? `等待${references.length === 1 ? "相邻地点" : "两个端点"}真实全景后，用${references.length === 1 ? "一" : "两"}张参考图调用一次。`
                : "每个缺少图片的普通地点调用一次。",
            source: "buildOpeningSceneImagePrompt + compactSceneImagePrompt",
          }),
        );
      });
      if (!locations.length)
        notes.push("当前没有地点，因此还没有全景图片调用。");
      if (targetRegions.length) {
        const hasMapStyle = Boolean(scenario.illustratedMapArtReferenceImage);
        add(makeCall({
          id: "step3-map-seed",
          kind: "image",
          promptId: "runtime-region-map-image",
          label: "大地图首块：画风与区域内容",
          apiPath: "/api/generate-runtime-region-map-image",
          prompt: buildRuntimeMapImagePrompt(
            { name: targetRegions[0].name, mapPrompt: "本区域的主要地貌、道路与建筑。" },
            [], [], scenario.illustratedMapArtGuide || scenario.imagePrompt || "", hasMapStyle, scenario.creativeBrief?.worldSourceName || "",
          ),
          inputImages: hasMapStyle ? [{ label: "当前大地图画风参考图（仅绘制方式与配色）" }] : [],
          repeat: "每个没有邻边的新地图起点；已指定为首块的锚图直接采用，不进行这次生图。",
          source: "buildRuntimeMapImagePrompt",
        }));
        add(makeCall({
          id: "step3-map-neighbors",
          kind: "image",
          promptId: "runtime-region-map-image",
          label: "大地图后续图块：真实邻边延续",
          apiPath: "/api/generate-runtime-region-map-image",
          prompt: buildRuntimeMapImagePrompt(
            { name: targetRegions[0].name, mapPrompt: "本区域的主要地貌、道路与建筑。" },
            [], ["left"], scenario.illustratedMapArtGuide || scenario.imagePrompt || "", false, scenario.creativeBrief?.worldSourceName || "",
          ),
          inputImages: [{ label: "一张透明画布，包含实际相邻地图的接触边" }],
          repeat: "有邻边的图块只读取真实邻边，不再附加画风图或整张锚图。具体邻边在生成时确定。",
          source: "buildRuntimeMapImagePrompt",
        }));
      }
    }
  }

  if (step === 4) {
    if (include("step4-roster"))
      add(
        makeCall({
          id: "step4-roster-regional",
          kind: "text",
          promptId: "character-roster-regional-batch",
          label: "逐区查漏人物证据",
          apiPath: "/api/generate-character-roster",
          prompt: [
            "这是人物名单设计的逐区域查漏阶段：每个区域使用一个独立请求，只提供哪些人物被当前区域或地点直接支持的证据；区域可以返回空名单。同一阶段所有独立区域一次全部启动。",
            "这里只帮助后续统一名单避免漏人，不给人物绑定区域或流动类型，也不安排具体活动地点、权重、作息、完整档案、任务或出场顺序。",
            worldContext,
            "区域：" + json(regions),
            "地点证据目录：" +
              json(
                locations.map((location) => ({
                  id: location.id,
                  name: location.name,
                  regionId: location.regionId,
                  role: location.role,
                  description: String(location.description || "").slice(0, 110),
                })),
              ),
            "现有名单：" + json(roster),
            "每次只返回当前区域的一项 regionalCharacterPlans 合法 JSON。",
          ].join("\n\n"),
          repeat: "每个区域独立调用，同一阶段全部启动。",
          source: "buildCharacterRosterRegionalBatchPrompt",
        }),
      );
    if (include("step4-roster"))
      add(
        makeCall({
          id: "step4-roster-global",
          kind: "text",
          promptId: "character-roster-global-synthesis",
          label: "统一确定人物名单",
          apiPath: "/api/generate-character-roster",
          prompt: [
            "全部区域查漏完成后，读取世界观、完整区域与地点、区域证据和创作者本次偏好，从全世界统一决定一张普通人物名单。",
            "不区分区域人物、世界人物、固定人物或流动人物，也不绑定 homeRegionId；区域允许没有专属人物。",
            "返回完整 fresh roster，不锁定旧名单；这一阶段仍不安排具体活动地点。",
            worldContext,
            "区域：" + json(regions),
            "地点：" + json(locations),
            "目标最低人数：" +
              (Number(brief.characterCount) || profiles.length || 5),
            "返回紧凑的统一人物表 r 和说明 n 合法 JSON。",
          ].join("\n\n"),
          repeat: "区域查漏全部通过后，全局调用一次。",
          source: "buildCharacterRosterGlobalSynthesisPrompt",
        }),
      );
    if (include("step4-locations"))
      add(
        makeCall({
          id: "step4-locations-character",
          kind: "text",
          promptId: "character-world-location-plan",
          label: "逐人物查看全图选点",
          apiPath: "/api/generate-character-location-plan",
          prompt: [
            "每个人物单独查看完整世界地图，根据自己的身份、性格、职责、关系和行动方式选择 3 到 12 个合理活动场景。跨区域活动在这里自然决定。",
            "每个选择标记为不可移动的核心地点 a，或可在同一区域整理的普通活动地点 f，同时给出权重和少量必要核心作息。",
            worldContext,
            "区域：" + json(regions),
            "地点：" + json(locations),
            "当前人物：" +
              json(roster[0] || profiles[0] || { name: "当前人物" }),
            "返回当前人物的 p、s、n 合法 JSON。",
          ].join("\n\n"),
          repeat: "每位人物独立调用一次，同一阶段全部启动。",
          source: "buildCharacterWorldLocationPlanPrompt",
        }),
      );
    if (include("step4-locations"))
      add(
        makeCall({
          id: "step4-locations-capacity",
          kind: "text",
          promptId: "character-location-capacity-relocation",
          label: "修正区域容量溢出",
          apiPath: "/api/generate-character-location-plan",
          prompt: [
            "只有逐人物选点造成某个区域的总名额超过该区域场景数乘以 4 时才调用。",
            "从溢出区域中优先选择低权重非核心名额，搬到人物确实适合的其他区域场景；不得删除、复制或移动核心名额，总活动次数保持不变。",
            worldContext,
            "实际执行时注入区域容量、完整场景索引和按权重排序的可迁移名额。",
            "返回最少量 m 搬迁动作和 n 合法 JSON。",
          ].join("\n\n"),
          repeat:
            "条件调用：没有区域溢出时为 0 次；有溢出时全局调用一次，失败只修复一次。",
          source: "buildCharacterCapacityRelocationPrompt",
        }),
      );
    if (include("step4-locations"))
      add(
        makeCall({
          id: "step4-locations-region",
          kind: "text",
          promptId: "region-character-consolidation",
          label: "按区域整理人物名额",
          apiPath: "/api/generate-character-location-plan",
          prompt: [
            "逐人物选点全部完成后，每个有名额的区域独立整理本区场景。跨区域关系已经确定，不能增加或减少任何人物在本区的次数。",
            "保留全部核心地点 a，只移动普通名额 f；优先移动低权重项，在地点关系合理的前提下尽可能组成三人场景，余数允许 2 人或 4 人，无法避免时保留 1 人。真正换场景时重新评估权重。",
            "程序会直接列出每个场景已有多少核心人物、核心人物是谁，以及还可容纳多少普通名额；容量为 0 的场景不能再放 slot。验收会一次汇总遗漏、重复、越界、权重和超员问题，失败区域只把完整问题交给一次局部修正。",
            "逐人物地点名额：将在前一批调用完成后注入。",
            "本区场景：" +
              json(
                locations.filter(
                  (location) => location.regionId === regions[0]?.id,
                ),
              ),
            "返回本区每个 slotId 的目标场景与新权重 m，以及 n 合法 JSON。",
          ].join("\n\n"),
          repeat:
            "每个有选点结果的区域独立调用一次，同一阶段全部启动；失败区域只局部修复一次。",
          source: "buildRegionCharacterConsolidationPrompt",
        }),
      );
    const profile = profiles[0] || roster[0] || { name: "当前人物" };
    if (include("step4-dossiers"))
      add(
        makeCall({
          id: "step4-dossiers",
          kind: "text",
          promptId: "character-dossier",
          label: "生成人物档案：" + (profile.name || "当前人物"),
          apiPath: "/api/generate-character-dossiers",
          prompt: [
            "把人物整理成可以反复表演的人物档案。写清触发条件、可见反应、说话方式、认知边界、稳定外观和少量不可避免的核心作息；不安排未来剧情。",
            worldContext,
            "当前人物：" + json(profile),
            "人物活动地点：" +
              json(
                locations.filter(
                  (location: any) =>
                    location.id === profile.primaryLocationId ||
                    profile.frequentLocationIds?.includes(location.id),
                ),
              ),
            "返回完整人物档案 JSON。",
          ].join("\n\n"),
          repeat:
            "每位未完成人物各调用一次，当前名单 " +
            Math.max(roster.length, profiles.length) +
            " 位。",
          source: "buildCharacterDossierPrompt",
        }),
      );
    if (include("step4-design-image"))
      add(
        makeCall({
          id: "step4-design-image",
          kind: "image",
          promptId: "generate-character-design-image",
          label: "生成人设图：" + (profile.name || "当前人物"),
          apiPath: "/api/generate-character-design-image",
          prompt: imagePrompt([
            "生成单个的完整人物立绘图。",
            scenario.creativeBrief?.worldSourceMode === "fanwork" &&
            text(scenario.creativeBrief?.worldSourceName, 120)
              ? "角色是《" +
                text(scenario.creativeBrief?.worldSourceName, 120) +
                "》中的" +
                (profile.name || "当前人物") +
                "。"
              : "角色是" + (profile.name || "当前人物") + "。",
            profile.appearance ||
              profile.visualPrompt ||
              profile.description ||
              "根据当前人物档案表现外观。",
            "人物统一画风：" +
              (scenario.characterArtStyle?.prompt ||
                scenario.characterArtGuide ||
                "保持当前画风") +
              "。",
            "从头到脚完整，四周留白，不画场景或其他人物。",
          ]),
          repeat: "按创作者勾选的人物逐个调用。",
          inputImages: [
            ...(scenario.characterArtStyle?.referenceImages?.some((reference: any) => reference.image || reference.cutoutImage)
              ? [{ label: "当前采用的第一张人物画风参考图" }]
              : []),
            { label: "本人的设计参考图（已上传或联网取得时，最多三张）" },
          ],
          source: "buildCharacterVisualPrompt",
        }),
      );
    if (include("step4-portraits"))
      add(
        makeCall({
          id: "step4-portraits",
          kind: "image",
          promptId: "generate-character-portrait-variants",
          label: "生成互动立绘：" + (profile.name || "当前人物"),
          apiPath: "/api/generate-character-portrait-variants",
          prompt: imagePrompt([
            "为" + (profile.name || "当前人物") + "生成一张互动状态立绘。",
            "只表现一个清楚的可见动作或表情，保持人设图中的脸、发型、体型和服装不变。",
            "人物完整，不加入场景和其他人物。",
          ]),
          inputImages: [{ label: "当前人物设计图" }],
          repeat: "每人按目标数量重复 1 到 8 次。",
          source: "buildPortraitVariantPrompt",
        }),
      );
  }

  if (step === 5) {
    add(
      makeCall({
        id: "step5-state-package",
        kind: "text",
        promptId: "character-state-package",
        label: "规划人物状态包",
        apiPath: "/api/generate-character-state-package",
        prompt:
          "读取当前空全景和人物档案，决定每个人物在场景中的可见位置与动作，并保持人物互不遮挡。不要改变空场景的样式、构图和光线；裁切、坐标和贴片清理由程序处理。",
        inputImages: [{ label: "第三步空全景" }, { label: "人物设计图" }],
        repeat: "按需要放置人物的场景重复调用。",
        source: "buildCharacterStatePlanPrompt",
      }),
    );
    add(
      makeCall({
        id: "step5-state-image",
        kind: "image",
        promptId: "character-package-full-state-image",
        label: "绘制场景人物状态母图",
        apiPath: "/api/generate-character-state-package",
        prompt: imagePrompt([
          "以图1为唯一画布，只在图1中添加已经规划的人物。",
          "保持图1的尺寸、镜头、构图、空间、光影和色调不变，不重画背景。",
          "人物外观以各自参考图为准，每个人只表现一句简短动作。",
          "不得增加其他人物或无关主体；人物完整出现，彼此不遮挡。",
        ]),
        inputImages: [{ label: "第三步空全景" }, { label: "人物设计图" }],
        repeat: "按状态包需要生成；之后程序定位人物并裁切同位置矩形场景贴片。",
        source: "buildReverseFullStatePrompt",
      }),
    );
    add(
      makeCall({
        id: "step5-hotspots",
        kind: "vision",
        promptId: "place-opening-hotspots",
        label: "识别入口与热点位置",
        apiPath: "/api/place-opening-hotspots",
        prompt:
          "只根据真实全景识别画面里看得见的门、路、桥、入口或互动对象，返回位置和置信度。不要编造图片中没有的对象，不写剧情。",
        inputImages: [{ label: "真实场景全景" }],
        repeat: "每个有相邻地点或互动对象的场景各调用一次。",
        source: "placeOpeningHotspots",
      }),
    );
    add(
      makeCall({
        id: "step5-runtime-map",
        kind: "image",
        promptId: "runtime-region-map-image",
        label: "生成区域俯视角插画",
        apiPath: "/api/generate-runtime-region-map-image",
        prompt: imagePrompt([
          "保持输入图中已有内容不变，禁止修改任何已有内容。只补全透明区域。",
          "画一张具体名称区域的俯视地图。",
          "使用文字模型一次返回的对应区域可见景物描述。",
          "自然地形铺满画面四边。",
          scenario.illustratedMapArtGuide || scenario.imagePrompt || "",
          "不要文字、标记、界面、人物或边框。",
        ]),
        repeat: "每个需要绘卷地图的区域各调用一次。",
        source: "buildRuntimeMapLandmarkPrompt",
      }),
    );
    notes.push(
      "第五步的一个按钮会串起文字规划、图片生成、视觉识别和本地贴片处理；这些不是同一条提示词。",
    );
  }

  return {
    step,
    stepLabel: STEP_LABELS[step],
    ...(actionId ? { actionId } : {}),
    actionLabel: actionId || "本步骤全部动作",
    willCallProvider: false as const,
    calls,
    notes,
  };
}
