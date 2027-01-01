import { SCENE_ACTIVITY_BRIEF } from "./scene/stagingBriefs";
import { normalizeScenarioLocationVisualFacts } from "../shared/locationVisualFacts";
import { normalizeLocationImagePrompt, previousLocationImagePrompt } from "../shared/locationImagePrompt";

function cleanText(value: unknown, maxLength: number) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

// T14–T21 teaching keeps content and local lighting separate until composition.
export function buildLocationVisualBriefPrompt(params: {
  title?: unknown;
  description?: unknown;
  worldSetting?: unknown;
  worldImageStyle?: unknown;
  locationDesignGuide?: unknown;
  targetRegion?: any;
  targetRegions?: any[];
  locations?: any[];
  generationInstruction?: unknown;
  creatorSession?: unknown;
  worldSourceMode?: unknown;
  worldSourceName?: unknown;
  contentRulesOnly?: boolean;
  /** Formatted knowledge entries of the target regions only. */
  regionKnowledge?: string;
  /** World-wide time of day shared by every scene (RULES T10/T15), e.g. 傍晚. */
  worldTimeOfDay?: unknown;
}) {
  const generationInstruction = cleanText(params.generationInstruction, 2000);
  const worldTimeOfDay = cleanText(params.worldTimeOfDay, 40);
  const locations = (Array.isArray(params.locations) ? params.locations : []).map((location) => ({
    id: cleanText(location?.id, 80),
    ...(params.targetRegions ? { regionId: cleanText(location?.regionId, 80) } : {}),
    name: cleanText(location?.name, 80),
    description: cleanText(location?.description, 600),
    floorLabel: cleanText(location?.floorLabel, 80),
    ...(location?.lightMode === "fixed" ? { lightMode: "fixed" as const } : location?.lightMode === "world" ? { lightMode: "world" as const } : {}),
    ...(cleanText(location?.fixedLight, 300) ? { fixedLight: cleanText(location?.fixedLight, 300) } : {}),
    ...(location?.generationMode === "connector" ? { isConnector: true } : {}),
    // A fresh rewrite starts from the place facts; the current draft carries old rules (路标, 此刻没人)
    // and is the base only when the creator asked for a specific change. An invalidated draft after
    // an author edit is still passed, reference-only, so the author's concrete content survives.
    ...(generationInstruction ? { imagePromptHint: normalizeLocationImagePrompt(location?.imagePromptHint) } : {}),
    previousImagePromptHint: previousLocationImagePrompt(location || {}),
    visualFacts: normalizeScenarioLocationVisualFacts(location?.visualFacts),
    directConnections: (Array.isArray(location?.directConnections) ? location.directConnections : [])
      .filter((connection: any) => connection && typeof connection === "object")
      .slice(0, 12)
      // The id is topology, not a visible fact; the painter only gets names.
      .map((connection: any) => ({
        name: cleanText(connection?.name, 80),
        description: cleanText(connection?.description, 400),
        spaceType: cleanText(connection?.spaceType, 160),
        regionName: cleanText(connection?.regionName, 80),
        visibleFeature: cleanText(connection?.visibleFeature, 240),
      })),
  }));
  const rules = `
你要为一个第一人称 360 度探索游戏写背景画的画面说明，交给图片模型去画。程序会另外加上全景规格、视角高度、画风和固定要求，你只写每个地点自己的 content（画面内容），以及按需填写的 lighting（光影，普通自然采光的地点可留空字符串 ""）。

写法：像对一位画师口述一张画，具体、自然、能直接画出来。
1. 第一句“画面内容是……”说清这是哪里，以及是什么样的室内或室外空间。若这里有明确的主人、经营者或知名作品里的鲜明归属（例如某角色开的店铺、某作品的代表场所），自然点出归属与整体气质。
2. 这里是某部作品里的地方时，先写原作里大家一眼认得出的、看得见的样子（长着什么花、什么式样的建筑、什么颜色的水），这比自己编的设施更重要；资料里没有的设施不要添。需要时可以用一句地势或位置交代它为什么长这样（建在山顶，所以四面是天；在地底深处，所以看不见天空）。
3. 重点写清这里真实的建筑格局、陈设布置、生活痕迹与地貌层次；店铺、神社、酒馆或房间里自然会有的器物、书卷、暖帘、茶具或日常细节，只要符合这个地方本来的样子都可以自然写出来，让画面富有真实生活气息。${SCENE_ACTIVITY_BRIEF}只写地点确有的标识，不另编装饰性题字。不要写“最醒目的主体”“构成主体”这类说法。
4. 出口从主体里自然长出来，照它本来的样子写（石板路穿过鸟居、拉门开着、被树挡住一半的小土路），主出口写透过它能看见的另一边。
5. 最后一句写其余地方被什么围着（树林、木墙、岩壁），只写有什么，不写“没有别的门”。
content 一般 100–200 字，写清楚这个地方真实的样子就停。

必须遵守：
- 只写画面里看得见的东西。不写连接、热点、地点 id、“可以前往”“通往某地”这类后台说法，不写玩家用途、功能或故事安排。
- directConnections 里的每一个相邻地点，都要在画面里变成一个看得见的出口（门、门口、鸟居、石阶、路口、小路、岩洞口），不能省略，也不要另外多画别的门或路。出口之间靠它们本身的样子分开：路面不一样（石板路、土路、竹林小径）、门的式样不一样、透过去看见的景色不一样。出口有主次：一两条是主路，其余小一些、半遮住。
- 门后能看见的东西，以相邻地点的资料为主；远处景色可以按这个世界和区域资料写。
- 室内地点镜头在屋里：先写围住人的墙、书架、隔扇，再写门。
- 不写以观看者为准的方位（前方、身后、左侧、右侧、一侧、另一侧、正面、左边、右边）。物件之间的关系可以写（“拜殿旁边连着住屋”“住屋后面有条小土路”）。
- 当前地点名称可以写进第一句，同一句里说清这是什么样的空间、室内还是室外。相邻地点的名称只有门牌、招牌、匾额上自然会出现时才写。
- 不写视角高度、相机位置，不用“视点位于”。不写画风，不重复全景规格。
- 不自己决定天气、季节或临时状态，地点资料本身就是这样时才写。
- 不用文艺比喻和“充满故事感”这类不能决定画面的话。
- lighting（选填，普通场所可留空 ""）：不要为了凑字段给普通晴朗白天的场景硬编一句“自然日光、阴影柔和”。只有当这个地方的光源、明暗氛围或特定时刻对它本身的画面质感真正重要时，才用一到两句自然中文写清光从哪来、有什么氛围——任何题材与世界都适用（例如地底/洞窟/封闭室内的固定光源、赛博朋克霓虹、烛火大厅、月夜庭院、薄雾海港、发光森林、奇幻或科幻异色天光、室内本应点亮的暖灯或灯笼等），不强行要求平光，也不要求把室内灯具熄灭；普通日常采光场景直接留空 ""，把自然光影交给画风与画师自由发挥。
  - 若当前地点或所属区域带 fixedLight（或 lightMode 为 fixed），必须按 fixedLight 写清本地恒定光源，不引入外界阳光或世界时刻。
  - 若指定了世界统一时刻（如清晨、傍晚、深夜），所写 lighting 须与该时刻一致；未指定时刻的普通日常场景可直接留空 ""。

连接空间（地点带 isConnector: true）：
- 这类地点会拿相邻地点已经画好的全景作参考图来画，程序会在开头说明参考图是什么。连着两个地点时有两张参考图（它的两条 directConnections）；只连着一个地点时（例如走到头的房间）只有一张参考图，就是它唯一的那条 directConnections，只开这一个出口。
- content 写这处连接空间本身的样子，需要时用地势交代它为什么长这样，例如“灯塔建在海崖顶上，镇子在崖下，所以只有这一条在岩壁上凿出来的石阶”。
- 两端各写成一个出口，出口外那一眼沿用对应参考图的建筑样式、材质、颜色。用普通空间称呼（“参考图里的神社”“参考图里的地下室”），不要用“第一张”“第二张”，因为上传顺序由程序决定。参考图里已经看得见的东西不再用文字复述；只描述本连接空间及出口与参考图的一致关系。
- lighting 以“和参考图是同一时刻。”开头，需要时再补一句这里的光从哪来。

${generationInstruction ? `这次只为马上要生成的图片整理临时画面要求：
- 以每个地点现有的 imagePromptHint 为基础，只落实下面这句话确实要求改变的可见内容。
- 按上面的 content 和 lighting 写法返回修改后的完整结果（普通日常采光地点 lighting 可留空 ""），不要只返回补充词句。
- 不改地点身份、世界设定、人物档案或路线；没有被要求改变的内容保持原意。

创作者对这次生成的要求：
${generationInstruction}` : ""}

范文（三个不同题材的原创世界，只学写法，不抄内容；当前地点的物件只从它自己的资料和它所在的世界里来）：

范文一：沙海绿洲集市的入口（原创沙漠世界，室外，普通自然采光——无需另写光影）
content：画面内容是沙海绿洲集市的入口，一片被土黄色泥砖房围起来的开阔室外广场。空地平整宽敞，带着浓郁的沙漠商贸气息，泥砖墙与木凉棚造型古朴大气，广场边停着一辆大木商车。一座刷成白色的宽大拱门是集市的正门，拱门里露出挂着彩色遮阳布的整齐摊棚；拱门旁边的墙根有一道很窄的石阶，往上通到泥砖房的屋顶平台；泥砖房之间还留着一条平整土路，路的尽头是一片棕榈树和清澈水面。其余地方被泥砖房和低矮的土墙围着。
lighting：""

范文二：深蓝站的观察舱（原创科幻世界，海底研究站，室内，固定光源）
content：画面内容是深蓝站的观察舱，一间建在海底研究站边缘的圆形金属舱室。研究站深在海底，厚重的弧形合金舱壁透出利落的工业科研设计感，一整面弧形加厚玻璃窗外是漆黑的海水，偶尔有发光的小鱼游过。舱室中央立着一张线条简洁的弧形主控台，四周走道宽敞整洁。圆形的气密舱门开着，门外是一条亮着白色顶灯的金属走廊；舱壁下方还有一道半人高的检修门，里面露出整齐的管路通道。其余地方被金属舱壁、简洁仪表面板和嵌入式舱柜围着。
lighting：海底照不到阳光，光来自舱顶的冷白色灯带和仪表面板的蓝绿色微光；玻璃窗外是深黑的海水，主控台一带最亮。

范文三：灰石要塞的地下酒窖（原创西方奇幻世界，地下室，固定光源）
content：画面内容是灰石要塞的地下酒窖，一间挖在要塞地基下面的高挑石砌地窖。拱顶下沿墙整齐排列着巨大的橡木酒桶，石板地面旁码着木箱、酒塞与铜酒瓢，透出古老城堡地窖的厚重生活感。一段宽石阶从地窖一头往上，石阶顶上是一扇包着铁皮的木门，门缝里透出上面厨房的火光；酒桶后面的石墙上有一道很矮的旧拱门，里面是一条幽暗的窄石廊。其余地方被粗糙的石墙和石砌拱顶围着。
lighting：地窖在地下，照不到外面的光，光来自墙上两支火把和石阶顶上门缝漏下来的火光，橙黄色的光只照亮石阶附近，酒桶之间和拱顶深处很暗。


连接空间范文（isConnector: true，原创世界，两端是渡口广场和山上的旧灯塔）
content：“画面内容是盐湾镇通往旧灯塔的海崖石阶，一段室外的崖边台阶路。灯塔建在海崖顶上，镇子在崖下，所以只有这一条在岩壁上凿出来的石阶，旁边拉着一道铁链扶手。
石阶一头往下，台阶尽头露出石板广场和晾着的渔网，样式和颜色和参考图里的广场一样。另一头往上，穿过一道窄窄的岩缝，岩缝里露出白色灯塔的塔身，和参考图里的灯塔一样。其余地方被海崖岩壁和崖下的海面围着。”
lighting：“和两张参考图是同一时刻。现在是傍晚，夕阳从海面方向照在岩壁上，石阶被染成暖橙色，岩缝里比较暗。”

当前流程的输入边界：
- 地点资料里的 description、spaceType 和相邻地点的 visibleFeature 是规划路线时写的。里面讲用途和路怎么走的说法（分流、交汇、中转、通往某地、界线），落到画面上就是这里几条路、几道门本身的样子；资料${generationInstruction ? "和旧 imagePromptHint " : ""}里为了标出路线写的路标、木牌、界碑、指路石柱，画成路口本身。
- 相邻地点的描述只供理解直接入口，不得越过目标地点看见第二层地点，不把相邻地点自己的路线当作当前地点的入口。
${locations.some(location => location.previousImagePromptHint) ? "- previousImagePromptHint 是修改前已失效的图片句，仅供保留未被要求改变的画面内容，不是当前图片句或连接依据。当前地点名称、描述、区域风貌和作者本次修改优先；旧句中的入口、目标和门外内容必须按当前 directConnections 重新编写，不能恢复已取消的入口或旧地点身份。不要照搬旧句，返回完整的新 content 和 lighting。\n" : ""}${generationInstruction ? `- 地点现有的 imagePromptHint 如果还是旧写法（写了作品名、视点、方位、“没有别的门或路”、路线意图或把光影混在正文里），只取其中本地点自己的可见物件和材质，按本规则重写成 content 和 lighting。旧句里的出口、门外景物和远处地名一律作废，只按当前 directConnections 重写；旧句没有依据的邻近建筑（例如当前地点资料里没有的建筑）不要保留。旧句一概不作画面依据。
` : ""}`;
  if (params.contentRulesOnly) return rules;
  const regions = (params.targetRegions || [params.targetRegion]).map(region => {
    const description = cleanText(region?.description, 900);
    const visualGuide = cleanText(region?.visualGuide, 1200);
    return {
      id: cleanText(region?.id, 80),
      name: cleanText(region?.name, 80),
      description,
      ...(visualGuide && visualGuide !== description ? { visualGuide } : {}),
      floorLabel: cleanText(region?.floorLabel, 80),
      ...(cleanText(region?.fixedLight, 300) ? { fixedLight: cleanText(region?.fixedLight, 300) } : {}),
    };
  });
  return `${rules}
世界资料：
标题：${cleanText(params.title, 120) || "未命名"}
作品来源类型：${cleanText(params.worldSourceMode, 40) || "unspecified"}
所属作品或世界名称：${cleanText(params.worldSourceName, 160) || "无"}
简介：${cleanText(params.description, 800) || "无"}
世界设定：${cleanText(params.worldSetting, 3000) || "无"}
共同画风：${normalizeLocationImagePrompt(params.worldImageStyle, "共同画风") || "无"}
世界统一时刻：${worldTimeOfDay || "未指定（普通自然采光场景 lighting 可直接留空 \"\"）"}
地点共同设计原则：${cleanText(params.locationDesignGuide, 1800) || "无"}

${params.regionKnowledge ? `本区域已整理的资料（只从中取当前画面看得见的内容，例如建筑样式、材质、颜色和地貌；身份、历史、关系等看不见的内容不写进 imagePromptHint；未确认项不能画成确定的原作特征）：
${params.regionKnowledge}

` : ""}当前区域资料：
${JSON.stringify(regions)}

需要改写的地点：
${JSON.stringify(locations)}

必须原样保留每个地点的 id，并为每个地点返回 content 和 lighting（普通自然采光地点 lighting 可留空 ""）。只返回合法 JSON，不要 Markdown，不要解释：
{
  "briefs": [
    { "id": "原地点 id", "content": "以“画面内容是”开头的画面内容段，不含视角高度、光影、画风和固定规格", "lighting": "选填；仅在光源、明暗氛围或时刻对当前画面真正重要时写 1–2 句，普通自然采光地点留空字符串 \"\"" }
  ],
  "notes": ["最多 3 条确实需要创作者确认的问题；没有就留空"]
}
`;
}
