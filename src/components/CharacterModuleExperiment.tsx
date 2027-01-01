import { useState } from "react";
import { ArrowLeft, FlaskConical, LoaderCircle, Timer } from "lucide-react";
import {
  generateCharacterPortraitVariants,
} from "../lib/api";
import { loadSettings } from "../lib/storage";
import type {
  ScenarioCharacterPortraitVariant,
  ScenarioCharacterProfile,
} from "../types/game";

const SOURCE_IMAGE_URL =
  "/generated-images/touhou-world-closure-qa-assets/reimu_cutout.png";
const HAPPY_BASE_IMAGE_URL =
  "/generated-images/breach_portrait_cutout_1784256098401_36e74ad18b94a55c.png";
const CALM_SOURCE_IMAGE_URL =
  "/generated-images/breach_portrait_cutout_1784257082354_74d3cdd453fc6b11.png";
const WINTER_HAPPY_IMAGE_URL =
  "/generated-images/breach_portrait_cutout_1784256176740_84dc5a57f7064a3c.png";
const BATCH_SHEET_IMAGE_URL =
  "/generated-images/character_portrait_1784259701338_eb617fea2cb871d4.png";
const MODULE_RESULT_BASE = "/generated-images/character-module-experiment/reimu";
const FULL_EXPRESSION_RESULT_BASE = `${MODULE_RESULT_BASE}/full-expression-sheet`;
const SINGLE_ACTION_BATCH_RESULT_BASE = "/generated-images/character-module-experiment/batch-two-character-single-actions";
const REIMU_MOOD_SHEET_RESULT_URL =
  "/generated-images/character_portrait_1784319942075_c3776c9c81ff00ea.png";

const batchProfiles: Array<{
  profile: ScenarioCharacterProfile;
  actionRequests: [string, string];
}> = [
  {
    profile: {
      id: "batch-reimu",
      name: "博丽灵梦",
      gender: "女",
      heightCm: 160,
      role: "博丽神社的巫女",
      description: "沉着自信、行动利落的幻想乡巫女。",
      appearance: "黑色长发，巨大红色蝴蝶结，红白露腋巫女服，宽大分离袖，手持御币。",
      visualPrompt: "东方 Project 的博丽灵梦，保持经典红白配色和标志性御币。",
      appearanceRules: "脸、黑色长发、巨大红色蝴蝶结、红白巫女服、分离袖和御币必须保持一致。",
    },
    actionRequests: [
      "完整单人全身立绘：灵梦侧身后撤闪避，重心明显移向后腿，御币横向护在身前，宽袖随动作展开，表情警觉；不要普通站立或待机姿势。",
      "完整单人全身立绘：灵梦压低重心向前施法，一手高举御币、一手结印，双腿形成稳定战斗步，表情专注；不要普通站立或待机姿势。",
    ],
  },
  {
    profile: {
      id: "batch-miku",
      name: "初音未来",
      gender: "女",
      heightCm: 158,
      role: "虚拟歌手",
      description: "明快、自信、具有舞台感染力的虚拟歌手。",
      appearance: "青绿色超长双马尾，黑灰无袖上衣，青绿色领带和装饰线，黑色袖套，短裙，过膝长靴，电子歌姬风格。",
      visualPrompt: "初音未来的经典虚拟歌手形象，保持标志性青绿色双马尾与电子舞台服装。",
      appearanceRules: "脸、青绿色超长双马尾、经典黑灰青绿服装、领带、袖套和长靴必须保持一致。",
    },
    actionRequests: [
      "完整单人全身立绘：初音未来做有明确重心移动的舞蹈跨步，一腿抬起、身体侧转、一手指向舞台前方，表情明快；不要普通站立或待机姿势。",
      "完整单人全身立绘：初音未来身体前倾进行热情演唱，一手握麦克风靠近嘴边、另一手向观众伸出，双腿形成有动势的舞台步，表情投入；不要普通站立或待机姿势。",
    ],
  },
];

const fourActionExperimentDefinitions = [
  {
    profile: batchProfiles[0].profile,
    referenceImage: "/generated-images/character_design_1784305991636_09f3a91c94dec4b4.png",
  },
  {
    profile: batchProfiles[1].profile,
    referenceImage: "/generated-images/character_design_1784306229842_8f09378828568e30.png",
  },
];

const fourActionRequest = [
  "四个完整人物新动作：参考人设图本身已经作为普通站立动作，不要在本图重复普通站立、自然待机、放松站姿或参考姿势的小幅变化。",
  "根据角色身份自动安排四个轮廓和动作意图明显不同的动态全身动作，并给每个动作配合清楚、自然且不同的表情。",
  "四格必须在身体朝向、重心、手臂、腿部和动作意图上都有明显区别；轻微的手势或表情变化不算新动作。",
  "优先覆盖交流或反应、移动或闪避、能力或舞台表演、强烈情绪或防御四类情境，具体动作由 AI 决定。",
  "四格都保持同一人物身份、脸、发型、服装、体型、头身比例、画风和细节完成度。",
].join("\n");

const batchExpressionRequest =
  "完整人物四表情：四格都完整绘制参考图中的同一个人物；身体姿势、身体朝向、头部角度、双手、手指、道具、发型轮廓、服装、人物大小和脚底位置完全一致。左上平静，右上开心，左下坚定或生气，右下惊讶。只改变眉毛、眼睛和嘴巴";

const combinedResults = [
  { title: "默认造型 / 平静", file: "batch-reimu-default-calm.png" },
  { title: "默认造型 / 开心", file: "batch-reimu-default-happy.png" },
  { title: "默认造型 / 生气", file: "batch-reimu-default-angry.png" },
  { title: "默认造型 / 悲伤", file: "batch-reimu-default-sad.png" },
  { title: "默认造型 / 惊讶", file: "batch-reimu-default-surprised.png" },
  { title: "默认造型 / 害羞", file: "batch-reimu-default-shy.png" },
  { title: "冬季造型 / 平静", file: "batch-reimu-winter-calm.png" },
  { title: "冬季造型 / 开心", file: "batch-reimu-winter-happy.png" },
  { title: "冬季造型 / 生气", file: "batch-reimu-winter-angry.png" },
  { title: "冬季造型 / 悲伤", file: "batch-reimu-winter-sad.png" },
  { title: "冬季造型 / 惊讶", file: "batch-reimu-winter-surprised.png" },
  { title: "冬季造型 / 害羞", file: "batch-reimu-winter-shy.png" },
];

const expressionModules = [
  { title: "平静表情透明层", file: "batch-face-calm-preview.png" },
  { title: "开心表情透明层", file: "batch-face-happy-preview.png" },
  { title: "生气表情透明层", file: "batch-face-angry-preview.png" },
  { title: "悲伤表情透明层", file: "batch-face-sad-preview.png" },
  { title: "惊讶表情透明层", file: "batch-face-surprised-preview.png" },
  { title: "害羞表情透明层", file: "batch-face-shy-preview.png" },
];

const featureModules = [
  { title: "平静眉眼嘴", file: "feature-layer-calm-preview.png" },
  { title: "开心眉眼嘴", file: "feature-layer-happy-preview.png" },
  { title: "生气眉眼嘴", file: "feature-layer-angry-preview.png" },
  { title: "悲伤眉眼嘴", file: "feature-layer-sad-preview.png" },
  { title: "惊讶眉眼嘴", file: "feature-layer-surprised-preview.png" },
  { title: "害羞眉眼嘴", file: "feature-layer-shy-preview.png" },
];

const experimentProfile: ScenarioCharacterProfile = {
  id: "character-module-reimu",
  name: "博丽灵梦",
  gender: "女",
  heightCm: 160,
  role: "博丽神社的巫女",
  appearance: "黑色长发，巨大的红色蝴蝶结，红白巫女服。",
  appearanceRules: "脸型、五官、发型、体型、头身比例和画风必须保持一致。",
  referenceImages: [
    {
      id: "character-module-source",
      image: "/generated-images/character_design_1784305991636_09f3a91c94dec4b4.png",
      usage: "identity",
      note: "灵梦普通站立人设参考",
    },
  ],
};

type ExperimentResults = {
  expressions: ScenarioCharacterPortraitVariant[];
};

type PortraitVariantMode = "expression" | "stage" | "stage_sheet";

type TimingResult = {
  title: string;
  mode: PortraitVariantMode;
  stageSheetCount?: 2 | 3 | 4;
  note: string;
  elapsedMs: number;
  variant: ScenarioCharacterPortraitVariant;
};

type BatchActionResult = {
  actionImage: string;
  expressionSheet: ScenarioCharacterPortraitVariant;
  elapsedMs: number;
};

type BatchCharacterResult = {
  profile: ScenarioCharacterProfile;
  referenceImage: string;
  actions: BatchActionResult[];
  elapsedMs: number;
};

type FourActionSheetResult = {
  profile: ScenarioCharacterProfile;
  referenceImage: string;
  variant: ScenarioCharacterPortraitVariant;
  elapsedMs: number;
};

const latestFourActionResults: FourActionSheetResult[] = [
  {
    profile: batchProfiles[0].profile,
    referenceImage: fourActionExperimentDefinitions[0].referenceImage,
    elapsedMs: 49400,
    variant: {
      id: "four-action-reimu-1784314343904",
      label: "博丽灵梦四个新动作",
      image: "/generated-images/character_portrait_1784314343904_7befb3c7190081db.png",
    },
  },
  {
    profile: batchProfiles[1].profile,
    referenceImage: fourActionExperimentDefinitions[1].referenceImage,
    elapsedMs: 56400,
    variant: {
      id: "four-action-miku-1784314400596",
      label: "初音未来四个新动作",
      image: "/generated-images/character_portrait_1784314400596_22cd23f8a2dab4b7.png",
    },
  },
];

const latestStageSheetResults: TimingResult[] = [
  {
    title: "三立绘 2×2 约束 A",
    mode: "stage_sheet",
    stageSheetCount: 3,
    note: "1024×1536 竖图，2×2 排版留空右下角，严格约束人物本体等高。",
    elapsedMs: 60600,
    variant: {
      id: "stage-sheet-3-grid-a",
      label: "三立绘 2×2 约束 A",
      image: "/generated-images/character_portrait_1784291668164_021fbf77b7903b5b.png",
    },
  },
  {
    title: "三立绘 2×2 约束 B",
    mode: "stage_sheet",
    stageSheetCount: 3,
    note: "与 A 使用相同要求重复生成，用于判断排版约束是否稳定。",
    elapsedMs: 50200,
    variant: {
      id: "stage-sheet-3-grid-b",
      label: "三立绘 2×2 约束 B",
      image: "/generated-images/character_portrait_1784291718590_871c25585de8c93b.png",
      cutoutImage: "/generated-images/breach_portrait_cutout_1784291719638_1cd412b875eba231.png",
    },
  },
  {
    title: "四立绘 2×2 约束 A",
    mode: "stage_sheet",
    stageSheetCount: 4,
    note: "1024×1536 竖图，保持 2×2 排版并加强人物本体等高约束。",
    elapsedMs: 94000,
    variant: {
      id: "stage-sheet-4-grid-a",
      label: "四立绘 2×2 约束 A",
      image: "/generated-images/character_portrait_1784291811849_a635a439aa5a240f.png",
    },
  },
  {
    title: "四立绘 2×2 约束 B",
    mode: "stage_sheet",
    stageSheetCount: 4,
    note: "与 A 使用相同要求重复生成，用于判断比例一致性是否稳定。",
    elapsedMs: 64100,
    variant: {
      id: "stage-sheet-4-grid-b",
      label: "四立绘 2×2 约束 B",
      image: "/generated-images/character_portrait_1784291876585_1c3dfd0e575840b6.png",
    },
  },
];

function ResultImage({
  title,
  image,
  note,
  compact = false,
}: {
  key?: string;
  title: string;
  image: string;
  note: string;
  compact?: boolean;
}) {
  return (
    <figure className={`grid min-h-0 grid-rows-[1fr_auto] border border-white/12 bg-[#111514] ${compact ? "self-start" : ""}`}>
      <div className={`${compact ? "" : "min-h-[360px]"} bg-[linear-gradient(45deg,#1b201f_25%,#161a19_25%,#161a19_50%,#1b201f_50%,#1b201f_75%,#161a19_75%)] bg-[length:24px_24px] p-4`}>
        <a href={image} target="_blank" rel="noreferrer" title="查看原始尺寸" className="block h-full cursor-zoom-in">
          <img
            src={image}
            alt={title}
            className={`${compact ? "" : "h-full max-h-[620px] object-bottom"} w-full object-contain`}
          />
        </a>
      </div>
      <figcaption className="border-t border-white/10 px-4 py-3">
        <div className="text-sm text-[#f0eee7]">{title}</div>
        <div className="mt-1 text-xs leading-5 text-white/50">{note}</div>
        <code className="mt-2 block break-all text-[10px] text-[#b7c8c2]/60">{image}</code>
      </figcaption>
    </figure>
  );
}

export function CharacterModuleExperiment() {
  const [status, setStatus] = useState("新实验已完成：一张六表情图可以批量切出六组眉眼嘴，并复用到两套服装；全身显示可读，但放大后仍有接缝，暂时不能作为正式素材。");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<ExperimentResults | null>(null);
  const [timingRunning, setTimingRunning] = useState(false);
  const [timingStatus, setTimingStatus] = useState("3、4 个完整立绘排版约束复测已完成");
  const [timingError, setTimingError] = useState("");
  const [timingResults, setTimingResults] = useState<TimingResult[]>(latestStageSheetResults);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStatus, setBatchStatus] = useState("最终实验尚未运行：复用现有人设，四个新动作全部单张生成，再为六个动作各生成四表情母图");
  const [batchError, setBatchError] = useState("");
  const [batchResults, setBatchResults] = useState<BatchCharacterResult[]>([]);
  const [fourActionRunning, setFourActionRunning] = useState(false);
  const [fourActionStatus, setFourActionStatus] = useState("实验已完成：灵梦出现明显纵向压缩和头身比变化；初音相对稳定，但仍有站姿重复");
  const [fourActionError, setFourActionError] = useState("");
  const [fourActionResults, setFourActionResults] = useState<FourActionSheetResult[]>(latestFourActionResults);

  const runFourActionExperiment = async () => {
    setFourActionRunning(true);
    setFourActionError("");
    setFourActionResults([]);
    try {
      const settings = loadSettings();
      const completed: FourActionSheetResult[] = [];
      for (const [index, definition] of fourActionExperimentDefinitions.entries()) {
        const referenceImageId = `${definition.profile.id}-four-action-reference`;
        const characterProfile: ScenarioCharacterProfile = {
          ...definition.profile,
          referenceImages: [
            {
              id: referenceImageId,
              image: definition.referenceImage,
              usage: "identity",
              note: "现有人设图，同时作为普通站立动作；四动作实验不得重复该姿势",
            },
          ],
        };
        setFourActionStatus(`第 ${index + 1}/2 张：正在生成${definition.profile.name}的四个新动作...`);
        const startedAt = Date.now();
        const generated = await generateCharacterPortraitVariants({
          settings,
          characterProfile,
          referenceImageId,
          stageHeightCm: definition.profile.heightCm,
          variantCount: 1,
          variantMode: "stage_sheet",
          stageSheetCount: 4,
          variantRequest: fourActionRequest,
        });
        const variant = generated.variants[0];
        if (!variant) throw new Error(`${definition.profile.name}四动作母图没有返回图片`);
        completed.push({
          profile: definition.profile,
          referenceImage: definition.referenceImage,
          variant,
          elapsedMs: Date.now() - startedAt,
        });
        setFourActionResults([...completed]);
      }
      setFourActionStatus("两张四动作母图已生成；请直接打开原图检查人物比例、身份一致性和每格细节。");
    } catch (caught) {
      setFourActionError(caught instanceof Error ? caught.message : String(caught));
      setFourActionStatus("双角色四动作实验中断");
    } finally {
      setFourActionRunning(false);
    }
  };

  const runCharacterBatchExperiment = async () => {
    setBatchRunning(true);
    setBatchError("");
    setBatchResults([]);
    try {
      const settings = loadSettings();
      const completed: BatchCharacterResult[] = [];
      for (const [characterIndex, definition] of batchProfiles.entries()) {
        const characterStartedAt = Date.now();
        const { profile } = definition;
        const referenceImage = fourActionExperimentDefinitions[characterIndex].referenceImage;
        const referenceImageId = `${profile.id}-single-action-reference`;
        const designProfile: ScenarioCharacterProfile = {
          ...profile,
          referenceImages: [{
            id: referenceImageId,
            image: referenceImage,
            usage: "identity",
            note: "现有人设图，同时作为动作 1",
          }],
        };

        setBatchStatus(`第 ${characterIndex + 1}/2 人：正在分别生成${profile.name}的动作 2、3...`);
        const generatedActionImages: string[] = [];
        for (const [requestIndex, variantRequest] of definition.actionRequests.entries()) {
          setBatchStatus(`第 ${characterIndex + 1}/2 人：正在生成${profile.name}动作 ${requestIndex + 2}/3...`);
          const result = await generateCharacterPortraitVariants({
            settings,
            characterProfile: designProfile,
            referenceImageId,
            stageHeightCm: profile.heightCm,
            variantCount: 1,
            variantMode: "stage",
            variantRequest,
          });
          const variant = result.variants[0];
          if (!variant) throw new Error(`${profile.name}动作 ${requestIndex + 2} 没有返回图片`);
          generatedActionImages.push(variant.image);
        }
        const actionImages = [
          referenceImage,
          ...generatedActionImages,
        ];

        const actions: BatchActionResult[] = [];
        for (const [actionIndex, actionImage] of actionImages.entries()) {
          setBatchStatus(`第 ${characterIndex + 1}/2 人：正在生成${profile.name}动作 ${actionIndex + 1}/3 的四表情母图...`);
          const startedAt = Date.now();
          const referenceId = `${profile.id}-action-${actionIndex + 1}`;
          const actionProfile: ScenarioCharacterProfile = {
            ...profile,
            referenceImages: [
              {
                id: referenceId,
                image: actionImage,
                usage: "identity",
                note: actionIndex === 0
                  ? "现有人设图本身作为标准站立动作"
                  : `单独生成的完整动作 ${actionIndex + 1}`,
              },
            ],
          };
          const expressionResult = await generateCharacterPortraitVariants({
            settings,
            characterProfile: actionProfile,
            referenceImageId: referenceId,
            stageHeightCm: profile.heightCm,
            variantCount: 1,
            variantMode: "stage_sheet",
            stageSheetCount: 4,
            variantRequest: batchExpressionRequest,
          });
          const expressionSheet = expressionResult.variants[0];
          if (!expressionSheet) {
            throw new Error(`${profile.name}动作 ${actionIndex + 1} 的四表情母图没有返回图片`);
          }
          actions.push({
            actionImage,
            expressionSheet,
            elapsedMs: Date.now() - startedAt,
          });
        }

        completed.push({
          profile,
          referenceImage,
          actions,
          elapsedMs: Date.now() - characterStartedAt,
        });
        setBatchResults([...completed]);
      }
      setBatchStatus("最终原图已生成：复用 2 张人设、单张生成 4 个新动作，并得到 6 张四表情母图。");
    } catch (caught) {
      setBatchError(caught instanceof Error ? caught.message : String(caught));
      setBatchStatus("双角色完整批次实验中断");
    } finally {
      setBatchRunning(false);
    }
  };

  const runExperiment = async () => {
    setRunning(true);
    setError("");
    setResults(null);
    try {
      const settings = loadSettings();
      setStatus("正在用一次图片模型请求生成 3×2 六表情表...");
      const expressionResult = await generateCharacterPortraitVariants({
        settings,
        characterProfile: experimentProfile,
        referenceImageId: "character-module-source",
        stageHeightCm: 160,
        variantCount: 1,
        variantMode: "expression_sheet",
        variantRequest:
          "六表情表：严格保持同一张脸、同一头部角度和同一发型，只生成平静、开心、生气、悲伤、惊讶、害羞六种眉眼嘴变化",
      });
      setResults({ expressions: expressionResult.variants });
      setStatus("六表情表已生成，可以开始固定切分和本地抠图。");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      setStatus("实验生成失败");
    } finally {
      setRunning(false);
    }
  };

  const runVariantTests = async (
    tests: Array<{
      title: string;
      mode: PortraitVariantMode;
      stageSheetCount?: 2 | 3 | 4;
      variantRequest: string;
      note: string;
    }>,
    completedStatus: string,
  ) => {
    setTimingRunning(true);
    setTimingError("");
    setTimingResults([]);
    try {
      const settings = loadSettings();
      const completed: TimingResult[] = [];
      for (const test of tests) {
        setTimingStatus(`正在测试：${test.title}`);
        const startedAt = Date.now();
        const generated = await generateCharacterPortraitVariants({
          settings,
          characterProfile: experimentProfile,
          referenceImageId: "character-module-source",
          stageHeightCm: 160,
          variantCount: 1,
          variantMode: test.mode,
          stageSheetCount: test.stageSheetCount,
          variantRequest: test.variantRequest,
        });
        const variant = generated.variants[0];
        if (!variant) throw new Error(`${test.title}没有返回图片`);
        completed.push({ ...test, elapsedMs: Date.now() - startedAt, variant });
        setTimingResults([...completed]);
      }
      setTimingStatus(completedStatus);
    } catch (caught) {
      setTimingError(caught instanceof Error ? caught.message : String(caught));
      setTimingStatus("计时测试中断");
    } finally {
      setTimingRunning(false);
    }
  };

  const runTimingTest = () => runVariantTests(
    [
      {
        title: "只更换表情",
        mode: "expression",
        variantRequest: "惊讶：身体、动作、服装和构图完全不变，只把眉毛、眼睛和嘴改成明显但自然的惊讶表情",
        note: "锁定身体和构图，只修改眉眼嘴。",
      },
      {
        title: "重新设计动作",
        mode: "stage",
        variantRequest: "施法动作：身体转向侧前方，右手举起御币，左手结印，宽大衣袖随动作展开，表情专注",
        note: "保留人物身份与核心服装，重新生成身体动作。",
      },
    ],
    "两项计时测试已完成",
  );

  const runStageSheetTest = () => runVariantTests(
    [
      {
        title: "三立绘 2×2 约束 A",
        mode: "stage_sheet",
        stageSheetCount: 3,
        variantRequest: "三立绘整图：左上平静站立，右上侧身交谈，左下举起御币施法；右下必须留空",
        note: "1024×1536 竖图，2×2 排版留空右下角，严格约束人物本体等高。",
      },
      {
        title: "三立绘 2×2 约束 B",
        mode: "stage_sheet",
        stageSheetCount: 3,
        variantRequest: "三立绘整图：左上平静站立，右上侧身交谈，左下举起御币施法；右下必须留空",
        note: "与 A 使用相同要求重复生成，用于判断排版约束是否稳定。",
      },
      {
        title: "四立绘 2×2 约束 A",
        mode: "stage_sheet",
        stageSheetCount: 4,
        variantRequest: "四立绘整图：左上平静站立，右上侧身交谈，左下防御架势，右下举起御币施法",
        note: "1024×1536 竖图，保持 2×2 排版并加强人物本体等高约束。",
      },
      {
        title: "四立绘 2×2 约束 B",
        mode: "stage_sheet",
        stageSheetCount: 4,
        variantRequest: "四立绘整图：左上平静站立，右上侧身交谈，左下防御架势，右下举起御币施法",
        note: "与 A 使用相同要求重复生成，用于判断比例一致性是否稳定。",
      },
    ],
    "3、4 个完整立绘排版约束复测已完成",
  );

  const runMoodSheetTest = () => runVariantTests(
    [
      {
        title: "完整人物喜怒哀乐",
        mode: "stage_sheet",
        stageSheetCount: 4,
        variantRequest: "完整人物喜怒哀乐情绪差分：四格都完整绘制参考图中的同一个人物，并以参考图的普通站立为统一基础。左上喜悦，右上愤怒，左下悲伤，右下轻松快乐。允许头部角度、肩膀、身体重心、手臂、手势和御币姿态随情绪自然小幅变化，但不要战斗、奔跑、跳跃或其他大动作；脸、发型、服装、体型、头身比例、人物大小和画风保持一致",
        note: "一次生成四张可直接使用的完整情绪立绘，变化不限于面部，不做脸部贴回。",
      },
    ],
    "完整人物喜怒哀乐母图已生成",
  );

  const resultJson = results
    ? JSON.stringify(
        {
          source: SOURCE_IMAGE_URL,
          happyBase: HAPPY_BASE_IMAGE_URL,
          calmSource: CALM_SOURCE_IMAGE_URL,
          winterHappy: WINTER_HAPPY_IMAGE_URL,
          expressions: results.expressions.map((variant) => ({
            label: variant.label,
            image: variant.image,
            cutoutImage: variant.cutoutImage,
          })),
        },
        null,
        2,
      )
    : "";

  return (
    <main className="min-h-screen bg-[#080b0a] px-4 py-5 text-[#f0eee7] sm:px-8">
      <div className="mx-auto max-w-[1480px]">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/12 pb-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-[#b9c8c1]/65">
              <FlaskConical size={15} />
              本地素材实验
            </div>
            <h1 className="mt-2 text-xl">人物造型与表情模块</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-white/50">
              本页验证“无五官人物基底 + 单张批量表情图 + 本地组合”。结果不会写入存档或人物档案。
            </p>
          </div>
          <div className="flex w-full max-w-full items-center gap-2 overflow-x-auto pb-1 xl:w-auto">
            <a
              href="/"
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-white/12 px-4 text-sm text-white/65 hover:border-white/24 hover:text-white"
            >
              <ArrowLeft size={16} />
              返回游戏
            </a>
            <button
              type="button"
              onClick={runCharacterBatchExperiment}
              disabled={running || timingRunning || batchRunning || fourActionRunning}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap bg-[#d9c58e] px-4 text-sm text-[#171914] disabled:cursor-wait disabled:opacity-55"
            >
              {batchRunning ? <LoaderCircle size={16} className="animate-spin" /> : <FlaskConical size={16} />}
              {batchRunning ? "最终批次生成中" : "最终测试：单张动作 + 四表情（10 次调用）"}
            </button>
            <button
              type="button"
              onClick={runExperiment}
              disabled={running || timingRunning || batchRunning || fourActionRunning}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#d9c58e]/45 px-4 text-sm text-[#d9c58e] disabled:cursor-wait disabled:opacity-55"
            >
              {running ? <LoaderCircle size={16} className="animate-spin" /> : <FlaskConical size={16} />}
              {running ? "生成中" : "重新生成六表情（会调用图片模型）"}
            </button>
            <button
              type="button"
              onClick={runTimingTest}
              disabled={running || timingRunning || batchRunning || fourActionRunning}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#d9c58e]/45 px-4 text-sm text-[#d9c58e] disabled:cursor-wait disabled:opacity-55"
            >
              {timingRunning ? <LoaderCircle size={16} className="animate-spin" /> : <Timer size={16} />}
              {timingRunning ? "计时中" : "测试表情与动作耗时（2 次调用）"}
            </button>
            <button
              type="button"
              onClick={runStageSheetTest}
              disabled={running || timingRunning || batchRunning || fourActionRunning}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#d9c58e]/45 px-4 text-sm text-[#d9c58e] disabled:cursor-wait disabled:opacity-55"
            >
              {timingRunning ? <LoaderCircle size={16} className="animate-spin" /> : <FlaskConical size={16} />}
              {timingRunning ? "实验进行中" : "复测 3/4 排版约束（4 次调用）"}
            </button>
            <button
              type="button"
              onClick={runMoodSheetTest}
              disabled={running || timingRunning || batchRunning || fourActionRunning}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#d9c58e]/45 px-4 text-sm text-[#d9c58e] disabled:cursor-wait disabled:opacity-55"
            >
              {timingRunning ? <LoaderCircle size={16} className="animate-spin" /> : <FlaskConical size={16} />}
              {timingRunning ? "实验进行中" : "生成完整人物喜怒哀乐（1 次调用）"}
            </button>
            <button
              type="button"
              onClick={runFourActionExperiment}
              disabled={running || timingRunning || batchRunning || fourActionRunning}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap border border-[#d9c58e]/45 px-4 text-sm text-[#d9c58e] disabled:cursor-wait disabled:opacity-55"
            >
              {fourActionRunning ? <LoaderCircle size={16} className="animate-spin" /> : <FlaskConical size={16} />}
              {fourActionRunning ? "四动作生成中" : "生成灵梦与初音四个新动作（2 次调用）"}
            </button>
          </div>
        </header>

        <div className="my-4 border border-white/10 bg-white/[0.025] px-4 py-3 text-sm text-white/58">
          {status}
          {error ? <div className="mt-2 text-[#e29b8f]">{error}</div> : null}
        </div>

        <section className="mb-7 border border-[#8fc7b6]/25 bg-[#8fc7b6]/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base text-[#f0eee7]">双角色四个新动作对照</h2>
              <p className="mt-1 max-w-4xl text-xs leading-5 text-white/48">
                直接复用现有人设图作为身份参考。人设已经算普通站立动作，所以新母图的四格全部要求明显不同的动态动作；没有二次表情生成、切图或贴脸。
              </p>
            </div>
            <span className="border border-[#8fc7b6]/35 px-3 py-1 text-xs text-[#8fc7b6]">
              2 人 × 1 张 2×2 母图
            </span>
          </div>
          <div className="mt-3 border-t border-white/10 pt-3 text-sm text-[#8fc7b6]">{fourActionStatus}</div>
          {fourActionError ? <div className="mt-2 text-sm text-[#e29b8f]">{fourActionError}</div> : null}
          {fourActionResults.map((result) => (
            <div key={result.profile.id} className="mt-5 border-t border-white/10 pt-4">
              <div className="mb-3 text-sm text-white/70">
                {result.profile.name}：{(result.elapsedMs / 1000).toFixed(1)} 秒
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                <ResultImage
                  title={`${result.profile.name}现有人设 / 普通站立`}
                  image={result.referenceImage}
                  note="这张图已经占用普通站立动作名额，本次没有重新生成它。"
                />
                <ResultImage
                  title={`${result.profile.name} / 四个新动作原始母图`}
                  image={result.variant.image}
                  note="一次图片模型调用直接生成四个完整动作；点击查看原始尺寸。"
                />
              </div>
            </div>
          ))}
        </section>

        <section className="mb-7 border border-[#8fc7b6]/25 bg-[#8fc7b6]/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base text-[#f0eee7]">灵梦完整人物喜怒哀乐实验</h2>
              <p className="mt-1 max-w-4xl text-xs leading-5 text-white/48">
                一次图片调用生成四张完整立绘。情绪会带动头部、肩膀、身体重心、手势和御币姿态的小幅变化，不局限于眉眼嘴，也不做脸部贴回。
              </p>
            </div>
            <span className="border border-[#8fc7b6]/35 px-3 py-1 text-xs text-[#8fc7b6]">
              1 次调用 / 42.7 秒
            </span>
          </div>
          <div className="mt-4">
            <ResultImage
              title="博丽灵梦 / 喜怒哀乐完整立绘原始母图"
              image={REIMU_MOOD_SHEET_RESULT_URL}
              note="左上喜悦、右上愤怒、左下悲伤、右下轻松快乐；四格均为可直接查看的完整人物，不是单独生成的脸。"
            />
          </div>
        </section>

        <section className="mb-7 border border-[#d9c58e]/25 bg-[#d9c58e]/[0.035] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base text-[#f0eee7]">单张动作 + 四表情最终实验</h2>
              <p className="mt-1 text-xs leading-5 text-white/48">
                每人复用现有人设作为动作 1，动作 2、3 各自单张生成；三个动作再分别生成一张四表情母图。没有双动作母图，也不重新生成人设。
              </p>
            </div>
            <span className="border border-[#d9c58e]/35 px-3 py-1 text-xs text-[#d9c58e]">
              2 人 ×（3 动作 × 4 表情）
            </span>
          </div>
          <div className="mt-3 border-t border-white/10 pt-3 text-sm text-[#d9c58e]">{batchStatus}</div>
          {batchError ? <div className="mt-2 text-sm text-[#e29b8f]">{batchError}</div> : null}
          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            <ResultImage
              title="博丽灵梦 / 3 动作 × 4 表情 / 全身总览"
              image={`${SINGLE_ACTION_BATCH_RESULT_BASE}/reimu/comparison-all-actions.png`}
              note="最终实验完成后显示：人设动作 1，加上两个单张生成动作；每个动作合成四种表情。"
            />
            <ResultImage
              title="博丽灵梦 / 3 动作 × 4 表情 / 脸部检查"
              image={`${SINGLE_ACTION_BATCH_RESULT_BASE}/reimu/comparison-all-faces.png`}
              note="最终实验完成后显示近景检查；本地贴回不调用 LLM 或图片模型。"
            />
            <ResultImage
              title="初音未来 / 3 动作 × 4 表情 / 全身总览"
              image={`${SINGLE_ACTION_BATCH_RESULT_BASE}/miku/comparison-all-actions.png`}
              note="最终实验完成后显示三个独立动作与各自四种表情。"
            />
            <ResultImage
              title="初音未来 / 3 动作 × 4 表情 / 脸部检查"
              image={`${SINGLE_ACTION_BATCH_RESULT_BASE}/miku/comparison-all-faces.png`}
              note="最终实验完成后显示三种动作的脸部比例、位置和接缝。"
            />
          </div>
          {batchResults.map((character) => (
            <div key={character.profile.id} className="mt-6 border-t border-white/12 pt-5">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <h3 className="text-base text-white/85">{character.profile.name}</h3>
                <span className="text-xs text-white/42">
                  本角色生成耗时 {(character.elapsedMs / 1000).toFixed(1)} 秒
                </span>
              </div>
              <div className="mt-4 space-y-4">
                {character.actions.map((action, actionIndex) => (
                  <div key={`${character.profile.id}-action-${actionIndex + 1}`}>
                    <div className="mb-2 text-sm text-white/68">
                      动作 {actionIndex + 1} / 四表情生成耗时 {(action.elapsedMs / 1000).toFixed(1)} 秒
                    </div>
                    <div className="grid gap-3 lg:grid-cols-2">
                      <ResultImage
                        title={`${character.profile.name}动作 ${actionIndex + 1} 参考`}
                        image={action.actionImage}
                        note={actionIndex === 0 ? "直接复用现有人设图。" : "单独一次图片调用生成的完整动作图。"}
                      />
                      <ResultImage
                        title={`${character.profile.name}动作 ${actionIndex + 1} / 四表情母图`}
                        image={action.expressionSheet.image}
                        note="平静、开心、坚定或生气、惊讶；身体与动作要求完全一致。"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>

        {timingStatus ? (
          <section className="mb-7 border border-[#d9c58e]/20 bg-[#d9c58e]/[0.035] p-4">
            <div className="text-sm text-[#d9c58e]">{timingStatus}</div>
            {timingError ? <div className="mt-2 text-sm text-[#e29b8f]">{timingError}</div> : null}
            {timingResults.length ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {timingResults.map((result) => (
                  <ResultImage
                    key={result.title}
                    title={`${result.title}：${(result.elapsedMs / 1000).toFixed(1)} 秒`}
                    image={result.variant.image}
                    note={`${result.note}${result.variant.cutoutImage ? " 自动抠图成功。" : " 未生成抠图。"}`}
                  />
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base text-white/80">完整人物四表情贴回实验</h2>
            <p className="mt-1 max-w-4xl text-xs leading-5 text-white/45">
              一次图片模型请求生成四个动作与服装基本一致的完整人物，再由本地流程拆成四格、抠掉纯色背景，并把四个头部贴回同一张原始立绘。
            </p>
          </div>
          <span className="border border-[#d9c58e]/35 px-3 py-1 text-xs text-[#d9c58e]">
            结论：表情可读，放大仍有重绘接缝
          </span>
        </div>
        <section className="mb-4 grid gap-3 lg:grid-cols-2">
          <ResultImage
            title="一次生成的完整人物四表情母图"
            image={`${FULL_EXPRESSION_RESULT_BASE}/source-sheet.png`}
            note="平静、开心、生气、惊讶共用相同动作和服装；人物位置仍有少量偏移。"
          />
          <ResultImage
            title="四张生成脸部放大"
            image={`${FULL_EXPRESSION_RESULT_BASE}/comparison-source-faces.png`}
            note="四张脸都来自完整人物母图，不是单独生成的头像。"
            compact
          />
        </section>
        <figure className="mb-4 border border-white/12 bg-[#111514] p-3">
          <a
            href={`${FULL_EXPRESSION_RESULT_BASE}/comparison-face-closeups-only.png`}
            target="_blank"
            rel="noreferrer"
            className="block cursor-zoom-in"
          >
            <img
              src={`${FULL_EXPRESSION_RESULT_BASE}/comparison-face-closeups-only.png`}
              alt="四种完整人物表情贴回同一原始立绘的近景对照"
              className="w-full object-contain"
            />
          </a>
          <figcaption className="border-t border-white/10 px-2 pt-3 text-xs leading-5 text-white/45">
            身体完全使用同一张原始立绘，只替换母图中重新绘制的头部。纯色背景已经本地抠除，没有再次调用图片模型。
          </figcaption>
        </figure>
        <figure className="mb-7 border border-white/12 bg-[#111514] p-3">
          <a
            href={`${FULL_EXPRESSION_RESULT_BASE}/comparison-face-portraits.png`}
            target="_blank"
            rel="noreferrer"
            className="block cursor-zoom-in"
          >
            <img
              src={`${FULL_EXPRESSION_RESULT_BASE}/comparison-face-portraits.png`}
              alt="同一身体与四种头部表情的全身对照"
              className="w-full object-contain"
            />
          </a>
          <figcaption className="border-t border-white/10 px-2 pt-3 text-xs leading-5 text-white/45">
            全身缩略图中表情可以正常阅读；放大后仍能看出头发边缘、脸型和笔触是重新生成的，暂时不建议直接接入正式人物素材流程。
          </figcaption>
        </figure>

        <section className="mb-7 grid gap-3 lg:grid-cols-3">
          <ResultImage
            title="原始人物立绘"
            image={HAPPY_BASE_IMAGE_URL}
            note="保留身体、服装、发型、脸型和原始构图。"
          />
          <ResultImage
            title="无五官基底（本地模拟）"
            image={`${MODULE_RESULT_BASE}/faceless-base-default.png`}
            note="这张只用于验证组合逻辑；正式方案需要在人物生成阶段直接产出干净的无五官基底。"
          />
          <ResultImage
            title="一次生成的六表情图"
            image={BATCH_SHEET_IMAGE_URL}
            note="一次图片模型请求得到六格，再由本地流程切成平静、开心、生气、悲伤、惊讶、害羞。"
          />
        </section>

        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base text-white/80">真正模块化的放大检查</h2>
            <p className="mt-1 text-xs leading-5 text-white/45">
              身体和脸型不变，只替换眉眼嘴。放大图用于检查接缝，不能只看全身缩略图。
            </p>
          </div>
          <span className="border border-[#d9c58e]/35 px-3 py-1 text-xs text-[#d9c58e]">
            结论：方向成立，当前素材质量未通过
          </span>
        </div>
        <figure className="mb-4 border border-white/12 bg-[#111514] p-3">
          <img
            src={`${MODULE_RESULT_BASE}/comparison-feature-closeups.png`}
            alt="无五官基底与六种表情的放大接缝检查"
            className="w-full object-contain"
          />
        </figure>
        <figure className="mb-7 border border-white/12 bg-[#111514] p-3">
          <img
            src={`${MODULE_RESULT_BASE}/comparison-feature-portraits.png`}
            alt="两套服装复用同一组六表情的全身结果"
            className="w-full object-contain"
          />
          <figcaption className="border-t border-white/10 px-2 pt-3 text-xs leading-5 text-white/45">
            同一组六表情已经复用到默认服装和冬季服装，共得到十二张组合图，没有新增图片模型请求。
          </figcaption>
        </figure>

        <h2 className="mb-3 text-base text-white/80">一次批量图切出的六组眉眼嘴</h2>
        <section className="mb-7 grid gap-3 md:grid-cols-3">
          {featureModules.map((result) => (
            <div key={result.file} className="contents">
              <ResultImage
                title={result.title}
                image={`${MODULE_RESULT_BASE}/${result.file}`}
                note="固定坐标切分出的局部处理层；不是重新生成一张完整立绘。"
              />
            </div>
          ))}
        </section>

        <h2 className="mb-3 text-base text-white/80">大小校准对照</h2>
        <section className="mb-7 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <ResultImage title="原始立绘" image={HAPPY_BASE_IMAGE_URL} note="原始脸部大小和位置基准。" />
          <ResultImage
            title="第一次贴图"
            image={`${MODULE_RESULT_BASE}/batch-reimu-default-calm.png`}
            note="脸部偏宽，眼睛和嘴整体偏低。"
          />
          <ResultImage
            title="调整大小后"
            image={`${MODULE_RESULT_BASE}/size-calibrated-default-calm.png`}
            note="横向缩小 6%、纵向缩小 14%，并重新向上对齐；没有再次调用图片模型。"
          />
          <ResultImage
            title="再缩小一档"
            image={`${MODULE_RESULT_BASE}/size-smaller-default-calm.png`}
            note="横向缩小 12%、纵向缩小 20%，并保持眼睛位置基本不变；没有再次调用图片模型。"
          />
        </section>

        <section className="grid gap-3 lg:grid-cols-[1.25fr_0.95fr]">
          <figure className="border border-white/12 bg-[#111514] p-3">
            <img
              src={`${MODULE_RESULT_BASE}/comparison-batch-portraits.png`}
              alt="两套造型与六种表情的十二张组合结果"
              className="w-full object-contain"
            />
          </figure>
          <figure className="border border-white/12 bg-[#111514] p-3">
            <img
              src={`${MODULE_RESULT_BASE}/comparison-batch-faces.png`}
              alt="批量切分后的六张透明表情层"
              className="w-full object-contain"
            />
          </figure>
        </section>

        <h2 className="mb-3 mt-7 text-base text-white/80">六个透明表情层</h2>
        <section className="grid gap-3 md:grid-cols-3">
          {expressionModules.map((result) => (
            <div key={result.file} className="contents">
              <ResultImage
                title={result.title}
                image={`${MODULE_RESULT_BASE}/${result.file}`}
                note="棋盘格区域为透明背景；实际合成文件保留完整画布坐标。"
              />
            </div>
          ))}
        </section>

        <h2 className="mb-3 mt-7 text-base text-white/80">两套服装的十二张组合素材</h2>
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {combinedResults.map((result) => (
            <div key={result.file} className="contents">
              <ResultImage
                title={result.title}
                image={`${MODULE_RESULT_BASE}/${result.file}`}
                note="失败对照：身体虽然保持不变，但替换后的脸型和五官已经偏离原人物。"
              />
            </div>
          ))}
        </section>

        <h2 className="mb-3 mt-7 text-base text-white/80">生成来源</h2>

        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <ResultImage title="原始参考" image={SOURCE_IMAGE_URL} note="现有灵梦透明抠图，仅作为人物身份参考。" />
          <ResultImage title="单次生成的六表情表" image={BATCH_SHEET_IMAGE_URL} note="六格结构正确，但模型重新解释了人物的脸，因此不能直接作为表情模块。" />
          <ResultImage title="默认服装基底" image={HAPPY_BASE_IMAGE_URL} note="身体、动作和服装保持不变，只覆盖表情层。" />
          <ResultImage title="冬季服装基底" image={WINTER_HAPPY_IMAGE_URL} note="同一批六个表情直接复用，不再调用图片模型。" />
          {results?.expressions.map((variant) => (
            <div key={variant.id} className="contents">
              <ResultImage
                title="单次生成的 3×2 六表情表"
                image={variant.image}
                note="固定顺序为平静、开心、生气、悲伤、惊讶、害羞；后续按六个等分格本地切开。"
              />
            </div>
          ))}
        </section>

        {resultJson ? (
          <pre
            data-testid="character-module-result-json"
            className="mt-4 overflow-auto border border-white/10 bg-black/25 p-4 text-[11px] leading-5 text-white/45"
          >
            {resultJson}
          </pre>
        ) : null}
      </div>
    </main>
  );
}
