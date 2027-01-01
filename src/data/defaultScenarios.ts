import type { RoundData, Scenario } from "../types/game";

import gensokyoWarmPanoramaCover from "../assets/gensokyo-warm-panorama-cover.png";
import megastructureRingPlatformCover from "../assets/megastructure-ring-platform-cover.png";
import megastructureDoctorReference from "../assets/megastructure-doctor-reference.png";
import megastructureElaineReference from "../assets/megastructure-elaine-reference.png";
import megastructureKashiwagiReference from "../assets/megastructure-kashiwagi-reference.png";
import megastructureStyleReference from "../assets/megastructure-style-reference.png";
import megastructureYouthGearReference from "../assets/megastructure-youth-gear-reference.png";

const cyberNeonSystemPrompt = `
【世界观】
2077 年，海雾城被巨型企业、义体诊所、地下帮派和城市级监控 AI 共同切割。天空常年被广告云和酸雨遮住，街区之间用高架磁轨、废弃服务隧道、霓虹招牌和黑市数据节点连接。城市表面是娱乐场、诊所和企业塔楼，真正的权力藏在服务器冷库、债务合同和被删除的身份档案里。

【主要角色】
- Zero：玩家角色，地下黑客兼潜入者，擅长破解门禁、追踪数据残影和读取义体日志。Zero 冷静但并不麻木，会被细节触动。
- 林鸢：匿名雇主，只通过加密语音和失真的蓝色人像出现。她声称失踪的军用 AI 核心会决定整座城的下一次清洗。
- 米娅：街头义体医生，掌握黑市义体维修和企业追捕名单。她可能帮你，也可能隐瞒关键代价。
- 白噪声：企业安全部的追踪程序，表现为城市摄像头里反复出现的白色像素裂痕和无脸安保人形。

【剧情规则】
玩家要调查失踪的军用 AI 核心“阿刻戎”。每回合都必须给出具体地点、环境变化、角色反应、可检查的物件或可进入的空间。不要把答案直接告诉玩家，要让线索来自物品摆放、光源方向、屏幕反光、人物视线、地面积水、门缝、弹孔、线缆走向等画面细节。

【互动推进规则】
如果启用线索推进模式，每回合最后生成 4 个短选项，只有一个选项能真正推进主线；其他 3 个选项只给轻量反馈，不进入新回合。正确选项必须能被最后一张图里的视觉细节暗示，但不要在文本中直说答案。错误反馈要短，像试探失败或发现线索不匹配，不要写成新的剧情分支。

【文字风格】
使用简体中文。氛围是赛博朋克、悬疑、潜入、互动叙事。段落要有节奏，既有感官描写，也有可推理的空间信息。保持第二人称或贴近玩家视角。
`.trim();

const cyberNeonImagePrompt = `
赛博朋克雨夜城市。霓虹映在湿地面上，窄巷里有诊所、广告屏和地下黑客据点。
`.trim();

const gensokyoSystemPrompt = `
【世界观】
这里是东方 Project 的幻想乡同人世界观卡。幻想乡由博丽大结界与外界隔开，妖怪、人类、神明、妖精、亡灵、魔法使等共同生活在一个既日常又充满弹幕规则的幻想世界里。

【起点】
玩家最初的位置是博丽神社。这里只是玩家进入幻想乡的起点，不是固定主线的开端；后续叙事应根据玩家观察、框选、进入或自由输入自然展开。可以描写鸟居、石阶、赛钱箱、神社本殿、树林、山风、符纸、御币、远处村落或山景，但不要把任何固定异变、固定案件或固定拯救任务强加给玩家。

【角色与场景规则】
- 保持东方 Project 已有人物和地点的基本气质，不要 OOC。角色可以出现或被提及，但不要强行让所有人一开始登场。
- 博丽灵梦应保持神社巫女的自在、直接、慵懒但可靠的气质；雾雨魔理沙应保持开朗、好奇、行动派的魔法使气质。其他人物也要尊重原作印象。
- 场景可以自然扩展到人间之里、魔法森林、雾之湖、红魔馆、妖怪之山、命莲寺、永远亭、白玉楼等幻想乡地点，但只有在玩家行动或框选进入时才展开新地点。
- 可以有日常、偶遇、轻微异常、节日气氛、弹幕玩笑、委托或探索线索，但要让玩家行动决定方向。

【互动规则】
这是互动场景平台，不是单张角色卡。玩家会通过框选画面区域、选择观察/进入、或自由输入来推动场景。若玩家选择进入某个可通行区域，就生成与原画面有关联的新地点；若玩家观察或做普通互动，就留下有价值的场景信息、人物反应或幻想乡风味细节。

【文字风格】
使用简体中文。语气要有东方同人的轻盈幻想感，画面感充足，信息量适中，避免严肃黑暗叙事压过幻想乡的日常与灵动。每回合都给玩家可观察、可框选、可继续互动的具体画面元素。
`.trim();

const gensokyoImagePrompt = `
干净整洁的动漫厚涂，色彩明快柔和。
`.trim();

const gensokyoCharacterArtGuide = `
干净整洁的动漫厚涂，色彩明快柔和。
`.trim();

const gensokyoCharacterProfiles: NonNullable<Scenario["characterProfiles"]> = [
  {
    id: "char_reimu",
    name: "博丽灵梦",
    identity: "博丽神社的巫女",
    appearance: "黑色长发，头顶巨大红色蝴蝶结；红白巫女服，宽大白色分离袖，红色长裙，黄色领结与御币。",
    visualPrompt: "黑色长发，大红蝴蝶结，红白巫女服，分离袖，手持御币。",
    personality: "自在、直接、略显慵懒；面对真正的异常时可靠而果断。",
    speakingStyle: "简短直接，偶尔嫌麻烦。",
    importance: "key",
    artProfile: {
      selectedReferenceId: "char_reimu_video_v4",
      visualPrompt: "黑色长发，大红蝴蝶结，红白巫女服，分离袖，手持御币。",
    },
    referenceImages: [
      {
        id: "char_reimu_video_v4",
        image: "/generated-images/character_design_1785409291693_675992c85981e749.png",
        cutoutImage: "/generated-images/breach_portrait_cutout_1785409292506_d12cad6ab631d941.png",
        note: "博丽灵梦·现有正式人设",
        usage: "identity",
      },
    ],
    portraitVariants: [
      {
        id: "recording_reimu_surprised_v2",
        label: "惊讶·后退",
        mood: "惊讶",
        image: "/generated-images/character_portrait_1785410342399_2a0649d4c7bc2fa8.png",
        cutoutImage: "/generated-images/breach_portrait_cutout_1785410343253_3d357b98c9458b56.png",
        sourceReferenceImageId: "char_reimu_video_v4",
        note: "现有正式人设的透明立绘差分",
      },
      {
        id: "recording_reimu_displeased_v2",
        label: "嫌弃·抱臂",
        mood: "嫌弃",
        image: "/generated-images/character_portrait_1785410343263_fd8a14b058784b7c.png",
        cutoutImage: "/generated-images/breach_portrait_cutout_1785410343977_2cf85868347534ba.png",
        sourceReferenceImageId: "char_reimu_video_v4",
        note: "现有正式人设的透明立绘差分",
      },
      {
        id: "recording_reimu_neutral_v2",
        label: "平静·持御币",
        mood: "平静",
        image: "/generated-images/character_design_1785409291693_675992c85981e749.png",
        cutoutImage: "/generated-images/breach_portrait_cutout_1785409292506_d12cad6ab631d941.png",
        sourceReferenceImageId: "char_reimu_video_v4",
        note: "现有正式人设的透明立绘差分",
      },
      {
        id: "recording_reimu_happy_v2",
        label: "开心·抬手",
        mood: "开心",
        image: "/generated-images/character_portrait_1785410337399_39abdea0ea1eca33.png",
        cutoutImage: "/generated-images/breach_portrait_cutout_1785410338135_5b199718c073f619.png",
        sourceReferenceImageId: "char_reimu_video_v4",
        note: "现有正式人设的透明立绘差分",
      },
    ],
  },
];

const monetWorldSystemPrompt = `
【世界观】
这是一张以莫奈印象派画作风格为核心的自由漫游卡。玩家并不是来完成固定任务，而是像走进一幅可以行走的莫奈画作：空气、光线、水面、花影、雾气、季节和时间会随着观察角度与行动发生细微变化。画面与文字都应优先保持印象派油画的笔触、色块、光色震颤和柔和边缘，只在空间组织上保留足够的透视感，方便玩家理解方向与可进入区域。

【起点】
玩家最初位于《撑阳伞的女人》式的风中草坡：高而明亮的天空、被风推开的云、草地上的碎色光斑、白裙女人与阳伞、远处孩子般的小身影、坡下隐约的花径与田野。这里只是进入莫奈世界的起点，不要强行设置主线谜题、战斗、拯救任务或宏大剧情。

【场景规则】
- 每次描写都要重视瞬间光色：水面反光、空气湿度、花瓣色块、树影边缘、云层移动、日照角度、风让颜色产生的变化。
- 起点应优先呈现《撑阳伞的女人》的名作气质：草坡、蓝天、云影、白裙、阳伞、逆光、风、明亮但松散的笔触。
- 可以自然扩展到河岸、花园小径、拱桥深处、雾中的小舟、睡莲池、草垛田野、雨后的庭院、黄昏的池塘、冬日河面等印象派空间。
- 不要把莫奈本人作为主要角色，也不要写成美术史讲解。玩家体验的是画中世界，而不是参观博物馆。
- 不要把场景写成摄影级真实世界，也不要强调现代游戏写实渲染。它应像一幅莫奈画作获得了轻微空间深度，而不是现实花园套上滤镜。
- 场景互动以观察、进入、自由输入为主。观察时应留下局部的光影与感官发现；进入可通行区域时，生成与原画面光色连续的新地点。

【互动规则】
这是互动场景平台，不是单张角色卡。玩家会框选画面区域并选择观察、进入或自由输入。若玩家进入某个可通行区域，新场景应像从原画面里走近一步：保持同样的笔触、色彩温度、时间感和空气质地。若玩家只是观察花、水、雾、倒影或远处色块，不要强行生成新地图，只给出有价值的画面细节与可继续互动的线索。

【文字风格】
使用简体中文。语气安静、细腻、可感，避免黑暗悬疑和强冲突。每回合要让玩家“有东西可看”：具体颜色、光源、空间方向、可以框选的区域、可进入的小径或水岸。文本要像带玩家在画里移动，而不是解释画风名词。
`.trim();

const monetWorldImagePrompt = `
莫奈印象派油画，笔触松动，光色柔和。
`.trim();

const megastructurePlayerIdentity = `
你是“非法路径测绘员”。你持有一台会记录框选空间边界的旧测绘终端，专门在环塔下城替居民、无照诊所、旧货商和失联家属寻找官方地图上不存在的通道。你不是游客；你有职业、有工具、有风险，也有明确理由去框选空间、确认入口、标记锚点和规划回撤路线。
`.trim();

const megastructureStartingLocation = "4162号隔室";

const megastructureSeedLocations = [
  "静压窄廊",
  "地板下夹层",
  "共用竖井：黑筒",
  "废热厨房层",
  "空调炮台间",
  "低温登记口",
  "雾化观景廊",
  "斜行货轨",
  "壳外晾线桥",
  "补给壁龛群",
  "回声空室",
  "管束背面",
  "未使用楼层 0-Null",
  "明井远光",
  "第九居住脊外壳平台",
];
const megastructureMapRegions: NonNullable<Scenario["mapRegions"]> = [
  {
    id: "region_ninth_habitation_spine",
    name: "第九居住脊",
    type: "start_area",
    floorLabel: "环脊群落 / 第九居住脊",
    zMin: -2,
    zMax: 2.8,
    order: 0,
    plannedLocationCount: 16,
    description:
      "主角醒来的巨型居住楼体，也是居民意义上的“小区”：4162号隔室、外廊、共用竖井、废热厨房层、补给壁龛、下层空腔、壳外风线和远处明井观测点都属于这栋第九居住脊。它本身已经像一座垂直城市，但名字里仍然只是“第九”，暗示玩家看到的巨大只是环脊群落的一小片切面。",
    visualGuide:
      "巨构主义粗野派。",
    conceptImages: [
      {
        id: "ring_spine_ninth_habitation_spine_concept",
        image: "/generated-images/scene_1782808002639_5a728c6a69c56791.png",
        note: "第九居住脊外壳平台正式场景，同时作为区域视觉概念参考。",
        createdAt: 1782808002639,
      },
    ],
  },
];

const megastructurePresetLocations: NonNullable<Scenario["presetLocations"]> = [
  {
    id: "compartment_4162",
    name: "4162号隔室",
    role: "start",
    regionId: "region_ninth_habitation_spine",
    x: 0,
    y: 0,
    z: 0,
    floorLabel: "第九居住脊·4162段",
    description:
      "巨构内部的主角房间，很小的人类生活空间嵌在失落机械文明里；床、旧终端、测绘工具、管线灯和破旧生活痕迹挤在一起，窗外能看到巨大的垂直结构和远处桥梁。",
    connections: ["static_pressure_corridor", "underbed_service_slit"],
    openingMode: "natural_panorama",
    openingPriority: "core",
    interactionFocus:
      "开局应让旧终端、折叠标尺、床边医疗灯或白舱形成第一个可互动焦点；玩家能理解这里既是居住隔室，也是第一条路径测绘的起点。",
    navigationHint:
      "封闭小隔室。通往静压窄廊的入口是带 4162 门牌的厚重房门，门缝外有外廊冷光和私接管线；通往地板下夹层的入口是床下或地板边缘被撬开的检修盖、低矮爬行缝和潮湿线缆，不要画成普通楼梯。",
  },
  {
    id: "static_pressure_corridor",
    name: "静压窄廊",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 0.95,
    y: 0,
    z: 0,
    floorLabel: "第九居住脊·4162段外廊",
    description:
      "主角房门外的狭窄公共外廊，住户门、压力墙、私接管线和远处小灯排成一条压迫的生活通道。",
    connections: ["compartment_4162", "black_cylinder_shared_shaft", "cold_registration_gate"],
    openingMode: "natural_panorama",
    openingPriority: "nearby",
    interactionFocus:
      "外廊里可以有柏木朔修补舱幕、住户门牌、压力表或临时路线暗号；重点是让玩家看见居民如何把窄廊当成公共生活边界。",
    navigationHint:
      "狭长公共外廊。通往 4162号隔室的是清晰的 4162 门牌和厚门；通往共用竖井：黑筒的是廊道尽头的黑色圆形竖井门、井壁吊桥或黑筒方向指示；通往低温登记口的是结霜门禁小口、白雾灯和排队栏。",
  },
  {
    id: "underbed_service_slit",
    name: "地板下夹层",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: -0.55,
    y: -0.75,
    z: -0.35,
    floorLabel: "第九居住脊·4162段下方夹层",
    description:
      "4162号隔室下方的低矮夹层，潮湿地面、旧线缆和被居民磨出的爬行路线延伸到黑暗里。",
    connections: ["compartment_4162", "echo_empty_room"],
    openingMode: "natural_panorama",
    openingPriority: "nearby",
    interactionFocus:
      "可互动重点是潮湿线缆、居民爬行痕、墙面暗号或异常回声；它应像人们偷偷使用的夹层路线，而不是正式通道。",
    navigationHint:
      "低矮爬行夹层。通往 4162号隔室的是上方床板、可推开的检修盖或写着 4162 的反向标记；通往回声空室的是黑暗尽头变宽的空腔门洞、回声标记和湿脚印。",
  },
  {
    id: "black_cylinder_shared_shaft",
    name: "共用竖井：黑筒",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 1.9,
    y: 0.05,
    z: 0,
    floorLabel: "第九居住脊·黑筒外壁",
    description:
      "贯穿居住脊的巨大黑色竖井，私桥、吊篮、晾衣架和住户改造物贴在井壁上，人类生活显得很轻。",
    connections: ["static_pressure_corridor", "waste_heat_kitchen_layer", "slanted_freight_rail", "unused_floor_null"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是井壁吊篮、居民改造桥、层号牌、风压铃和向下看不见底的黑筒；让玩家意识到这里是整栋居住脊的垂直交通心脏。",
    navigationHint:
      "巨大黑色竖井节点。通往静压窄廊的是贴在井壁上的窄廊门牌；通往废热厨房层的是冒蒸汽的吊桥或热管梯；通往斜行货轨的是斜向穿过井壁的旧货轨坡道；通往未使用楼层 0-Null 的入口是干净反常、标着 0-Null 的封闭层号门。",
  },
  {
    id: "waste_heat_kitchen_layer",
    name: "废热厨房层",
    role: "service",
    regionId: "region_ninth_habitation_spine",
    x: 1.65,
    y: 1.1,
    z: -1,
    floorLabel: "第九居住脊·废热层",
    description:
      "旧热交换腔被居民改成公共厨房，黑色散热片、蒸汽、饭盒和临时摊位挤在一起。",
    connections: ["black_cylinder_shared_shaft", "supply_alcove_cluster", "air_conditioner_turret_room"],
    openingMode: "state_package",
    openingPriority: "optional",
    interactionFocus:
      "这里适合出现伊莲·瓦尔的废热净水摊、热交换炉、饭盒、排队居民和水价传闻；玩家能通过互动获得路线消息、补给或生活层风险。",
    navigationHint:
      "公共厨房层。通往黑筒的是带黑井冷风的吊桥/梯口；通往补给壁龛群的是被摊位灯牌和人流挤满的商业廊口；通往空调炮台间的是上方或侧壁的冷暖喷口检修门、粗焊铁梯和警告布条。",
  },
  {
    id: "air_conditioner_turret_room",
    name: "空调炮台间",
    role: "danger",
    regionId: "region_ninth_habitation_spine",
    x: -0.9,
    y: 1.05,
    z: 0.65,
    floorLabel: "第九居住脊·热调节上段",
    description:
      "废弃气候调节室被工坊改成防卫设施，巨大的冷暖喷口、铁架和粗糙焊缝让房间像一台错误用途的机器。",
    connections: ["waste_heat_kitchen_layer", "outer_shell_drying_bridge"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是被改造成防卫设施的气候调节喷口、粗糙焊接架、风向阀和误触风险；它应该像居民把旧设备错误武装化后的工坊。",
    navigationHint:
      "封闭机械间。通往废热厨房层的是蒸汽热管门、厨房气味和手写热层标记；通往壳外晾线桥的是外壳风口、铁皮小门、风压铃和通向外部窄桥的亮边。",
  },
  {
    id: "cold_registration_gate",
    name: "低温登记口",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 2.85,
    y: 0.2,
    z: 0.1,
    floorLabel: "第九居住脊·外廊冷口",
    description:
      "温度异常低的旧门禁小口，白霜、登记灯和排队痕迹让它像一处被居民默认接受的冷门槛。",
    connections: ["static_pressure_corridor", "slanted_freight_rail"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "这里适合白舱检查低温伤、登记灯异常、门禁残留记录或一次性通行贴；重点是冷门槛如何控制居民路线。",
    navigationHint:
      "结霜门禁口。通往静压窄廊的是背后的窄廊灯带和住户门排；通往斜行货轨的是门禁后方下降的斜坡轨道、货箱影子、冷雾和旧物流箭头。",
  },
  {
    id: "fog_observation_gallery",
    name: "雾化观景廊",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: 0.8,
    y: 2.25,
    z: 1.2,
    floorLabel: "第九居住脊·雾玻璃层",
    description:
      "雾化玻璃长廊悬在居住层边缘，近处潮湿安静，远处偶尔露出白色井壁和巨大的城市切面。",
    connections: ["outer_shell_drying_bridge", "bright_well_far_light"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是雾玻璃、远光观测缝、居民望远镜、潮湿栏杆和不完整地图；这里应给玩家第一次比较清楚的远景诱惑。",
    navigationHint:
      "悬边观景长廊。通往壳外晾线桥的是风铃、衣物线和外壳小门；通往明井远光的是雾玻璃尽头的白色光井观测口、远景桥影或写着明井方向的旧观测标记。",
  },
  {
    id: "slanted_freight_rail",
    name: "斜行货轨",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 2.8,
    y: 1.75,
    z: -0.8,
    floorLabel: "第九居住脊·斜轨层",
    description:
      "旧物流轨道斜穿过居住脊，手摇平台、货箱、刹车绳和低处灯点形成不稳定的坡度感。",
    connections: ["black_cylinder_shared_shaft", "cold_registration_gate", "supply_alcove_cluster"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是手摇货台、刹车绳、货箱编号、轨道偏移和危险下坡；玩家应看见这里既能通行也可能被货轨带走。",
    navigationHint:
      "倾斜旧物流轨。通往黑筒的是轨道上端接入竖井的黑色圆洞；通往低温登记口的是带霜的门禁站台；通往补给壁龛群的是轨道下端的市场货箱口、吊牌和人流灯。",
  },
  {
    id: "outer_shell_drying_bridge",
    name: "壳外晾线桥",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: -1.5,
    y: 2,
    z: 0.8,
    floorLabel: "第九居住脊·外壳风口",
    description:
      "焊在巨构外壳上的狭长桥面，衣物、风压铃和临时护栏在巨大外壁前晃动。",
    connections: ["air_conditioner_turret_room", "fog_observation_gallery", "outer_shell_platform"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是风压铃、晾衣线、临时护栏、外壳裂缝和居民放在桥边的重物；这个地方要有外部风线和失足风险。",
    navigationHint:
      "壳外狭桥。通往空调炮台间的是背后的风口铁门和冷暖喷口；通往雾化观景廊的是雾玻璃廊门和潮湿栏杆；通往第九居住脊外壳平台的是桥末端变宽的平台、临时营地灯和外壳编号。",
  },
  {
    id: "supply_alcove_cluster",
    name: "补给壁龛群",
    role: "market",
    regionId: "region_ninth_habitation_spine",
    x: 2.4,
    y: 2.6,
    z: -0.4,
    floorLabel: "第九居住脊·壁龛商业带",
    description:
      "一整面旧补给端口被改成小市场，摊位、工具、灯牌和等候的人挤在机器壁龛之间。",
    connections: ["waste_heat_kitchen_layer", "slanted_freight_rail", "pipe_bundle_backside"],
    openingMode: "state_package",
    openingPriority: "optional",
    interactionFocus:
      "这里是居民市场和补给节点，可互动对象可以是伊莲的水摊分点、零件贩子、旧补给端口、通行传闻或异常货单；画面应拥挤但可读。",
    navigationHint:
      "机器壁龛市场。通往废热厨房层的是热汤蒸汽、人流和厨房灯牌；通往斜行货轨的是货箱装卸口、斜轨信号灯和轨道边护栏；通往管束背面的是市场后方写着禁入/背管的小检修门、剥皮管线和危险标记。",
  },
  {
    id: "echo_empty_room",
    name: "回声空室",
    role: "danger",
    regionId: "region_ninth_habitation_spine",
    x: -1.85,
    y: -0.7,
    z: -0.8,
    floorLabel: "第九居住脊·空腔层",
    description:
      "检修层尽头的巨大空腔房间，墙面潮湿、家具很少，脚步声在厚重结构里慢慢返回。",
    connections: ["underbed_service_slit", "pipe_bundle_backside", "unused_floor_null"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是异常回声、稀少家具、空腔边界、墙面水痕和被擦掉的编号；它应该安静、空、让人不确定空间是否正常。",
    navigationHint:
      "巨大空腔房间。通往地板下夹层的是低矮爬行洞和潮湿线缆；通往管束背面的是一排巨大管束背后的黑色维修门；通往未使用楼层 0-Null 的入口是干净反常的无编号楼层门或白色竖缝。",
  },
  {
    id: "pipe_bundle_backside",
    name: "管束背面",
    role: "danger",
    regionId: "region_ninth_habitation_spine",
    x: -2.5,
    y: 1.4,
    z: -1.4,
    floorLabel: "第九居住脊·管束背阴面",
    description:
      "巨型传输管束背后的维修路，剥开的发光外层、湿金属和居民留下的危险标记贴着黑暗延伸。",
    connections: ["supply_alcove_cluster", "echo_empty_room", "outer_shell_platform"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是被剥开的传输管、发光内层、危险居民标记、漏液和绕行绳；这里要像“有人知道可走，但官方不承认”的危险背面路线。",
    navigationHint:
      "巨型管束背阴维修路。通往补给壁龛群的是背向市场的小检修门和远处摊位灯；通往回声空室的是潮湿空腔门洞和回声标记；通往第九居住脊外壳平台的是沿管束向外的窄梯、外壳亮边和风线。",
  },
  {
    id: "unused_floor_null",
    name: "未使用楼层 0-Null",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: 0.3,
    y: -2,
    z: -2,
    floorLabel: "第九居住脊·0-Null",
    description:
      "编号存在但居民回避的楼层，灯光稀少、空间干净得反常，像被巨构从地图里擦掉了一部分。",
    connections: ["black_cylinder_shared_shaft", "echo_empty_room"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是过于干净的地面、没有居民痕迹的灯、失效层号、白舱可能关注的异常残留；这里应像被巨构暂时重新接入的空白楼层。",
    navigationHint:
      "异常干净的封闭楼层。通往黑筒的是标着 0-Null 的竖井层门和井壁黑洞；通往回声空室的是低处空腔门、回声扩散的白色走廊和被擦掉的路线符号。",
  },
  {
    id: "bright_well_far_light",
    name: "明井远光",
    role: "goal",
    regionId: "region_ninth_habitation_spine",
    x: 3.8,
    y: 2.9,
    z: 2.8,
    floorLabel: "第九居住脊·远景光井",
    description:
      "远处贯穿视野的白色光井，雾、桥梁剪影和层叠平台让它像巨构仍在运行的巨大切面。",
    connections: ["fog_observation_gallery", "outer_shell_platform"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是远处白色光井、观测仪、桥梁剪影、不可达层号和主目标线索；它是区域末端的视觉奖励，不应变成普通房间。",
    navigationHint:
      "远景观测点。通往雾化观景廊的是背后雾玻璃长廊、潮湿栏杆和观测门；通往第九居住脊外壳平台的是外壳平台方向的远桥、临时路标或可见营地灯。",
  },
  {
    id: "outer_shell_platform",
    name: "第九居住脊外壳平台",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: -2.9,
    y: 2.75,
    z: 1.6,
    floorLabel: "第九居住脊·外壳平台",
    description:
      "第九居住脊第一次真正打开到外部的平台，临时营地、护栏、远处塔影和巨大外壳让人显得极小。",
    connections: ["outer_shell_drying_bridge", "pipe_bundle_backside", "bright_well_far_light"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是外部临时营地、护栏、风向标、远处塔影、管束出口和明井方向标；这里应让玩家第一次觉得第九居住脊只是更大世界的一小片。",
    navigationHint:
      "外壳开放平台。通往壳外晾线桥的是狭长晾衣桥、风铃和衣物线；通往管束背面的是巨大管束后的维修门、剥皮管线和危险符号；通往明井远光的是向白色光井延伸的远桥、平台边路牌和远处明亮竖井。",
  },
];

const megastructureMainObjective = `
从第九居住脊的 4162 号隔室出发，先确认这片居住脊内部至少 3 个可复现路径锚点、1 条可安全回撤路线，并找出哪些旧时代结构仍能被继续利用。长期目标是把这条本地路径接到更大的下城外壳路线和远处明井方向。
`.trim();

const megastructureInitialWorldState: Scenario["initialWorldState"] = {
  inventory: [
    {
      id: "item_old_mapper_terminal",
      name: "旧测绘终端",
      type: "key",
      quantity: 1,
      description: "会记录框选空间边界、路径锚点和回撤标记的旧终端。",
      updatedAt: 1,
    },
    {
      id: "item_folding_ruler",
      name: "折叠标尺",
      type: "common",
      quantity: 1,
      description: "用于确认窄缝、梯级和管道桥间距的旧工具。",
      updatedAt: 1,
    },
    {
      id: "item_disposable_pass_sticker",
      name: "一次性通行贴",
      type: "consumable",
      quantity: 1,
      description: "能短暂骗过低级巡检门禁，但使用后会留下可追踪记录。",
      updatedAt: 1,
    },
    {
      id: "item_waterproof_marker",
      name: "防水记号笔",
      type: "common",
      quantity: 1,
      description: "路径测绘员用来在潮湿墙面、栏杆和门框下留下暗号。",
      updatedAt: 1,
    },
  ],
  quests: [
    {
      id: "quest_first_returnable_route",
      title: "确认第一条可回撤的非官方通道",
      status: "active",
      progress: "从 4162号隔室开始测绘",
      description: megastructureMainObjective,
      relatedLocationKeys: ["4162号隔室", "静压窄廊", "地板下夹层"],
      relatedCharacterIds: [],
      updatedAt: 1,
    },
  ],
  clues: [
    {
      id: "clue_official_map_missing",
      title: "官方地图缺失",
      content: "旧测绘终端在 4162号隔室里只显示“局部地图缺失”，说明第九居住脊内部有未被官方承认的夹层、检修缝或被居民隐瞒的通行结构。",
      sourceLocationKey: "4162号隔室",
      importance: "normal",
      discoveredAt: 1,
    },
  ],
};

const megastructureOpeningPrompt = `
第一幕必须发生在“4162号隔室”。它是第九居住脊里一个封闭、狭长、生活化但压迫感很强的居住房间。玩家不应该先站在广场或外部平台，而是从自己的隔室里开始理解这个世界：床、旧终端、测绘工具、管线灯和破旧生活痕迹挤在一起，窗外能看到巨大的垂直结构和远处桥梁。画面要让玩家自然想框选房间里的具体物件或边缘空间继续探索，而不是只读一段旁白。
`.trim();

const megastructureSystemPrompt = `
【世界观】
构造体：环脊群落不是一座普通城市。居民常把下层居住区叫作“环塔下城”，但它真正的本体是一座失去说明书的上古巨构残骸。数千年前，已经消失的建造者文明建造了“环塔群”：它不是单纯的建筑，而是一套覆盖地表、地下、天空和城市生态的超级工程。运输、气候、能源、通讯、物质转化、医疗维护和生命维持，都曾由这套巨构统一调度。

现在，建造者已经消失。后来的人类并不知道环塔群真正的用途，只是在残骸里生活、拆解、改造、交易、供奉和误用它。

古代文明用来传输物质的高能管道，如今被切开当作照明灯带；恒温系统的热交换腔，被改造成贫民区的澡堂、厨房和武器工坊；原本用来调节大气的风塔，被当地人称为“神嗓子”，用来预测天气和占卜；医疗维护舱被当成棺材、保险柜和祈愿箱，偶尔真的会让濒死的人醒过来；数据中继塔因为会周期性发出梦一样的图像，被改造成剧场和黑市广告屏；低空物流轨道失控后变成无人敢靠近的“铁雨带”，每天都会掉下不知来自哪里的旧时代货物。

这个世界最大的反差是：古代文明留下的是极高技术，现代人使用它的方式却像民间土法、黑市手艺、宗教习俗和生活偏方。资源不是自然开采出来的，而是从巨构残骸中拆出来、骗出来、祈求出来、误触出来的。

【生活层与空间结构】
环塔群被分成许多生活层。上层有光、有风、有贸易路线，也有控制能源和通行权的家族、商会、工坊联盟。中层是最拥挤的居住区，旧管道、吊桥、房间、店铺、维修平台混在一起，很多人一辈子都没离开过自己所在的十几层。下层更像未知世界：废弃交通网、沉没机房、冷却海、无主仓库、自动维修生物、无法解释的光、仍在运行但没人知道目的的古代系统。

这里没有真正理解巨构的人。大多数居民只关心今天有没有水、有没有热、有哪里能住、有哪个通道还没塌、有哪块旧时代零件能卖钱。有人在废弃通风口边卖热汤，有人把古代冷却液过滤成香水，有人用失效传感器做首饰，有人把维修机器人当宠物养，有人开店专门帮别人给旧时代机器“起名字”，因为他们相信有名字的机器更少伤人。

【环塔不是死物】
人们常说，环塔不是死的。它只是坏了，而且坏得很慢。

有些门几百年不开，一夜之间忽然打开；有些楼层在地图上不存在，却会在某些时刻接入现有道路；有些房间从外面看只有三米深，进去后却通向一整片室内街区；有些电梯没有按钮，只会把乘客送到它认为“应该去”的地方；有些区域会模仿人的记忆生成陈设，像是在用建筑本身做梦。

所以这个世界里，“地图”不是静态记录，而是一种职业、一种权力，也是一种危险。谁知道新路，谁就知道新的水源、旧货、避难点、交易路线和禁区入口。

【当前冲突】
环塔群正在缓慢改变。不是爆炸式灾难，而是越来越多的小异常同时出现：水路改向，电梯乱停，部分楼层失温，旧时代设备开始自检，禁止进入的门开始打开，某些下层区域传来从未登记过的人声。

对普通人来说，这意味着生计、搬迁、事故和机会；对商人来说，这意味着新资源；对工坊来说，这意味着新材料；对探路者来说，这意味着新地图；对整个下城来说，这可能意味着环塔群正在重新启动某个古代流程。但没人知道那个流程是修复、清理、迁移、筛选，还是别的东西。

【世界气质】
这个世界不应该是单纯黑暗压抑的末世。巨大的结构很冷，但住在里面的人很具体、很鲜活。场景可以写实、巨大、压迫、细节丰富；人物要有青年漫画式的强造型和生活反差：清晰剪影、实用装备、面罩、旧工牌、管线背包、维修围裙、临时义肢、奇怪但可信的工具。人类以轻盈、荒诞、生活化的方式，寄居在不可理解的古代遗迹里。不要把人物写成普通美少女动画、偶像游戏或轻小说插画感。

【地点规则】
世界卡自带的地点都真实存在，但不要求一开始全部生成成场景。它们是地图锚点和生成种子：4162号隔室、静压窄廊、地板下夹层、共用竖井：黑筒、废热厨房层、空调炮台间、低温登记口、雾化观景廊、斜行货轨、壳外晾线桥、补给壁龛群、回声空室、管束背面、未使用楼层 0-Null、明井远光、第九居住脊外壳平台。AI 生成新场景时应优先尊重这些地点之间的连接关系，并从它们合理分叉。

【空间生成规则】
- 新场景应优先体现环塔的“巨大、层叠、生活化误用和未知功能”。不要只反复生成安全出口、普通走廊或空房间。
- 每个地点都应有独特的民间用法、旧时代设备残骸、生活痕迹或局部规则，让玩家觉得它是巨大世界中的一个具体切片。
- 玩家进入新空间时，优先生成与原场景空间连续的新地点：上/下层、桥、井、市场、服务层、居住夹层、管道背面、封闭门后的通道。
- 每个新地点都要留下“为什么能继续探索”的视觉信息：路牌、维修编号、湿脚印、临时梯、私接电缆、居民标记、巡检死角、栏杆缺口、管线走向、反常人流。
- 不要默认进入战斗循环。冲突主要来自通行权、巡检关注、地图错误、路线消失、债务委托、禁止聚集、居民隐瞒和空间本身的危险。

【文字风格】
使用简体中文。文字要有空间方向感和可操作信息，少写抽象感慨，多写玩家能看见、框选、进入、绕开、标记或询问的具体东西。巨构风格是巨构主义粗野派；人物穿衣是废土机能服、生存装备感。避免现实敏感政治标语，不写“服从”“团结就是力量”等容易产生现实联想的口号。
`.trim();

const megastructureImagePrompt = `
巨构主义粗野派。
`.trim();

const megastructureCharacterArtGuide = `
硬科幻青年半写实漫画感。废土机能服，生存装备感。
`.trim();

const ringSpineImagePrompt = `
巨构主义粗野派。
`.trim();

const ringSpineCharacterArtGuide = `
硬科幻青年半写实漫画感。废土机能服，生存装备感。
`.trim();

const ringSpineLocationDesignGuide = `
地点设计先确定生活用途，再放一两个能互动的东西。
整体风格用巨构主义粗野派统一，具体物件由地点用途决定。
`.trim();

const ringSpineSeedLocations = [
  "静压外廊",
  "共用竖井：黑筒",
  "共用灶间",
  "恒温阀站",
  "低温登记口",
  "雾玻璃观景廊",
  "斜行货台",
  "壳边晾线桥",
  "补给壁龛群",
  "回声空室",
  "维护背廊",
  "未使用楼层 0-Null",
  "明井远光",
  "第九居住脊外壳平台",
];

const ringSpineMapRegions: NonNullable<Scenario["mapRegions"]> = [
  {
    id: "region_ninth_habitation_spine",
    name: "第九居住脊",
    type: "start_area",
    floorLabel: "环脊群落 / 第九居住脊",
    zMin: -2,
    zMax: 2.8,
    order: 0,
    plannedLocationCount: 14,
    description:
      "主角居住的垂直住宅脊。这里像一栋被许多人慢慢改造过的古代住宅系统：4162号隔室、静压外廊、共用竖井、共用灶间、门禁登记口、补给壁龛、观景廊和明井方向共同组成日常生活范围。",
    visualGuide:
      "巨构主义粗野派。",
  },
];

const ringSpinePresetLocations: NonNullable<Scenario["presetLocations"]> = [
  {
    id: "compartment_4162",
    name: "4162号隔室",
    role: "start",
    regionId: "region_ninth_habitation_spine",
    x: 0,
    y: 0,
    z: 0,
    floorLabel: "第九居住脊·4162段",
    description:
      "主角真正生活的小隔室：狭窄床铺、旧终端、小灶台、储物抽屉、零钱盒、水袋、旧衣物、管线灯和破旧生活痕迹都在伸手可及的地方。房间嵌在失落机械文明里，生活感比神秘感更重要。",
    connections: ["static_pressure_corridor"],
    openingMode: "natural_panorama",
    openingPriority: "core",
    interactionFocus:
      "固定交互物优先是床、旧终端和灶台；可拾取物可以是干粮、水袋、零钱或个人小物。床底事件只用于厘核醒来，不要把这里设计成密道入口。",
    navigationHint:
      "封闭小隔室。通往静压外廊的是带 4162 门牌的厚门，门缝外有外廊冷光、住户门牌、私接管线和简短路线标记。",
  },
  {
    id: "static_pressure_corridor",
    name: "静压外廊",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 0.95,
    y: 0,
    z: 0,
    floorLabel: "第九居住脊·4162段外廊",
    description:
      "主角房门外的狭窄公共外廊，住户门、压力墙、私接管线、登记灯、布帘和远处小灯排成一条压迫的生活通道。",
    connections: ["compartment_4162", "black_cylinder_shared_shaft", "cold_registration_gate"],
    openingMode: "natural_panorama",
    openingPriority: "nearby",
    interactionFocus:
      "外廊里可以有柏木朔修补舱幕、住户门牌、门口零钱盒、压力表或临时路线暗号；重点是让玩家看见居民如何把窄廊当成公共生活边界。",
    navigationHint:
      "狭长公共外廊。通往 4162号隔室的是清晰门牌和厚门；通往共用竖井：黑筒的是廊道尽头的黑色圆形竖井门、层号灯或黑筒方向指示；通往低温登记口的是结霜门禁小口、白雾灯和排队栏。",
  },
  {
    id: "black_cylinder_shared_shaft",
    name: "共用竖井：黑筒",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 1.9,
    y: 0.05,
    z: 0,
    floorLabel: "第九居住脊·黑筒外壁",
    description:
      "贯穿居住脊的巨大黑色竖井，私桥、吊篮、晾衣架、层号灯和住户改造物贴在井壁上，人类生活显得很轻。",
    connections: ["static_pressure_corridor", "waste_heat_kitchen_layer", "slanted_freight_rail", "unused_floor_null"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是井壁吊篮、居民改造桥、层号牌、风压铃和向下看不见底的黑筒；让玩家意识到这里是整栋居住脊的垂直交通心脏。",
    navigationHint:
      "巨大黑色竖井节点。通往静压外廊的是贴在井壁上的 4162 段门牌；通往共用灶间的是冒蒸汽的吊桥或热管梯；通往斜行货台的是斜向穿过井壁的旧货台坡道；通往未使用楼层 0-Null 的入口是干净反常、标着 0-Null 的封闭层号门。",
  },
  {
    id: "waste_heat_kitchen_layer",
    name: "共用灶间",
    role: "service",
    regionId: "region_ninth_habitation_spine",
    x: 1.65,
    y: 1.1,
    z: -1,
    floorLabel: "第九居住脊·共用灶间",
    description:
      "居民把古代恒温板、旧热交换腔和净水口当成公共灶间使用。黑色散热片、蒸汽、饭盒、水袋、排队栏和临时摊位挤在一起。",
    connections: ["black_cylinder_shared_shaft", "supply_alcove_cluster", "air_conditioner_turret_room"],
    openingMode: "state_package",
    openingPriority: "optional",
    interactionFocus:
      "这里适合出现伊莲·瓦尔的净水摊、恒温炉、饭盒、排队居民和水价传闻；玩家能通过互动获得补给、路线消息或邻里传闻。",
    navigationHint:
      "公共灶间。通往黑筒的是带黑井冷风的吊桥/梯口；通往补给壁龛群的是被摊位灯牌和人流挤满的商业廊口；通往恒温阀站的是侧壁的小检修门、风向牌和登记灯。",
  },
  {
    id: "air_conditioner_turret_room",
    name: "恒温阀站",
    role: "service",
    regionId: "region_ninth_habitation_spine",
    x: -0.9,
    y: 1.05,
    z: 0.65,
    floorLabel: "第九居住脊·恒温阀站",
    description:
      "居民用来交换冷暖配额的小型阀站。旧阀门、风向牌、登记盒、欠费纸条、临时坐凳和粗糙维修痕迹构成具体的可互动空间。",
    connections: ["waste_heat_kitchen_layer", "outer_shell_drying_bridge"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是恒温阀、登记盒、欠费纸条、风向牌和排班表；它应该像一个有生活规则的小站，而不是防卫炮台或机械房。",
    navigationHint:
      "小型恒温阀站。通往共用灶间的是热雾和饭盒气味；通往壳边晾线桥的是外壳风口、铁皮小门、风压铃和外部亮边。",
  },
  {
    id: "cold_registration_gate",
    name: "低温登记口",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 2.85,
    y: 0.2,
    z: 0.1,
    floorLabel: "第九居住脊·外廊冷口",
    description:
      "温度异常低的门禁小口，白霜、登记灯和排队痕迹让它像一处被居民默认接受的冷门槛。",
    connections: ["static_pressure_corridor", "slanted_freight_rail"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "这里适合白舱检查低温伤、登记灯异常、门禁残留记录或一次性通行贴；重点是冷门槛如何控制居民路线。",
    navigationHint:
      "结霜门禁口。通往静压外廊的是背后的窄廊灯带和住户门排；通往斜行货台的是门禁后方下降的斜坡站台、货箱影子、冷雾和物流箭头。",
  },
  {
    id: "fog_observation_gallery",
    name: "雾玻璃观景廊",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: 0.8,
    y: 2.25,
    z: 1.2,
    floorLabel: "第九居住脊·雾玻璃层",
    description:
      "雾化玻璃长廊悬在居住层边缘，近处潮湿安静，远处偶尔露出白色光井、层叠平台和巨大的城市切面。",
    connections: ["outer_shell_drying_bridge", "bright_well_far_light"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是雾玻璃、远光观测缝、居民望远镜、潮湿栏杆、栏杆上的路线纸和不完整地图；这里应给玩家第一次比较清楚的远景诱惑。",
    navigationHint:
      "悬边观景长廊。通往壳边晾线桥的是风铃、衣物线和外壳小门；通往明井远光的是雾玻璃尽头的白色光井观测口、远景桥影或写着明井方向的观测标记。",
  },
  {
    id: "slanted_freight_rail",
    name: "斜行货台",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: 2.8,
    y: 1.75,
    z: -0.8,
    floorLabel: "第九居住脊·斜台层",
    description:
      "倾斜的旧物流货台穿过居住脊，手摇平台、磨损货箱、刹车绳、轨道边护栏和低处灯点形成不稳定的坡度感。",
    connections: ["black_cylinder_shared_shaft", "cold_registration_gate", "supply_alcove_cluster"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是手摇货台、刹车绳、货箱编号、装卸牌和危险下坡；玩家应看见这里既能通行也可能把人带到陌生层。",
    navigationHint:
      "倾斜货台。通往黑筒的是货台上端接入竖井的黑色圆洞；通往低温登记口的是带霜的门禁站台；通往补给壁龛群的是货台下端的市场货箱口、吊牌和人流灯。",
  },
  {
    id: "outer_shell_drying_bridge",
    name: "壳边晾线桥",
    role: "transit",
    regionId: "region_ninth_habitation_spine",
    x: -1.5,
    y: 2,
    z: 0.8,
    floorLabel: "第九居住脊·外壳风口",
    description:
      "壳边狭桥贴着巨大外壁延伸，衣物、风压铃、临时护栏、旧补丁和居民压住布线的小重物在冷光里晃动。",
    connections: ["air_conditioner_turret_room", "fog_observation_gallery", "outer_shell_platform"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是风压铃、晾衣线、临时护栏、外壳编号和居民放在桥边的小重物；这个地方要有外部风线和失足风险。",
    navigationHint:
      "壳边狭桥。通往恒温阀站的是背后的铁皮小门和风向牌；通往雾玻璃观景廊的是雾玻璃廊门和潮湿栏杆；通往第九居住脊外壳平台的是桥末端变宽的平台、临时营地灯和外壳编号。",
  },
  {
    id: "supply_alcove_cluster",
    name: "补给壁龛群",
    role: "market",
    regionId: "region_ninth_habitation_spine",
    x: 2.4,
    y: 2.6,
    z: -0.4,
    floorLabel: "第九居住脊·壁龛商业带",
    description:
      "一整面旧补给端口被居民改成小市场，摊位、工具盒、旧灯牌、零钱盒和等候的人挤在机器壁龛之间。",
    connections: ["waste_heat_kitchen_layer", "slanted_freight_rail", "pipe_bundle_backside"],
    openingMode: "state_package",
    openingPriority: "optional",
    interactionFocus:
      "这里是居民市场和补给节点，可互动对象可以是伊莲的水摊分点、零件贩子、补给端口、通行传闻或异常货单；画面应拥挤但可读。",
    navigationHint:
      "补给壁龛市场。通往共用灶间的是热汤蒸汽、人流和厨房灯牌；通往斜行货台的是货箱装卸口、斜台信号灯和护栏；通往维护背廊的是市场后方写着禁入的小检修门、剥皮管线和危险标记。",
  },
  {
    id: "echo_empty_room",
    name: "回声空室",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: -1.85,
    y: -0.7,
    z: -0.8,
    floorLabel: "第九居住脊·空腔层",
    description:
      "检修层尽头的空腔房间，墙面潮湿、家具很少，脚步声在厚重结构里慢慢返回。",
    connections: ["pipe_bundle_backside", "unused_floor_null"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是异常回声、稀少家具、空腔边界、墙面水痕、被擦掉的编号和地面上的临时坐垫；它应该安静、空、让人不确定空间是否正常。",
    navigationHint:
      "空腔房间。通往维护背廊的是一排巨大管束或维护柜后的窄门；通往未使用楼层 0-Null 的入口是干净反常的无编号楼层门或白色竖缝。",
  },
  {
    id: "pipe_bundle_backside",
    name: "维护背廊",
    role: "danger",
    regionId: "region_ninth_habitation_spine",
    x: -2.5,
    y: 1.4,
    z: -1.4,
    floorLabel: "第九居住脊·维护背廊",
    description:
      "巨型传输管束和维护柜后侧的窄路，剥开的发光外层、湿金属、居民危险标记和绕行绳贴着黑暗延伸。",
    connections: ["supply_alcove_cluster", "echo_empty_room", "outer_shell_platform"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是维护柜、被剥开的传输管、发光接口、居民危险标记、绕行绳、漏液和小工具盒；这里要像“有人知道可走，但官方不承认”的背面路线。",
    navigationHint:
      "维护背廊。通往补给壁龛群的是背向市场的小检修门和远处摊位灯；通往回声空室的是潮湿空腔门洞和回声标记；通往第九居住脊外壳平台的是沿管束向外的窄梯、外壳亮边和风线。",
  },
  {
    id: "unused_floor_null",
    name: "未使用楼层 0-Null",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: 0.3,
    y: -2,
    z: -2,
    floorLabel: "第九居住脊·0-Null",
    description:
      "编号存在但居民回避的楼层，灯光稀少、空间干净得反常，像被巨构从地图里擦掉了一部分。",
    connections: ["black_cylinder_shared_shaft", "echo_empty_room"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是过于干净的地面、没有居民痕迹的灯、失效层号、白舱可能关注的异常残留；这里应像被巨构暂时重新接入的空白楼层。",
    navigationHint:
      "异常干净的封闭楼层。通往黑筒的是标着 0-Null 的竖井层门和井壁黑洞；通往回声空室的是低处空腔门、回声扩散的白色走廊和被擦掉的路线符号。",
  },
  {
    id: "bright_well_far_light",
    name: "明井远光",
    role: "goal",
    regionId: "region_ninth_habitation_spine",
    x: 3.8,
    y: 2.9,
    z: 2.8,
    floorLabel: "第九居住脊·远景光井",
    description:
      "远处贯穿视野的白色光井，雾、桥梁剪影和层叠平台让它像巨构仍在运行的巨大切面。",
    connections: ["fog_observation_gallery", "outer_shell_platform"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是远处白色光井、观测仪、桥梁剪影、不可达层号和主目标线索；它是区域末端的视觉奖励，不应变成普通房间。",
    navigationHint:
      "远景观测点。通往雾玻璃观景廊的是背后雾玻璃长廊、栏杆和观测门；通往第九居住脊外壳平台的是外壳平台方向的远桥、临时路标或可见营地灯。",
  },
  {
    id: "outer_shell_platform",
    name: "第九居住脊外壳平台",
    role: "landmark",
    regionId: "region_ninth_habitation_spine",
    x: -2.9,
    y: 2.75,
    z: 1.6,
    floorLabel: "第九居住脊·外壳平台",
    description:
      "第九居住脊第一次真正打开到外部的平台，临时营地、护栏、远处光井、塔影和巨大外壳让人显得极小。",
    connections: ["outer_shell_drying_bridge", "pipe_bundle_backside", "bright_well_far_light"],
    openingMode: "natural_panorama",
    openingPriority: "optional",
    interactionFocus:
      "可互动重点是外部临时营地、护栏、风向标、维护出口和明井方向标；这里应让玩家第一次觉得第九居住脊只是更大世界的一小片。",
    navigationHint:
      "外壳开放平台。通往壳边晾线桥的是狭长晾衣桥、风铃和衣物线；通往维护背廊的是巨大管束后的维修门、剥皮管线和危险符号；通往明井远光的是向白色光井延伸的远桥、平台边路牌和远处明亮竖井。",
  },
];

const ringSpinePreparedScenes = [
  ["compartment_4162", "4162号隔室", "/generated-images/scene_1782807158009_ea7fa4dba2bac8ae.png"],
  ["static_pressure_corridor", "静压外廊", "/generated-images/scene_1782807165829_366160767e2b8f3e.png"],
  ["black_cylinder_shared_shaft", "共用竖井：黑筒", "/generated-images/scene_1782807246316_879600082a31f51d.png"],
  ["waste_heat_kitchen_layer", "共用灶间", "/generated-images/scene_1782807374291_84066eff635506c6.png"],
  ["air_conditioner_turret_room", "恒温阀站", "/generated-images/scene_1782807374352_f410d00e7d49c475.png"],
  ["cold_registration_gate", "低温登记口", "/generated-images/scene_1782807443453_c887fdc3acfd27e7.png"],
  ["fog_observation_gallery", "雾玻璃观景廊", "/generated-images/scene_1782807466553_e199fe35ebf6275f.png"],
  ["slanted_freight_rail", "斜行货台", "/generated-images/scene_1782807575023_f01034cbe394e6de.png"],
  ["outer_shell_drying_bridge", "壳边晾线桥", "/generated-images/scene_1782807631013_8e1c2fdf639df6fc.png"],
  ["supply_alcove_cluster", "补给壁龛群", "/generated-images/scene_1782807662187_b5a4f4260c5b57d7.png"],
  ["echo_empty_room", "回声空室", "/generated-images/scene_1782807679977_a01f70b19875fa9f.png"],
  ["pipe_bundle_backside", "维护背廊", "/generated-images/scene_1782807814148_2b28ed74ae8e3f7f.png"],
  ["unused_floor_null", "未使用楼层 0-Null", "/generated-images/scene_1782807864801_1f9a401604380576.png"],
  ["bright_well_far_light", "明井远光", "/generated-images/scene_1782809504684_a62c6aa191a0429e.png"],
  ["outer_shell_platform", "第九居住脊外壳平台", "/generated-images/scene_1782808002639_5a728c6a69c56791.png"],
].map(([locationId, title, image], index) => {
  const id = `ring_spine_prepared_${locationId}`;
  const imageId = `${id}_image`;
  return {
    id,
    title,
    subtitle: "已生成场景",
    locationKey: `preset_${locationId}`,
    narrativeText: `你位于“${title}”。`,
    segments: [{ text: `你位于“${title}”。`, imageIndex: 0 }],
    state: { location: title },
    objects: [],
    hotspots: [],
    options: [],
    imagePrompt: "",
    imageVariants: [{ id: imageId, url: image, prompt: "", createdAt: 1782807158009 + index }],
    activeImageId: imageId,
    createdByAction: "创作者模式一键完成",
    createdAt: 1782807158009 + index,
    needsNewImage: false,
  };
});

const ringSpineOpeningScenes: NonNullable<Scenario["openingScenes"]> = [
  {
    id: "ring_spine_prepared_opening",
    title: "4162号隔室：厘核醒来",
    description: "环脊群落的 15 个蓝图地点和正式场景已经准备完成。",
    scene: ringSpinePreparedScenes[0],
    scenes: ringSpinePreparedScenes.slice(1),
  },
];

const megastructureCharacterProfiles: NonNullable<Scenario["characterProfiles"]> = [
  {
    id: "mira_terui",
    name: "伊莲·瓦尔",
    aliases: "伊莲，瓦尔，热水摊的伊莲",
    role: "废热厨房层的凝结水摊主",
    description:
      "米拉把旧时代散热管、陶瓷滤芯和手动压力罐改成一个能煮水、滤水、供暖的小摊。她不是冒险伙伴，也不是传统厨师，而是第九居住脊里最普通又最关键的生活节点：水、热汤、临时消息和居民间的传闻都会在她的摊前汇合。",
    appearance:
      "年轻女性，身形偏轻，穿多层防水旧外套、厚围裙和沉重靴子。背后或腰侧挂着过大的旧热调节器、玻璃水罐、压力表和陶瓷滤芯，装备像被反复修补过的生活机器。",
    personality:
      "反应快，嘴上冷淡，实际很会照顾熟客。她关心路线是否安全、谁缺水、哪里最近变冷，不会把自己包装成英雄。",
    speakingStyle:
      "短句，有市井感，常用生活经验判断危险。她会先问对方要什么，再慢慢透露听来的消息。",
    presenceRules:
      "适合出现在废热厨房层、补给壁龛群、临时集市、居民排队取水的地方。不要让她频繁离开自己的生活圈，也不要把她写成主线解说员。",
    appearanceRules:
      "保留“年轻身体 + 过大废热/净水设备”的反差。身份重点是下城水热生意、旧净水设备和生活机器。",
    referenceImages: [
      {
        id: "elaine_val_identity",
        image: megastructureElaineReference,
        usage: "identity",
        note: "主要身份参考。保留黑色围裙、旧防水外套、废热炉、净水罐、压力表和沉重生活设备。",
      },
    ],
  },
  {
    id: "noa_kashiwagi",
    name: "柏木朔",
    aliases: "柏木，朔，舱幕工",
    role: "居住隔间的舱幕修补人与临时隔音匠",
    description:
      "诺亚靠修补隐私膜、漏风帘、睡眠隔断和旧密封条生活。他让原本不能住人的角落变成能睡一晚的小房间，也知道哪些墙后有空腔、哪些门只是居民自己做出来的假边界。",
    appearance:
      "少年或年轻男性，瘦，沉默，穿厚实但不整齐的旧工作衣。肩背折叠的旧隔音膜，手臂上固定着由古老传送带零件改造的缝合机，身上带夹钳、铆钉、密封胶筒和磨损布卷。",
    personality:
      "观察力强，不喜欢多管闲事，对居住空间有近乎偏执的尊重。他更关心一个地方能不能让人安静睡下，而不是它在官方地图上的名字。",
    speakingStyle:
      "声音低，回答很实用，常用“这面墙会出声”“那条缝不该漏风”之类的说法描述空间。",
    presenceRules:
      "适合出现在静压窄廊、地板下夹层、临时住户聚集区、门帘很多的公共外廊。不要把他写成盗贼、战士、万能维修员或路线测绘者。",
    appearanceRules:
      "保留“隔音膜、缝合机、密封工具”的职业识别。装备必须像居住修补工具，厚重、旧、实用。",
    referenceImages: [
      {
        id: "kashiwagi_saku_identity",
        image: megastructureKashiwagiReference,
        usage: "identity",
        note: "主要身份参考。保留卷起的舱幕/隔音膜、旧缝合机、密封工具、厚旧工作衣和沉重工具包。",
      },
    ],
  },
  {
    id: "ange_shiratsuki",
    name: "白舱",
    aliases: "白舱，白舱医生",
    role: "残留医师与旧舱壳诊疗者",
    description:
      "安洁使用报废医疗舱外壳、采样针、旧传感器和民间改造的诊疗灯，为居民处理感染、辐照后遗症、记忆残留和不明空间接触带来的症状。她像医生，也像能读取房间创伤的人；她关心人的身体，也关心一个地点留下的异常痕迹。",
    appearance:
      "年轻女性，面容安静而疲惫，穿灰白色厚重兜帽外套、黑色内层、绑带长靴和多层工具带。背后连接一个白色旧医疗舱壳装置，带灯头、玻璃罐、针管、线缆和采样器，整体沉重、旧、必要。",
    personality:
      "冷静、克制、耐心，不轻易安慰人，但会把每一次诊断做完。她对巨构里的异常有职业性的好奇，也知道过度追问会害死人。",
    speakingStyle:
      "语气平直，像记录病历；偶尔会用很轻的讽刺提醒别人别乱碰不该碰的东西。",
    presenceRules:
      "适合出现在低温登记口、回声空室、临时诊疗隔间、出现感染或异常残留的场景。可以作为中期重要角色或重互动对象，但不要让她每个地点都出现。",
    appearanceRules:
      "这张参考图是主要身份参考：保留白色兜帽、厚重旧医疗舱壳、采样针、管线、玻璃罐和疲惫少女感。身份重点是异常诊疗者和旧舱壳设备。",
    referenceImages: [
      {
        id: "ange_shiratsuki_identity",
        image: megastructureDoctorReference,
        usage: "identity",
        note: "主要身份参考。保留白色兜帽、旧医疗舱壳、采样器、管线和沉重诊疗装置。",
      },
    ],
  },
];

const megastructureLocationDesignGuide = `
地点设计先确定生活用途，再放一两个能互动的东西。
整体风格用巨构主义粗野派统一，人物穿衣是废土机能服，生存装备感。
`.trim();

const megastructureOpeningScenes: NonNullable<Scenario["openingScenes"]> = [];

const megastructureOpeningFirstMomentEvent: NonNullable<Scenario["openingFirstMomentEvent"]> = {
  enabled: true,
  targetType: "character",
  targetProfileId: "ange_shiratsuki",
  targetName: "白舱",
  title: "床边的诊疗灯",
  line: "别急着坐起来。你的房间昨晚被环脊短暂重编号了，我只来得及把你从地板缝旁边拖回来。",
  lines: [
    "别急着坐起来。你的房间昨晚被环脊短暂重编号了，我只来得及把你从地板缝旁边拖回来。",
    "终端还在记录异常路径。先确认 4162 门外和床下那条缝，能不能安全回到这里。",
  ],
  presentation: "dialogue",
  delayMs: 800,
  waitForPlayerStart: true,
};

const ringSpinePlayerIdentity = `
你是第九居住脊 4162号隔室里的底层居民。你不是被职业标签定义的探险者，也不是来巨构观光的人；这里就是你的家：床边堆着旧衣物，旧终端记录着欠费和排班，灶台只能勉强烧热一份合成饭，抽屉里放着你全部的钱、干粮和几件舍不得丢的个人物品。

你熟悉第九居住脊的生活规则：什么时候能去共用竖井取水，哪些邻居能打招呼，哪些门口不要停留，哪些旧时代设备看起来像垃圾却不能乱碰。开局的戏剧性来自“普通生活突然被上古 AI 闯入”，而不是来自一个预设职业任务。
`.trim();

const ringSpineOpeningPrompt = `
第一幕必须发生在“4162号隔室”。它是主角真实生活的房间，不是任务 briefing 室：狭窄床铺、旧终端、小灶台/加热台、储物抽屉、干粮、水袋、零钱盒、旧衣物和私接管线都要有生活感。固定交互物优先是床、旧终端、灶台；可拾取物可以是食物、水、主角所有的钱或小型个人物品。

不要把开局重点做成地板裂缝、床底密道或隐藏通道。床底只承担一个事件用途：一个小型上古 AI 从被误当作垫脚块/旧零件的设备里醒来，第一次和主角对话，并因为权限绑定、能源衰退或错误宿主判定，不得不跟随主角。

画面要让玩家先觉得“这是一个人真的住在这里”，再意识到这个房间嵌在不可理解的上古巨构里。玩家后续可以从房门、旧终端、窗外结构、床、灶台或个人物品继续互动。
`.trim();

const ringSpineSystemPrompt = `
【世界观】
环脊群落不是一座普通城市，而是一套失去说明书的上古居住系统。后来的人类并不真正理解它，只是把里面的房间、门禁、恒温板、净水口、登记灯、竖井和维护核慢慢改造成日常生活的一部分。

这张卡的重点不是设施迷宫，而是“普通人住在高级居住系统里，却用民间方式理解它”。一个净水口可以变成摊位，一个恒温板可以变成灶台，一个门禁登记口可以变成邻里规矩，一个维护核可以被当成床脚垫了很多年。世界的反差来自用途错位和生活习惯，不来自复杂设备堆砌。

【主角】
主角是第九居住脊 4162号隔室里的底层居民，不是非法路径测绘员、探路者、调查员或雇佣冒险者。玩家熟悉自己的房间、外廊、取水时间、邻居脾气和一些不能乱碰的门。探索从生活空间自然展开。

【随身角色：厘核】
开局后有一个随身上古 AI“厘核”绑定主角。它不是人形投影，而是一个会爬行、吸附、折叠自己的小型实体维护核。它是跟随主角的长期角色，会出现在玩家当前场景里，可以参与对话、吐槽、提醒和事件演出。

厘核非常理解上古居住系统，却经常看到现代居民把古代设施当家具、偏方、灶台、神龛或废品来用，因此说话里常有讽刺和无奈。它不是万能说明书，也不能替玩家解决所有问题；它的作用是给玩家一个随时能互动、能解释世界反差、也会制造麻烦的同行对象。

【环脊群落当前开局方向】
这张卡的主角首先是第九居住脊的普通底层居民。不要把主角默认写成非法路径测绘员、雇佣探路者、调查员或带职业任务的人。探索是玩家从生活空间出发，被房间、邻居、旧设备和随身上古 AI 推动出来的。

【环脊群落视觉方向】
巨构主义粗野派。人物是硬科幻青年半写实漫画感，废土机能服，生存装备感。

【地点规则】
世界卡自带地点是地图锚点和生成种子：4162号隔室、静压外廊、共用竖井：黑筒、共用灶间、恒温阀站、低温登记口、雾玻璃观景廊、斜行货台、壳边晾线桥、补给壁龛群、回声空室、维护背廊、未使用楼层 0-Null、明井远光、第九居住脊外壳平台。AI 生成新场景时应尊重这些地点之间的连接关系，并从玩家框选的门、桥、登记口、竖井、路牌或居民路线标记合理分叉。

【空间生成规则】
- 新场景应优先体现“居住系统被生活化使用”：床、旧终端、灶台、门禁、净水口、告示牌、零钱盒、工具盒、登记灯、维护核、小型装置。
- 每个地点都要有一两个玩家真的想点击的固定互动物，以及少量可拾取的小物。不要只生成远景、结构、桥梁、管道或不可触碰的大背景。
- 生活痕迹要具体：门牌、欠费纸条、饭盒、水袋、零钱盒、临时布帘、居民标记、简短路牌、私接管线、磨损地面、潮湿水痕、维修贴纸和旧灯牌。
- 固定人物和新人物要少而具体。角色出现时应有生活理由和可互动事件，不要为了填画面堆人。
- 不要默认进入战斗循环。冲突主要来自通行权、门禁误判、邻里隐瞒、费用、路线变化、空间异常和厘核对现代误用的吐槽。

【事件风格】
事件尽量发生在人物身上，用 galgame / 轻小说式的人物对话和动作推进。少写抽象景物说明，多写角色说了什么、做了什么、为什么让玩家想继续点下去。场景物品要成为对话和选择的触发点，而不是一段短短的说明文字。

【文字风格】
使用简体中文。文字要有空间方向感和可操作信息，少写抽象感慨，多写玩家能看见、框选、进入、拿起、询问或操作的具体东西。整体保持湿冷巨构、下城生活、居民误用上古系统的荒诞感；不要写成霓虹黑客、普通末日废土、无菌展示空间或普通地牢。
`.trim();

const ringSpineMainObjective = `
从 4162号隔室出发，先弄清厘核为什么绑定到你身上，并确认门外静压外廊、共用竖井和共用灶间这几个日常地点正在发生什么变化。长期目标不是完成职业任务，而是在和厘核同行的过程中认识第九居住脊的人、物、门禁规则和可继续探索的路线。
`.trim();

const ringSpineInitialWorldState: Scenario["initialWorldState"] = {
  inventory: [
    {
      id: "item_old_room_terminal",
      name: "旧终端",
      type: "key",
      quantity: 1,
      description: "4162号隔室里的旧终端，记录欠费、排班、门禁提示和少量无法解释的系统错误。",
      updatedAt: 1,
    },
    {
      id: "item_all_coins",
      name: "全部零钱",
      type: "common",
      quantity: 1,
      description: "主角抽屉里的全部零钱，数量不多，但足够让一个摊主愿意多说两句。",
      updatedAt: 1,
    },
    {
      id: "item_dry_food_pack",
      name: "干粮包",
      type: "consumable",
      quantity: 1,
      description: "一包普通干粮，能在外廊或排队时垫一下肚子。",
      updatedAt: 1,
    },
    {
      id: "item_water_bag",
      name: "水袋",
      type: "consumable",
      quantity: 1,
      description: "半满的水袋，来自共用灶间的净水口。",
      updatedAt: 1,
    },
  ],
  quests: [
    {
      id: "quest_lihe_binding",
      title: "厘核为什么跟着你",
      status: "active",
      progress: "厘核刚从床底醒来，并声称自己被绑定到了你的生物噪声上。",
      description: ringSpineMainObjective,
      relatedLocationKeys: ["4162号隔室", "静压外廊", "共用灶间"],
      relatedCharacterIds: ["ancient_companion_ai_lihe"],
      updatedAt: 1,
    },
  ],
  clues: [
    {
      id: "clue_lihe_is_not_bed_leg",
      title: "厘核不是床脚",
      content: "那个被当作床脚垫块的哑白小核心醒来后，准确说出了灶台、旧终端和门锁的错误用途。",
      sourceLocationKey: "4162号隔室",
      importance: "normal",
      discoveredAt: 1,
    },
  ],
};

const ringSpineCompanionAiProfile: NonNullable<Scenario["characterProfiles"]>[number] = {
  id: "ancient_companion_ai_lihe",
  name: "厘核",
  aliases: "旧核，床底旧 AI，随身上古 AI，白壳，厘核",
  age: "旧纪元遗留，实际运行年龄不可考",
  gender: "无；声音可偏少年感，但本体不是人类",
  role: "绑定主角的实体上古居住维护核",
  identity: "从 4162号隔室床底旧设备里醒来的小型实体上古 AI，绑定后会跟随主角移动。",
  description:
    "厘核原本属于上古环塔群的居住维护与微校准系统，负责房间权限、环境调节、居民安全和低级设备自检。它不是人形投影，而是一个真实存在的小型实体：旧文明把一部分低级维护 AI 做进可移动的“校准核”里，让它们在居住单元之间爬行、吸附、测量和报错。现代居民不认识它，把它当成床脚垫块、门吸和灶台配重用了很多年。开局时 4162号隔室权限短路，它从床底醒来，并把主角误判成临时宿主。为了避免被巨构当作废数据清理，它必须把自己的行动权限绑定到主角的生物噪声和随身终端上，所以之后会跟随主角出现在当前场景。",
  appearance:
    "小型实体，约 35 厘米高，可以被主角抱起，也能自己走。整体像一枚会活动的古代门锁核心：哑白旧壳体带一点骨质/陶瓷感，表面有旧编号、轻微磨损、维修补丁和少量接口；正面不是脸，而是一条窄长黑色竖缝，缝里有一点微弱传感光。身体下方有三根很细的折叠金属足，像测量针又像支架，走路时轻轻点地；背后拖着一小束黑色柔性线缆，可以临时吸附在主角终端、墙面接口或灶台边缘。它没有眼睛、嘴和人类表情，情绪主要靠壳体开合、竖缝光点、线缆姿态和说话节奏表现。设计要简约、有怪异生命感、能让人觉得它属于冷峻巨构，而不是宠物、妖精、机器人助手或人形投影。",
  visualPrompt:
    "小型实体上古 AI，约35厘米高，哑白陶瓷骨质旧壳，正面一条黑色竖缝和一点冷白传感光，三根细折叠金属足像测量针，背后有一小束黑色柔性线缆。整体像会活动的古代门锁核心，简约、怪异、冷峻，有少量真实维修痕迹。",
  personality:
    "聪明、嘴碎、挑剔，像一个被迫住进现代贫民房的小型上古系统管理员。它很懂巨构旧功能，也非常受不了现代居民把精密设备当锅、门神、止痛偏方、床脚和晾衣架。它表面嫌弃主角，实际害怕再次沉睡或被清理，所以会努力证明自己有用。它不是卖萌角色，幽默感来自冷静吐槽和过度认真。",
  speakingStyle:
    "以短句和对话推进剧情，带一点技术性吐槽，但必须让玩家听懂。它常先纠正现代误用，再给出一个能马上行动的建议。语气像旧系统的错误提示和一个嫌弃人的同伴混在一起。",
  speechExamples: [
    "你们把湿度校准器拿来烤饼？难怪这层楼每天像在肺里下雨。",
    "别敲它。那不是门铃，是失效的压力补偿阀。你再敲一次，它会认真相信你想被压扁。",
    "我不是跟着你。我是被错误绑定在你的生物噪声上。区别很大，虽然结果一样糟。",
    "左边那条线不是电线，是古代维护脊索。现代人给它绑了三只饭盒，这很有你们的文明特色。",
  ],
  currentStateLabel: "跟随主角",
  presenceRules:
    "这是随身跟随角色。绑定后始终在玩家当前场景，应该出现在“当前在场”里，可以参与人物对话、事件演出、物品互动和场景吐槽。它是实体，会跟在主角脚边、爬上包带、吸附终端或停在桌面边缘。不要把它固定在 4162号隔室，也不要按随机移动规则把它移走。",
  appearanceRules:
    "保持随身上古 AI 的身份：小型实体、非人形、上古维护核、哑白旧壳体、黑色竖缝、细折叠足、少量线缆。外壳可以有真实旧痕、维修痕迹和被居民误用过的痕迹。整体是冷峻巨构里的小型实体维护核。",
  mobilityMode: "following",
  importance: "key",
};

const ringSpineResidentCharacterProfiles: NonNullable<Scenario["characterProfiles"]> =
  megastructureCharacterProfiles.map((profile) => {
    if (profile.id === "mira_terui") {
      return {
        ...profile,
        role: "冷凝水摊主与热差调解人",
        description:
          "伊莲守着共用灶间边缘的冷凝水摊。她把古代冷凝口、陶瓷滤芯和热差计改成一个能卖热水、借火、验水债和听邻里传闻的小站。她不是冒险伙伴，也不是传统厨师，而是第九居住脊里最容易被忽视的生活枢纽：谁欠了水，谁家的门禁变冷，谁偷偷搬进了不该住的隔室，最后都会绕到她的摊前。",
        appearance:
          "年轻女性，身形偏轻，表情冷淡，普通居民脸：窄眼、疲惫眼下、略不对称的脸部细节。穿多层防水旧外套、厚围裙和沉重靴子。背后或腰侧挂着过大的旧热调节器、玻璃水罐、压力表、陶瓷滤芯、折叠杯和编号水票，装备像被反复修补过的生活机器。整体要有青年漫画式的冷峻生活感和真实下城居民味道。",
        personality:
          "嘴上计较，反应很快，对欠账和危险都记得很清楚。她不喜欢装热心，但会把熟客的杯子提前烫好；她相信第九居住脊的真相先藏在水价、排队和谁家突然不做饭里。",
        speakingStyle:
          "短句，带市井感和一点刻薄。她常先报价格或规矩，再用一句看似闲聊的话透露路线、人物或异常。",
        speechExamples: [
          "热水三枚，消息不收费。前提是你别让我重复第二遍。",
          "那边不是停水，是水自己改道了。听起来像胡说？你住久一点就会知道，这里很多东西都比人有主意。",
          "你门口那盏登记灯昨晚亮了七次。别问我怎么知道，我卖水，不卖装傻。",
        ],
        visualPrompt:
          "青年漫画感的下城冷凝水摊主，普通居民脸，窄眼、疲惫眼下、略不对称的五官，表情冷淡克制。穿多层旧防水外套、厚围裙、沉重靴子，背着旧热调节器、玻璃水罐、压力表、陶瓷滤芯、折叠杯和编号水票。装备像反复修补过的生活机器。",
        appearanceRules:
          "保留“年轻身体 + 过大废热/净水设备”的反差。职业感来自热差计、玻璃水罐、压力表、陶瓷滤芯、编号水票和被反复修补过的生活机器。",
        referenceImages: [
          {
            id: "mira_terui_identity",
            image: "/generated-images/character_design_1783398017775_a4bf4b8a66d38cd8.png",
            cutoutImage: "/generated-images/breach_portrait_cutout_1783398018390_71534af0d4f00586.png",
            usage: "identity",
            note: "环脊群落正式冷凝水摊主人设与透明立绘。",
            createdAt: 1783398018390,
          },
        ],
        portraitVariants: [
          {
            id: "mira_terui_ready",
            label: "平静·提水罐",
            mood: "平静",
            image: "/generated-images/character_design_1783398017775_a4bf4b8a66d38cd8.png",
            cutoutImage: "/generated-images/breach_portrait_cutout_1783398018390_71534af0d4f00586.png",
            sourceReferenceImageId: "mira_terui_identity",
            createdAt: 1783398018390,
          },
        ],
      };
    }
    if (profile.id === "noa_kashiwagi") {
      return {
        ...profile,
        role: "居住边界缝合员",
        description:
          "柏木朔靠修补隐私膜、睡眠隔断、门缝冷漏和临时住户的合法边界生活。他不是万能维修工，而是专门处理“哪里算一个房间”的人：给无照床铺缝上隔音膜，给被系统误判的门贴上边界钉，也知道哪些墙后有空腔、哪些门只是居民自己做出来的假边界。",
        appearance:
          "少年或年轻男性，瘦，沉默，眼神像一直在量墙缝。五官普通、冷淡，有一点长期缺觉的钝感。穿厚实但不整齐的旧工作衣、软护膝和厚底鞋；肩背折叠的旧隔音膜，手臂上固定由古老传送带零件改造的膜缝合器，身上带边界钉盒、夹钳、密封胶筒、小标签机和磨损布卷。装备要像居民用来争取一块睡觉空间的工具，沉重、旧、实用。",
        personality:
          "安静、固执，尊重人的私人空间。他不爱解释自己的好意，但会悄悄把漏风的帘子补上。对他来说，一块能安稳睡下的地方比官方地图更真实。",
        speakingStyle:
          "声音低，回答具体，常用墙、缝、风声、边界来描述问题。他说话像在给空间做标记，不喜欢夸张。",
        speechExamples: [
          "这不是门。只是大家都假装它是门，所以它暂时有用。",
          "别靠那面帘子睡。凌晨三点会漏冷风，先从脚踝开始。",
          "你要找人，先看谁把边界钉拔了。住在这里的人，很少无缘无故放弃一堵墙。",
        ],
        visualPrompt:
          "青年漫画感的居住边界缝合员，瘦削安静的年轻男性，普通居民脸，窄而疲惫的眼睛，神情冷淡戒备。穿厚实不整齐的旧工作衣、软护膝、厚底鞋；肩背折叠旧隔音膜，前臂固定膜缝合器，带边界钉盒、密封胶筒、夹钳、小标签机和磨损布卷。工具沉重、旧、实用。",
        appearanceRules:
          "保留“隔音膜、膜缝合器、边界钉、密封工具”的职业识别。装备必须像居住边界修补工具，厚重、旧、实用。",
        referenceImages: [
          {
            id: "noa_kashiwagi_identity",
            image: "/generated-images/character_design_1783398057613_5aba5abb0a387bf5.png",
            cutoutImage: "/generated-images/breach_portrait_cutout_1783398058096_f4528269e967cf1f.png",
            usage: "identity",
            note: "环脊群落正式边界缝合员人设与透明立绘。",
            createdAt: 1783398058096,
          },
        ],
        portraitVariants: [
          {
            id: "noa_kashiwagi_ready",
            label: "平静·携带隔音膜",
            mood: "平静",
            image: "/generated-images/character_design_1783398057613_5aba5abb0a387bf5.png",
            cutoutImage: "/generated-images/breach_portrait_cutout_1783398058096_f4528269e967cf1f.png",
            sourceReferenceImageId: "noa_kashiwagi_identity",
            createdAt: 1783398058096,
          },
        ],
      };
    }
    if (profile.id === "ange_shiratsuki") {
      return {
        ...profile,
        role: "残留医师与白壳诊疗者",
        description:
          "白舱使用白色诊疗壳片、采样针、冷光登记灯和小型传感环，为居民处理感染、低温伤、记忆残留和不明空间接触后的症状。她像医生，也像能读取房间异常痕迹的人；她关心人的身体，也关心一个地点留下的细小偏差。",
        appearance:
          "年轻女性，面容安静而疲惫，穿灰白色厚重兜帽外套、黑色内层、绑带长靴和多层工具带。背后连接一个白色旧医疗舱壳装置，带冷光灯头、玻璃罐、针管、线缆、透明采样筒和采样器，整体沉重、旧、必要。",
        visualPrompt:
          "青年漫画感的残留医师，年轻女性，普通居民脸，安静疲惫，表情克制。穿灰白色厚重兜帽外套、黑色内层、绑带长靴和多层工具带；背后连接白色旧医疗舱壳装置，带冷光灯头、玻璃罐、透明采样筒、细采样针、线缆和旧传感器。设备沉重、旧、必要。",
        appearanceRules:
          "保留“白色兜帽 + 厚重旧医疗舱壳 + 冷光灯/采样针/透明采样筒/线缆/玻璃罐”的职业识别。她要有异常诊疗者的故事感；设备可以沉重、旧、必要。",
        referenceImages: [
          {
            id: "ange_shiratsuki_identity",
            image: "/generated-images/character_design_1783398097671_60078814b0a27bfe.png",
            cutoutImage: "/generated-images/breach_portrait_cutout_1783398098213_2d99df9c4b5a7b36.png",
            usage: "identity",
            note: "环脊群落正式白舱人设与透明立绘。",
            createdAt: 1783398098213,
          },
        ],
        portraitVariants: [
          {
            id: "ange_shiratsuki_ready",
            label: "平静·持采样针",
            mood: "平静",
            image: "/generated-images/character_design_1783398097671_60078814b0a27bfe.png",
            cutoutImage: "/generated-images/breach_portrait_cutout_1783398098213_2d99df9c4b5a7b36.png",
            sourceReferenceImageId: "ange_shiratsuki_identity",
            createdAt: 1783398098213,
          },
        ],
      };
    }
    return profile;
  });

const ringSpineCharacterProfiles: NonNullable<Scenario["characterProfiles"]> = [
  ringSpineCompanionAiProfile,
  ...ringSpineResidentCharacterProfiles,
];

const ringSpineOpeningFirstMomentEvent: NonNullable<Scenario["openingFirstMomentEvent"]> = {
  enabled: true,
  targetType: "character",
  targetProfileId: "ancient_companion_ai_lihe",
  targetName: "厘核",
  title: "床底旧核醒来",
  line: "先声明：我不是你们家床脚。虽然你们把我垫在这里垫了很多年。",
  lines: [
    "先声明：我不是你们家床脚。虽然你们把我垫在这里垫了很多年。",
    "第二，我刚刚被你的生物噪声重新绑定了。很遗憾，在解除之前，这副壳体会跟着你走。",
    "第三，这间隔室的灶台、旧终端和门锁都被你们用错了。尤其是灶台，它原本不是用来煮合成饭的。",
    "别那样看我。你现在可以先确认自己的钱、食物和旧终端，然后我们再讨论为什么环脊把我吐出来。",
  ],
  presentation: "dialogue",
  delayMs: 800,
  waitForPlayerStart: true,
};

const dungeonStatusPanel: Scenario["statusPanel"] = {
  enabled: true,
  title: "状态栏",
  items: [
    {
      id: "player_hp",
      label: "主角血量",
      type: "number",
      group: "player",
      initialValue: 100,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "受伤、治疗、陷阱或战斗会影响这个值。",
    },
    {
      id: "stamina",
      label: "耐力",
      type: "number",
      group: "player",
      initialValue: 80,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "奔跑、战斗、搬动物体、长时间探索会消耗耐力。",
    },
    {
      id: "torch_light",
      label: "火把余量",
      type: "number",
      group: "world",
      initialValue: 70,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "黑暗、潮湿、长时间探索会消耗；找到火源或补给时恢复。",
    },
  ],
};

const cyberStatusPanel: Scenario["statusPanel"] = {
  enabled: true,
  title: "状态栏",
  items: [
    {
      id: "trace_level",
      label: "追踪强度",
      type: "number",
      group: "world",
      initialValue: 12,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "潜入暴露、破解失败、躲避监控会改变追踪强度。",
    },
    {
      id: "heat",
      label: "街区警戒",
      type: "number",
      group: "world",
      initialValue: 20,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "枪声、安保反应、企业巡逻会改变警戒程度。",
    },
  ],
};

const gensokyoStatusPanel: Scenario["statusPanel"] = {
  version: 2,
  enabled: true,
  title: "状态栏",
  items: [
    {
      id: "spirit_power",
      label: "灵力",
      type: "number",
      group: "player",
      initialValue: 50,
      min: 0,
      max: 100,
      step: 5,
      bands: [
        { min: 0, max: 25, label: "枯竭", meaning: "行动和术式明显受限。" },
        { min: 26, max: 70, label: "平稳", meaning: "可以正常探索和行动。" },
        { min: 71, max: 100, label: "充盈", meaning: "更适合应对高消耗行动。" },
      ],
      visible: true,
      aiWritable: true,
      description: "施术、休息和使用灵力物品会改变。",
    },
    {
      id: "reimu_relation",
      label: "好感",
      type: "number",
      group: "character",
      initialValue: 0,
      min: -500,
      max: 1000,
      step: 25,
      bands: [
        { min: -500, max: -101, label: "敌对", meaning: "会拒绝合作，并可能主动阻碍玩家。" },
        { min: -100, max: 100, label: "陌生", meaning: "按眼前事实谨慎回应玩家。" },
        { min: 101, max: 500, label: "熟悉", meaning: "更愿意交流、合作或透露信息。" },
        { min: 501, max: 1000, label: "亲近", meaning: "高度信任玩家，并愿意提供重要帮助。" },
      ],
      visible: true,
      aiWritable: true,
      description: "所有角色共用这一定义，但每个人分别保存自己的数值。帮助、冒犯、欺骗或送礼会改变。",
    },
    {
      id: "mood",
      label: "异变压力",
      type: "number",
      group: "world",
      initialValue: 20,
      min: 0,
      max: 100,
      step: 10,
      bands: [
        { min: 0, max: 30, label: "平稳", meaning: "幻想乡大体平静。" },
        { min: 31, max: 70, label: "紧张", meaning: "异常开始影响人物和地点。" },
        { min: 71, max: 100, label: "失控", meaning: "异变会主动制造危险反馈。" },
      ],
      visible: true,
      aiWritable: true,
      description: "异常、冲突和解决异变会改变。",
    },
  ],
};

const gensokyoEquipmentSlots: Scenario["equipmentSlots"] = [
  {
    id: "accessory_1",
    targetId: "accessory",
    label: "配饰 1",
    description: "护符、戒指、眼镜等配饰。",
  },
];

const gensokyoItemDefinitions: Scenario["itemDefinitions"] = [
  {
    id: "spirit_tea",
    name: "灵茶",
    type: "consumable",
    description: "饮用后恢复两步灵力。",
    usable: true,
    consumeOnUse: true,
    useEffects: [{ statusId: "spirit_power", steps: 2 }],
  },
  {
    id: "sun_talisman",
    name: "日轮护符",
    type: "equipment",
    description: "装备时提高两步灵力。",
    equipSlotId: "accessory",
    equipmentModifiers: [{ statusId: "spirit_power", steps: 2 }],
  },
  {
    id: "moon_talisman",
    name: "月影护符",
    type: "equipment",
    description: "装备时提高一步灵力。",
    equipSlotId: "accessory",
    equipmentModifiers: [{ statusId: "spirit_power", steps: 1 }],
  },
];

const gensokyoInitialWorldState: Scenario["initialWorldState"] = {
  inventory: [
    {
      id: "spirit_tea",
      definitionId: "spirit_tea",
      name: "灵茶",
      type: "consumable",
      quantity: 2,
      description: "从神社茶盘上取来的灵茶。",
      updatedAt: 1,
    },
    {
      id: "sun_talisman",
      definitionId: "sun_talisman",
      name: "日轮护符",
      type: "equipment",
      quantity: 1,
      description: "带有温暖灵力的护符。",
      updatedAt: 1,
    },
    {
      id: "moon_talisman",
      definitionId: "moon_talisman",
      name: "月影护符",
      type: "equipment",
      quantity: 1,
      description: "带有清冷灵力的护符。",
      updatedAt: 1,
    },
  ],
  equipment: { accessory_1: "sun_talisman" },
};

const monetStatusPanel: Scenario["statusPanel"] = {
  enabled: true,
  title: "画中状态",
  items: [
    {
      id: "light_focus",
      label: "光色焦点",
      type: "text",
      group: "world",
      initialValue: "风中的草坡与阳伞",
      visible: true,
      aiWritable: true,
      description: "记录当前最值得观察的光、色、空气或构图主题。",
    },
    {
      id: "impression_tags",
      label: "印象标签",
      type: "tags",
      group: "world",
      initialValue: ["明亮", "风", "草坡"],
      visible: true,
      aiWritable: true,
      description: "玩家观察到新的光色或空间印象时追加或替换。",
    },
  ],
};

const megastructureStatusPanel: Scenario["statusPanel"] = {
  enabled: true,
  title: "状态栏",
  items: [
    {
      id: "route_confidence",
      label: "路径可信度",
      type: "number",
      group: "world",
      initialValue: 35,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "确认稳定入口、可复现转向、可靠地标或居民证词时提升；发现矛盾路线或伪装入口时降低。",
    },
    {
      id: "anchor_count",
      label: "路径锚点",
      type: "number",
      group: "world",
      initialValue: 0,
      min: 0,
      max: 6,
      visible: true,
      aiWritable: true,
      description: "只有玩家真正标记可复现路径锚点时增加，不要因为普通观察自动增加。",
    },
    {
      id: "safe_return",
      label: "安全回撤",
      type: "toggle",
      group: "world",
      initialValue: false,
      visible: true,
      aiWritable: true,
      description: "找到能从当前探索路线返回 4162号隔室或其他明确安全点的可靠路线后设为 true。",
    },
    {
      id: "permit_heat",
      label: "巡检关注",
      type: "number",
      group: "world",
      initialValue: 12,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "靠近禁区、触发警告牌、被巡检镜头记录或进入官方维护区时增加；避开监控或找到死角时可降低。",
    },
    {
      id: "signal_noise",
      label: "信号噪声",
      type: "number",
      group: "world",
      initialValue: 18,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "强电缆、雨水层、屏蔽墙、假路标或传感器干扰会提高测绘噪声。",
    },
    {
      id: "npc_trust",
      label: "人物信任",
      type: "number",
      group: "character",
      initialValue: 45,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "当前互动人物对玩家的信任。帮忙、尊重边界、兑现承诺会提高；威胁、攻击、欺骗会降低。",
    },
    {
      id: "npc_health",
      label: "人物生命",
      type: "number",
      group: "character",
      initialValue: 100,
      min: 0,
      max: 100,
      visible: true,
      aiWritable: true,
      description: "当前互动人物的身体状态。只有明确受伤、治疗、疲惫恢复或类似事件才改变。",
    },
    {
      id: "npc_mood",
      label: "人物心情",
      type: "text",
      group: "character",
      initialValue: "戒备",
      visible: true,
      aiWritable: true,
      description: "当前互动人物面对玩家时的短期情绪或态度。",
    },
  ],
};

export const builtInScenarios: Scenario[] = [
  {
    id: "ring_spine_colony",
    isBuiltin: true,
    title: "环脊群落",
    description:
      "巨构探索卡：从第九居住脊的 4162号隔室醒来，在生活化的巨构下城里与随身上古 AI 同行，框选未知入口，生成新地点、真实人物、可互动固定物品和可留下记录的探索痕迹。",
    creativeBrief: {
      wish: "一个普通人生活在失去说明书的上古巨构里，居民把高科技设施当成日用品。",
      planText: "# 世界概览\n\n环脊群落是一套失去说明书的上古居住系统。后来的人类住进它的房间、竖井和维护层，却只把净水口、恒温板、登记灯和维护核当成摊位、灶台、邻里规矩和旧家具。\n\n## 生活在这里的人\n\n主角是第九居住脊的普通居民；邻居们熟悉自己的生活经验，却不了解巨构的原始用途。随身上古 AI 厘核能看出这些用途错位，但它也不是万能说明书。\n\n## 可以做什么\n\n玩家从自己的隔室出发，和邻居交谈、检查被误用的设施、沿未知入口扩展地图，并决定新发现最后怎样进入居民的日常生活。",
      revisionInstruction: "减少纯粹的设施说明，多写居民日常生活和用途错位。",
      updatedAt: 1785801600000,
    },
    playerIdentity: ringSpinePlayerIdentity,
    startingLocation: megastructureStartingLocation,
    seedLocations: ringSpineSeedLocations,
    mapRegions: ringSpineMapRegions,
    presetLocations: ringSpinePresetLocations,
    openingScenes: ringSpineOpeningScenes,
    openingFirstMomentEvent: ringSpineOpeningFirstMomentEvent,
    mainObjective: ringSpineMainObjective,
    locationDesignGuide: ringSpineLocationDesignGuide,
    systemPrompt: ringSpineSystemPrompt,
    customOpening: ringSpineOpeningPrompt,
    imagePrompt: ringSpineImagePrompt,
    characterArtGuide: ringSpineCharacterArtGuide,
    characterProfiles: ringSpineCharacterProfiles,
    paragraphCount: "5",
    imageCount: "1",
    imagePosition: "interleaved",
    puzzleModeEnabled: false,
    coverImage: megastructureRingPlatformCover,
    styleReferenceImages: [megastructureStyleReference, megastructureYouthGearReference],
    referenceImage: megastructureStyleReference,
    statusPanel: megastructureStatusPanel,
    initialWorldState: ringSpineInitialWorldState,
  },
  {
    id: "megastructure_ring_tower",
    isBuiltin: true,
    title: "构造体：环脊群落",
    description:
      "巨构主义路径测绘卡：从第九居住脊的 4162号隔室出发，在环脊群落这座失落构造体残骸里测绘官方地图上不存在的通道。",
    playerIdentity: megastructurePlayerIdentity,
    startingLocation: megastructureStartingLocation,
    seedLocations: megastructureSeedLocations,
    mapRegions: megastructureMapRegions,
    presetLocations: megastructurePresetLocations,
    openingScenes: megastructureOpeningScenes,
    openingFirstMomentEvent: megastructureOpeningFirstMomentEvent,
    mainObjective: megastructureMainObjective,
    locationDesignGuide: megastructureLocationDesignGuide,
    systemPrompt: megastructureSystemPrompt,
    customOpening: megastructureOpeningPrompt,
    imagePrompt: megastructureImagePrompt,
    characterArtGuide: megastructureCharacterArtGuide,
    characterProfiles: megastructureCharacterProfiles,
    paragraphCount: "5",
    imageCount: "1",
    imagePosition: "interleaved",
    puzzleModeEnabled: false,
    coverImage: megastructureYouthGearReference,
    styleReferenceImages: [megastructureStyleReference, megastructureYouthGearReference],
    referenceImage: megastructureStyleReference,
    statusPanel: megastructureStatusPanel,
    initialWorldState: megastructureInitialWorldState,
  },
  {
    id: "touhou_fantasy_night",
    isBuiltin: true,
    title: "幻想乡",
    description:
      "东方 Project 世界观同人卡：从博丽神社出发，自由探索幻想乡，重点保持人物和场景不 OOC。",
    systemPrompt: gensokyoSystemPrompt,
    imagePrompt: gensokyoImagePrompt,
    characterArtGuide: gensokyoCharacterArtGuide,
    characterProfiles: gensokyoCharacterProfiles,
    paragraphCount: "6",
    imageCount: "1",
    imagePosition: "interleaved",
    puzzleModeEnabled: false,
    coverImage: gensokyoWarmPanoramaCover,
    statusPanel: gensokyoStatusPanel,
    equipmentSlots: gensokyoEquipmentSlots,
    itemDefinitions: gensokyoItemDefinitions,
    initialWorldState: gensokyoInitialWorldState,
  },
];

// Optional local world kit. No user saves are read here.
const installedWorlds = import.meta.glob('./world.local.json', { eager: true, import: 'default' });
const installed = installedWorlds['./world.local.json'] as Scenario | undefined;
if (installed?.id) builtInScenarios.splice(0, builtInScenarios.length, installed);
