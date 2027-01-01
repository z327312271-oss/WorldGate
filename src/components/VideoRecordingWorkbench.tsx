import { Check, ChevronLeft, ChevronRight, Copy, Film, Play } from "lucide-react";
import { useState } from "react";

type RecordingCard = {
  id: string;
  shot: string;
  title: string;
  narration: string;
  steps: string[];
  expected: string;
  input?: string;
  assets: string[];
  entry: "reset" | "direct" | "material";
  href: string;
  buttonLabel: string;
};

type RecordingStage = {
  title: string;
  description: string;
  layout?: "slides" | "grid" | "terminal";
  frames?: Array<{ src: string; label: string }>;
  terminalLines?: string[];
};

const cards: RecordingCard[] = [
  {
    id: "shot-1",
    shot: "镜头 1",
    title: "开场｜点击入口进入世界",
    narration: "我做了一个游戏，能带每个人进入自己想去的世界。比如，眼前这个世界。这些地方是真的可以进入的，就像这里，我点一下——",
    steps: ["从神社前庭自然转动视角", "指向拜殿或侧室入口", "说到“点一下”时点击", "停顿让缩进转场完整发生"],
    expected: "从可自由观察的正式全景进入下一处真实场景。",
    assets: ["存档：save_world_gate_video_demo_v3", "起点：video_hakurei_courtyard"],
    entry: "reset",
    href: "/?loadSave=save_world_gate_video_demo_v3",
    buttonLabel: "复位到第一个画面",
  },
  {
    id: "shot-2",
    shot: "镜头 2",
    title: "进入下一场景并打开大地图",
    narration: "我就真的走进了下一个场景。要是嫌一个个走太慢，也可以打开大地图，直接去一个更远的地方。",
    steps: ["先完成镜头 1 的进门", "新场景完全出现后打开地图", "点击远处地点", "录下地图缩进和场景切换"],
    expected: "地图会在存档载入完成后自动打开，可直接选择远处地点。",
    assets: ["复用完整幻想乡视频存档", "大地图与地点缩进转场"],
    entry: "reset",
    href: "/?loadSave=save_world_gate_video_demo_v3&openMap=1",
    buttonLabel: "复位并打开大地图",
  },
  {
    id: "shot-4",
    shot: "镜头 4",
    title: "红魔馆生成前｜雾之湖北岸",
    narration: "而且，这张地图还可以继续生长。比如我现在来到地图边缘，框选这个入口，再告诉 AI 我想去什么样的地方。",
    steps: ["进入后大地图自动打开", "录没有红魔馆的完整地图", "关闭地图并框选湖岸小路", "输入文字并提交"],
    expected: "地图北侧没有红魔馆；当前场景是无人、无建筑的雾之湖北岸。",
    input: "生成红魔馆",
    assets: ["存档：save_video_recording_map_before", "场景：video_misty_lake_north_shore"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_map_before&openMap=1",
    buttonLabel: "复位到生成前",
  },
  {
    id: "shot-5",
    shot: "镜头 5",
    title: "红魔馆生成后｜地图长出新区",
    narration: "等它生成完成后，一块新的区域就直接长在地图上了。而且里面真的还有可以继续探索的场景。",
    steps: ["进入后大地图自动打开", "录红魔馆地图块出现", "点击红魔馆正门", "停顿让转场覆盖加载"],
    expected: "红魔馆出现在雾之湖北岸上方，正门标记可以进入。",
    assets: ["存档：save_video_recording_map_after", "入口：雾之湖北岸 → 红魔馆正门"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_map_after&openMap=1",
    buttonLabel: "复位到生成后",
  },
  {
    id: "shot-5a",
    shot: "镜头 5A",
    title: "另一个人的世界｜环脊群落",
    narration: "当然，换一个人，想去的世界也可以完全不一样。",
    steps: ["从幻想乡切到世界卡", "展示环脊群落", "短暂停留巨构世界信息", "切到创作者模式入口"],
    expected: "直接打开环脊群落世界卡，不需要复位游戏存档。",
    assets: ["内置世界卡：ring_spine_colony", "创作者模式入口"],
    entry: "direct",
    href: "/?recordingScenario=ring_spine_colony",
    buttonLabel: "打开环脊群落世界卡",
  },
  {
    id: "shot-6",
    shot: "镜头 6",
    title: "地图很大，但人物不会动",
    narration: "但不管是什么世界，只把地点做出来都还不够。地图越扩越大，我反而开始觉得越来越空洞。里面的人物还是只会站在原地。",
    steps: ["先录大地图和多个地点", "打开旧版人物实验", "保持人物静止", "放慢镜头展示空洞感"],
    expected: "可直接使用你已有的旧素材，也能从人物模块补录静止画面。",
    assets: ["你已有的旧版本录屏", "人物模块实验"],
    entry: "direct",
    href: "/?experiment=character-modules",
    buttonLabel: "打开旧人物实验",
  },
  {
    id: "shot-7",
    shot: "镜头 7",
    title: "旧版纸片人物",
    narration: "最开始，我试过最直接的办法：把人物单独贴到场景里。结果就变成了这样。没有真实的光照和透视，再怎么调，角色看起来都像贴在背景上的一张纸。",
    steps: ["选择旧版人物层", "拖动灵梦", "转动全景视角", "录出人物与背景不融合"],
    expected: "独立立绘保持平面感，转动视角时尤其明显。",
    assets: ["src/assets/reimu-standee-layer.png", "创作者模式 → 人物层 → 旧版"],
    entry: "direct",
    href: "/?experiment=character-modules",
    buttonLabel: "打开纸片人物实验",
  },
  {
    id: "shot-8",
    shot: "镜头 8",
    title: "单个人物场景与同机位空场景",
    narration: "那直接把人物画进场景里呢？这次自然多了。可为了让她能出现和离开，我还得再生成一张没有她的场景。",
    steps: ["先显示只有一个人物的场景", "停留一秒", "点击下一张", "与同机位空场景硬切"],
    expected: "两张正式原图已放进逐张展示页。",
    assets: ["空场景 + 单张灵梦贴片", "character_state_clean_background_1785634261787_62bb44a6dbd9070f.png"],
    entry: "material",
    href: "/video-recording?stage=shot-8",
    buttonLabel: "打开两张原图",
  },
  {
    id: "shot-9",
    shot: "镜头 9",
    title: "图片数量迅速膨胀",
    narration: "人物和场景一多，要生成的图片很快就会多得非常夸张。AI 画图的成本和时间会变得非常可怕。",
    steps: ["从两张缩略图开始", "让缩略图铺满画面", "轻微滚动", "停在密集素材墙"],
    expected: "素材墙使用真实人物场景、空景和裁切过程图，不需要临时找图。",
    assets: ["镜头 8 两张图", "重互动人物识别与裁切图"],
    entry: "material",
    href: "/video-recording?stage=shot-9",
    buttonLabel: "打开素材数量墙",
  },
  {
    id: "shot-10",
    shot: "镜头 10",
    title: "完整场景 → 空景 → 识别 → 人物贴片",
    narration: "每次生成场景的时候，会先生成一张有好几个人的完整场景，再补一张对应的空场景。然后让视觉模型把人物一个个找出来，并裁下来。",
    steps: ["从完整人物场景开始", "依次点击下一张", "展示空场景和识别框", "最后停在清理后的贴片表"],
    expected: "五个真实处理阶段已经按顺序排好。",
    assets: ["output/heavy-interaction-demo/2026-07-08T16-23-19-743Z", "02、03、04、05、06 五张过程图"],
    entry: "material",
    href: "/video-recording?stage=shot-10",
    buttonLabel: "打开处理流程",
  },
  {
    id: "shot-12",
    shot: "镜头 12",
    title: "同一房间三连拍｜灵梦 → 魔理沙",
    narration: "于是现在，我进这个房间，里面一个人都没有。出去再回来，里面已经多了一个角色。再次进来，你会发现，场景里的角色已经不一样了。",
    steps: ["起点在起居室门外", "第一次进入只有灵梦", "返回唯一门外副本", "第二次进入只有魔理沙"],
    expected: "门外 → 灵梦 → 门外副本 → 魔理沙；重新进入可完全复位。",
    assets: ["存档：save_video_recording_shot12", "灵梦与魔理沙正式场景贴片"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_shot12",
    buttonLabel: "复位三连拍",
  },
  {
    id: "shot-13",
    shot: "镜头 13",
    title: "出去寻找不见的角色",
    narration: "至于不见的角色都去了哪里……抱歉，我也不知道。",
    steps: ["沿镜头 12 路线进入房间", "从房间返回门外", "转动视角寻找", "在“不知道”处停顿"],
    expected: "复用同一条连续门链，画面中不会出现无关入口。",
    assets: ["复用：save_video_recording_shot12"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_shot12",
    buttonLabel: "复位寻找路线",
  },
  {
    id: "shot-14",
    shot: "镜头 14",
    title: "人物作息与地点变化",
    narration: "人物现在在哪里、正在做什么，都是 AI 根据当前的世界状态安排的。角色会有自己的作息。",
    steps: ["进入完整幻想乡存档", "在地点之间移动推进时间", "观察人物位置变化", "必要时打开角色动态"],
    expected: "完整存档保留正式全天作息，不使用镜头 12 的锁定人物。",
    assets: ["存档：save_world_gate_video_demo_v3", "worldCharacters 正式作息"],
    entry: "reset",
    href: "/?loadSave=save_world_gate_video_demo_v3",
    buttonLabel: "进入正式作息存档",
  },
  {
    id: "shot-15",
    shot: "镜头 15",
    title: "旧版静态互动｜文字变、立绘不变",
    narration: "但光会换地方，还不够。等我真的和角色聊天时，我发现她们还是一张不会变化的纸片。",
    steps: ["点击灵梦", "输入任意文字", "连续推进三句", "确认始终是同一张平静立绘"],
    expected: "已做成固定静态演出，不调用 AI，不再依赖旧录屏。",
    input: "今天神社怎么样？",
    assets: ["存档：save_video_recording_static_dialogue", "固定使用新版平静灵梦立绘"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_static_dialogue",
    buttonLabel: "复位静态互动",
  },
  {
    id: "shot-16",
    shot: "镜头 16",
    title: "新版灵梦四张姿势差分",
    narration: "所以，我又加上了批量生成人物立绘差分的功能，以及专门负责互动的“表演层”。这样，每次互动就不再只是一句回答，而会变成一场演出。",
    steps: ["进入拜殿", "点击赛钱箱", "输入任意文字", "连续推进四张新版差分"],
    expected: "依次显示惊讶、嫌弃、平静、开心；全部来自当前视频演示人设，不再使用旧拼接批次。",
    input: "往里面投一枚硬币。",
    assets: ["存档：save_video_recording_offertory", "新版差分：178540929 / 178541033 / 178541034 批次"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_offertory",
    buttonLabel: "复位新版差分演出",
  },
  {
    id: "shot-17",
    shot: "镜头 17",
    title: "点击赛钱箱并输入动作",
    narration: "比如，我现在点一下这个赛钱箱，输入：‘往里面投一枚硬币。’",
    steps: ["确认场景里的灵梦贴片", "点击赛钱箱", "同步输入旁白里的文字", "提交后推进演出"],
    expected: "赛钱箱复用现成聚焦素材，后台不会请求图片。",
    input: "往里面投一枚硬币。",
    assets: ["热点：video_worship_offertory_box", "现成赛钱箱原图与抠图"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_offertory",
    buttonLabel: "复位赛钱箱互动",
  },
  {
    id: "shot-18",
    shot: "镜头 18",
    title: "灵梦加入并继续演出",
    narration: "因为角色当时真的就在旁边，AI 就让她直接加入了这次互动。我还可以继续输入，让这场互动接着演下去。",
    steps: ["先显示赛钱箱反馈", "继续推进灵梦反应", "保留四段演出", "不录其他人物插嘴"],
    expected: "只展示灵梦在场加入互动；已删除其他人物突然插嘴。",
    input: "那我再许一个愿望。",
    assets: ["复用：save_video_recording_offertory"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_offertory",
    buttonLabel: "复位连续演出",
  },
  {
    id: "shot-19",
    shot: "镜头 19",
    title: "跨场景询问一枚硬币",
    narration: "现在我换到另一个场景，再问角色：‘上次我往赛钱箱里投了多少钱？’她依然能答出来。",
    steps: ["进入灵梦起居室", "点击灵梦", "输入准备好的问题", "录完整固定回答"],
    expected: "灵梦固定回答一枚硬币，不调用模型。",
    input: "上次我往赛钱箱里投了多少钱？",
    assets: ["存档：save_video_recording_memory", "已预装一枚硬币记忆"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_memory",
    buttonLabel: "复位记忆问答",
  },
  {
    id: "shot-20",
    shot: "镜头 20",
    title: "角色独立记忆说明",
    narration: "所以，每个角色在程序里，都有自己独立的一份记忆，只会知道自己真正参与过的互动。",
    steps: ["保留灵梦完整回答", "短暂展示互动历史", "叠加角色独立记忆说明", "不测试随机的其他人物回答"],
    expected: "稳定展示灵梦自己的记忆，不伪造其他人物也知道。",
    assets: ["复用：save_video_recording_memory", "灵梦独立 dialogueHistory"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_memory",
    buttonLabel: "打开独立记忆存档",
  },
  {
    id: "shot-21",
    shot: "镜头 21",
    title: "从活起来的世界切到世界卡列表",
    narration: "做到这里，这个世界好像终于有点活过来了。但是……代价呢？每个人想去的世界都不一样，我总不能替他们一个个做出来。",
    steps: ["先用前面人物镜头做蒙太奇", "说到“代价呢”时切大厅", "快速扫过不同世界卡", "停在创作者模式入口"],
    expected: "直接打开真实世界卡大厅，不改动任何存档。",
    assets: ["正式互动片段", "世界卡列表"],
    entry: "direct",
    href: "/",
    buttonLabel: "打开世界卡大厅",
  },
  {
    id: "shot-22",
    shot: "镜头 22",
    title: "现成同人世界的人物与地点",
    narration: "像刚才这样，有现成人物和地点可以参考的同人世界，我至少知道该做什么。可如果从零开始创造一个全新的世界，你得自己设计人物、规划地图、准备立绘差分……",
    steps: ["直接打开幻想乡创作者模式", "展示人物设计", "切到地点规划", "闪过立绘差分区域"],
    expected: "自动打开真实幻想乡世界卡的角色设计栏。",
    assets: ["世界卡：touhou_fantasy_night", "创作者模式：人物角色"],
    entry: "direct",
    href: "/?recordingScenario=touhou_fantasy_night&recordingCreator=1&creatorSection=characters",
    buttonLabel: "打开幻想乡人物设计",
  },
  {
    id: "shot-23",
    shot: "镜头 23",
    title: "环脊群落的完整设计量",
    narration: "我试过从零设计一个完全不同的世界，工程量简直大得离谱。场景和人物一多，我感觉自己不是在玩游戏，而是在重新做一款游戏。",
    steps: ["打开环脊群落创作者模式", "展示世界规则和地点", "切换人物或地图栏", "停在大量已设计内容"],
    expected: "内置环脊群落已经填好地点、人物、开局和世界规则。",
    assets: ["世界卡：ring_spine_colony", "完整巨构世界设计"],
    entry: "direct",
    href: "/?recordingScenario=ring_spine_colony&recordingCreator=1&creatorSection=world",
    buttonLabel: "打开环脊群落设计",
  },
  {
    id: "shot-24",
    shot: "镜头 24",
    title: "进入创作者模式",
    narration: "所以，我把制作世界的整个过程，也做成了游戏里的一部分，也就是‘创作者模式’。",
    steps: ["从世界卡玩家视角开始", "点击创作者模式", "停在创作向导", "录完整界面出现"],
    expected: "按钮可直接打开已填好内容的真实创作者模式。",
    assets: ["环脊群落世界卡", "创作向导"],
    entry: "direct",
    href: "/?recordingScenario=ring_spine_colony&recordingCreator=1&creatorSection=guide",
    buttonLabel: "直接进入创作者模式",
  },
  {
    id: "shot-25",
    shot: "镜头 25",
    title: "一句感觉生成世界概览",
    narration: "一开始，你甚至只需要说出一种感觉，AI 就会先帮你整理成一份世界概览。它会告诉你，这个世界大概是什么样，里面生活着什么人。",
    steps: ["打开创作向导", "展示一句愿望", "向下展示完整世界概览", "停在居民与玩法部分"],
    expected: "愿望、世界概览和修改要求已经预填，不需要现场等待生成。",
    assets: ["环脊群落 creativeBrief", "预填世界概览"],
    entry: "direct",
    href: "/?recordingScenario=ring_spine_colony&recordingCreator=1&creatorSection=guide",
    buttonLabel: "打开已生成的世界概览",
  },
  {
    id: "shot-26",
    shot: "镜头 26",
    title: "人物、地点与素材生成阶段",
    narration: "哪里不对，你就让它改；觉得可以，就让它继续设计里面的人物和地点。等这些内容都敲定以后，它才会开始生成场景和人物素材。",
    steps: ["先录预填修改要求", "打开人物角色栏", "展示已完成人物档案", "再切地点或素材状态"],
    expected: "人物档案和参考素材已经存在，不需要现场调用 AI。",
    assets: ["环脊群落人物角色", "白舱、厘核等既有人物设计"],
    entry: "direct",
    href: "/?recordingScenario=ring_spine_colony&recordingCreator=1&creatorSection=characters&recordingCharacter=ange_shiratsuki",
    buttonLabel: "打开已完成人物设计",
  },
  {
    id: "shot-27",
    shot: "镜头 27",
    title: "由创作者决定最终地图",
    narration: "AI 可以帮你把想法做出来，但这个世界最后是什么样子，还是由你自己决定。",
    steps: ["打开地图栏", "选中一处已有地点", "展示可修改字段", "停在修改后的地图规划"],
    expected: "自动打开环脊群落真实地图规划，不需要额外检查点存档。",
    assets: ["环脊群落地图区域与预设地点"],
    entry: "direct",
    href: "/?recordingScenario=ring_spine_colony&recordingCreator=1&creatorSection=map",
    buttonLabel: "打开可编辑地图",
  },
  {
    id: "shot-28",
    shot: "镜头 28",
    title: "第一次做游戏｜早期文字想象",
    narration: "其实，这也是我第一次做游戏。我从 GPT-3 那个时候开始，就一直很喜欢 AI 文字游戏。所以，我很想把那些以前只能靠文字想象的世界，真的变成可以进入的地方。",
    steps: ["从早期文字界面开始", "依次出现几段文字", "切入失败贴图和人物裁切", "最后回到当前可进入场景"],
    expected: "已准备可录的早期文字替代画面，不再依赖项目外旧视频。",
    assets: ["项目内早期文字内容", "本片失败与解决素材"],
    entry: "material",
    href: "/video-recording?stage=shot-28",
    buttonLabel: "打开早期文字画面",
  },
  {
    id: "shot-31",
    shot: "镜头 31",
    title: "结尾｜两枚硬币",
    narration: "如果你觉得我这个游戏好像有那么一点意思，那投两个圆圆的硬币，就是对我最大的支持了。",
    steps: ["点击赛钱箱", "输入两枚硬币", "推进到最后一句", "停在‘下次记得投两枚’一秒"],
    expected: "结尾使用新版灵梦开心差分，并与两枚硬币文案回扣。",
    input: "往里面投两枚硬币。",
    assets: ["复用：save_video_recording_offertory"],
    entry: "reset",
    href: "/?loadSave=save_video_recording_offertory",
    buttonLabel: "复位结尾演出",
  },
];

const stages: Record<string, RecordingStage> = {
  "shot-8": {
    title: "镜头 8｜单个人物场景与同机位空景",
    description: "录完当前画面后点击下一张，直接做同机位硬切。",
    frames: [
      { src: "/generated-images/video-recording/stages/shot8-single-reimu.png", label: "01｜单个人物场景" },
      { src: "/generated-images/video-recording/stages/shot8-clean.png", label: "02｜同机位空场景" },
    ],
  },
  "shot-9": {
    title: "镜头 9｜素材数量墙",
    description: "真实过程图已经重复铺满，可直接缓慢滚动画面。",
    layout: "grid",
    frames: [
      { src: "/generated-images/video-recording/stages/shot8-single-reimu.png", label: "单个人物场景" },
      { src: "/generated-images/video-recording/stages/shot8-clean.png", label: "空场景" },
      { src: "/generated-images/video-recording/stages/shot10-boxes.png", label: "人物识别" },
      { src: "/generated-images/video-recording/stages/shot10-patches.png", label: "人物贴片" },
    ],
  },
  "shot-10": {
    title: "镜头 10｜一张图拿到多个人物贴片",
    description: "按顺序点击下一张，五个正式处理阶段已经排好。",
    frames: [
      { src: "/generated-images/video-recording/stages/shot10-full.png", label: "01｜完整人物场景" },
      { src: "/generated-images/video-recording/stages/shot10-clean.png", label: "02｜对应空场景" },
      { src: "/generated-images/video-recording/stages/shot10-boxes.png", label: "03｜第一次人物识别框" },
      { src: "/generated-images/video-recording/stages/shot10-expanded.png", label: "04｜扩展后的裁切范围" },
      { src: "/generated-images/video-recording/stages/shot10-patches.png", label: "05｜清理后人物贴片" },
    ],
  },
  "shot-28": {
    title: "镜头 28｜早期 AI 文字游戏",
    description: "没有旧视频时，直接录这段文字画面，再切回本片已经录好的失败与解决素材。",
    layout: "terminal",
    terminalLines: [
      "你站在一扇没有名字的门前。",
      "门后可能是神社、废墟，也可能是一座从来没有人见过的城市。",
      "那时的世界只存在于一段段文字里。",
      "我一直想知道：如果这些地方真的可以点进去，会是什么样？",
      "于是，我开始做《世界之门》。",
    ],
  },
};

const entryText = {
  reset: "可复位录制",
  direct: "直接打开",
  material: "素材展示页",
} as const;

function VideoRecordingStage({ stage }: { stage: RecordingStage }) {
  const [frameIndex, setFrameIndex] = useState(0);
  const frames = stage.frames || [];

  if (stage.layout === "terminal") {
    return (
      <main className="min-h-screen bg-[#080b0d] px-8 py-10 font-mono text-[#d7e2d8] md:px-16 md:py-16">
        <a className="text-sm text-[#8fb89a] hover:text-white" href="/video-recording">← 返回录制工作台</a>
        <div className="mx-auto mt-16 max-w-5xl rounded-lg border border-emerald-200/15 bg-black/45 p-8 shadow-2xl md:p-14">
          <div className="mb-10 text-xs tracking-[0.25em] text-emerald-200/45">TEXT ADVENTURE / EARLY PROTOTYPE</div>
          <div className="space-y-6 text-xl leading-10 md:text-3xl md:leading-[1.8]">
            {stage.terminalLines?.map((line, index) => <p key={line}><span className="mr-4 text-emerald-300/50">{String(index + 1).padStart(2, "0")}</span>{line}</p>)}
          </div>
        </div>
      </main>
    );
  }

  if (stage.layout === "grid") {
    return (
      <main className="min-h-screen bg-[#0c0f12] px-5 py-6 text-white md:px-10">
        <div className="mx-auto max-w-7xl">
          <a className="text-sm text-white/55 hover:text-white" href="/video-recording">← 返回录制工作台</a>
          <h1 className="mt-5 text-3xl font-semibold">{stage.title}</h1>
          <p className="mt-2 text-white/50">{stage.description}</p>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 20 }, (_, index) => frames[index % frames.length]).map((frame, index) => (
              <figure className="overflow-hidden rounded-lg border border-white/10 bg-white/5" key={`${frame.src}-${index}`}>
                <img alt={frame.label} className="aspect-video h-full w-full object-cover" src={frame.src} />
                <figcaption className="px-3 py-2 text-xs text-white/45">{String(index + 1).padStart(2, "0")}｜{frame.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </main>
    );
  }

  const frame = frames[frameIndex];
  return (
    <main className="flex min-h-screen flex-col bg-[#090b0d] px-5 py-5 text-white md:px-10">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-start justify-between gap-4">
        <div>
          <a className="text-sm text-white/50 hover:text-white" href="/video-recording">← 返回录制工作台</a>
          <h1 className="mt-3 text-2xl font-semibold">{stage.title}</h1>
          <p className="mt-1 text-sm text-white/45">{stage.description}</p>
        </div>
        <div className="rounded-full border border-white/12 px-3 py-1 text-sm text-white/55">{frameIndex + 1} / {frames.length}</div>
      </div>
      <div className="mx-auto mt-5 flex min-h-0 w-full max-w-7xl flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black">
        {frame && <img alt={frame.label} className="max-h-[calc(100vh-220px)] max-w-full object-contain" src={frame.src} />}
      </div>
      <div className="mx-auto mt-4 flex w-full max-w-7xl items-center justify-between gap-4">
        <button className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm disabled:opacity-25" disabled={frameIndex === 0} onClick={() => setFrameIndex((index) => index - 1)} type="button"><ChevronLeft className="h-4 w-4" />上一张</button>
        <div className="text-center text-sm text-white/65">{frame?.label}</div>
        <button className="inline-flex items-center gap-2 rounded-lg bg-[#d1b06f] px-4 py-2 text-sm font-semibold text-[#17130d] disabled:opacity-25" disabled={frameIndex === frames.length - 1} onClick={() => setFrameIndex((index) => index + 1)} type="button">下一张<ChevronRight className="h-4 w-4" /></button>
      </div>
    </main>
  );
}

export function VideoRecordingWorkbench() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const requestedStage = new URLSearchParams(window.location.search).get("stage");
  const stage = requestedStage ? stages[requestedStage] : undefined;
  if (stage) return <VideoRecordingStage stage={stage} />;

  const copyInput = async (card: RecordingCard) => {
    if (!card.input) return;
    await navigator.clipboard.writeText(card.input);
    setCopiedId(card.id);
    window.setTimeout(() => setCopiedId((current) => current === card.id ? null : current), 1600);
  };

  return (
    <main className="min-h-screen bg-[#101316] text-[#eee9df]">
      <header className="border-b border-white/10 bg-[#101316]/95 px-5 py-5 backdrop-blur md:px-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm text-[#c6a76b]"><Film className="h-4 w-4" />本地开发者工具</div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">完整视频录制工作台</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-white/55">从镜头 1 开始按文案顺序排列。存档镜头可以复位；世界卡和素材镜头直接打开，不会无意义地重置游戏。</p>
          </div>
          <a className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white/70 hover:bg-white/6" href="/">返回游戏大厅</a>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-8 md:px-10">
        <div className="mb-6 flex flex-wrap gap-3 text-xs text-white/55">
          <span className="rounded-full border border-emerald-300/25 px-3 py-1 text-emerald-200">全部可点击 {cards.length}</span>
          <span className="rounded-full border border-white/12 px-3 py-1">可复位 {cards.filter((card) => card.entry === "reset").length}</span>
          <span className="rounded-full border border-white/12 px-3 py-1">直接打开 {cards.filter((card) => card.entry !== "reset").length}</span>
          <span className="px-1 py-1">没有待准备、没有缺外部素材</span>
        </div>

        <div className="space-y-5">
          {cards.map((card) => (
            <article className="overflow-hidden rounded-xl border border-white/10 bg-[#171b1f]" data-testid={`recording-card-${card.id}`} key={card.id}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/8 px-5 py-4">
                <div><div className="text-xs font-medium text-[#c6a76b]">{card.shot}</div><h2 className="mt-1 text-lg font-semibold">{card.title}</h2></div>
                <span className="rounded-full border border-emerald-300/25 px-2.5 py-1 text-xs text-emerald-200">{entryText[card.entry]}</span>
              </div>

              <div className="grid gap-6 px-5 py-5 lg:grid-cols-[1.1fr_0.9fr]">
                <div>
                  <div className="text-xs font-medium text-white/40">文案</div>
                  <p className="mt-2 border-l-2 border-[#c6a76b]/55 pl-4 text-[15px] leading-7 text-white/88">{card.narration}</p>
                  <div className="mt-5 text-xs font-medium text-white/40">镜头操作</div>
                  <ol className="mt-2 space-y-2 text-sm leading-6 text-white/70">
                    {card.steps.map((step, index) => <li className="flex gap-3" key={step}><span className="mt-0.5 text-[#c6a76b]">{String(index + 1).padStart(2, "0")}</span><span>{step}</span></li>)}
                  </ol>
                </div>

                <div className="space-y-4">
                  <div><div className="text-xs font-medium text-white/40">预期结果</div><p className="mt-2 text-sm leading-6 text-white/70">{card.expected}</p></div>
                  {card.input && (
                    <div>
                      <div className="text-xs font-medium text-white/40">录制输入</div>
                      <div className="mt-2 flex items-center gap-2 rounded-lg border border-white/10 bg-black/18 p-2">
                        <code className="min-w-0 flex-1 break-all px-2 text-sm text-white/82">{card.input}</code>
                        <button aria-label={`复制${card.shot}输入`} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/12 px-2.5 py-1.5 text-xs text-white/65 hover:bg-white/8" data-testid={`copy-input-${card.id}`} onClick={() => void copyInput(card)} type="button">
                          {copiedId === card.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copiedId === card.id ? "已复制" : "复制"}
                        </button>
                      </div>
                    </div>
                  )}
                  <div><div className="text-xs font-medium text-white/40">素材位置</div><ul className="mt-2 space-y-1.5 text-xs leading-5 text-white/52">{card.assets.map((asset) => <li className="break-all" key={asset}>{asset}</li>)}</ul></div>
                  <a className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#d1b06f] px-4 py-2.5 text-sm font-semibold text-[#17130d] hover:bg-[#dfc184]" data-testid={`enter-recording-${card.id}`} href={card.href}><Play className="h-4 w-4 fill-current" />{card.buttonLabel}</a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
