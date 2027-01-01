import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { changeGuide, useGuide } from "../lib/firstPlayGuide";
import { configured } from "../lib/modelConnection";
import type { GameSettings } from "../config/defaultSettings";

const gold = "wg-btn-gold-glass min-h-10 px-5 py-2 text-sm";
const plain = "wg-btn-subtle-outline min-h-10 px-4 py-2 text-sm";
const link = "py-2 text-[13px] text-[#e1c48e] hover:text-[#fff3d1] hover:underline";
type ModelProps = { settings: GameSettings; configure: (tab: "text" | "image") => void };

function Sheet({ title, close, children, footer, page }: {
  title: string; close: () => void; children: ReactNode; footer?: ReactNode; page?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    ref.current?.querySelector("h2")?.focus({ preventScroll: true });
  }, [title]);
  const tutorial = page !== undefined;
  return createPortal(
    <dialog ref={ref} aria-label={tutorial ? "新手引导" : "游玩说明"}
      className="wg-folio-sheet fixed inset-0 m-auto max-h-[90dvh] w-[min(570px,92vw)] max-w-none overflow-hidden p-0 text-[#f4ece0] backdrop:bg-[#06070a]/60 backdrop:backdrop-blur-sm"
      onCancel={e => { e.preventDefault(); close(); }}
      onKeyDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}
      onClick={e => { e.stopPropagation(); if (!tutorial && e.target === e.currentTarget) close(); }}>
      <div className="flex max-h-[89dvh] flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 px-5 py-3 sm:px-7">
          <span className="text-sm text-[#e1c48e]">{tutorial ? "新手引导　" + page + " / 3" : "游玩说明"}</span>
          <button type="button" className="py-2 text-[13px] text-[#f3ede2]/75 hover:text-[#fff3d1]" onClick={close}>
            {tutorial ? "跳过全部引导" : "关闭"}
          </button>
        </header>
        <section key={title} className="stream-scroll min-h-0 space-y-4 overflow-y-auto px-5 py-6 text-[14px] leading-7 text-[#f3ede2]/85 sm:px-7">
          <h2 tabIndex={-1} className="font-serif text-[22px] tracking-wide text-[#fbf6ec] outline-none">{title}</h2>
          {children}
        </section>
        {footer && <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-4 sm:px-7">{footer}</footer>}
      </div>
    </dialog>, document.body,
  );
}

function ApiHelp() {
  return <details className="wg-guide-block text-[13px] leading-6">
    <summary className="cursor-pointer text-[#e1c48e]">什么是 API？在哪里填写？</summary>
    <p className="mt-2">API 是游戏向你选择的 AI 服务商发送请求的接口，不是聊天网页。对话、相关剧情和你附上的图片可能会发给该服务商。</p>
    <p className="mt-2">在服务商的开发者控制台创建限额密钥，找到接口地址（Base URL）和模型名。在「设置 → 文本模型」填入这三项，不要把密钥发给别人。</p>
    <p className="mt-2">在「连接测试」点「测试文字 API」，看到「连接成功」再返回。填写完整不代表已经接通。图像测试会实际生成一张图，游玩时不用测。</p>
  </details>;
}

export function Welcome({ settings, configure, onPlay, onCreate, settingsOpen }: ModelProps & {
  onPlay: () => void; onCreate: () => void; settingsOpen: boolean;
}) {
  const [step, setStep] = useState(1);
  const guide = useGuide();
  if (settingsOpen || guide.mode !== "welcome") return null;
  const ready = configured(settings, "text");
  const finish = (go: () => void) => { changeGuide("start"); go(); };
  const labels = ["欢迎来到《世界之门》", "想和这里的人聊聊吗？", "从哪里开始？"];
  return <Sheet page={step} title={labels[step-1]} close={() => changeGuide("skip")} footer={<>
    {step > 1 ? <button type="button" className={link} onClick={() => setStep(step-1)}>上一步</button>
      : <span className="text-xs text-[#d8d0c2]/65">之后可在设置中重看</span>}
    {step === 1 && <button type="button" className={gold} onClick={() => setStep(2)}>下一步</button>}
    {step === 2 && <button type="button" className={ready ? gold : plain} onClick={() => setStep(3)}>{ready ? "继续" : "先不配置，去看看"}</button>}
    {step === 3 && <button type="button" className={gold} onClick={() => finish(onPlay)}>前往我的世界</button>}
  </>}>
    {step === 1 && <>
      <p>在这里，你可以走进一个世界，决定自己是谁，也可以不急着决定要做什么。</p>
      <p className="wg-guide-block">试着找个人问路。明天再回到同一个地方，看看还能不能遇见对方。</p>
      <p>人物有自己的作息。接入文本模型后，今天聊过的事，明天也许还有下文。</p>
    </>}
    {step === 2 && <>
      <p>不配接口也能选「原版开场」，看全景、逛地图。开场对白是预先写好的。</p>
      <p>想自由交谈、自定义身份或生成每日事件，只需配置<strong className="text-[#fff3d1]">文本模型</strong>。游玩已有世界不用配置图像模型。</p>
      <ApiHelp />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={gold} onClick={() => { configure("text"); }}>{ready ? "查看文本模型配置" : "配置文本模型"}</button>
        <span className="text-xs text-[#d8d0c2]">测试及使用可能由服务商收费</span>
      </div>
      {ready && <p className="text-[13px]">已填写。请以「连接测试」的结果为准。</p>}
    </>}
    {step === 3 && <>
      <p>在「我的世界」选一张世界卡，点「新旅程」。{ready ? "可选择原版开场，或在接通后写下自己的身份。" : "先选「原版开场」，再点「进入世界」。"}下次打开同一张卡就能选存档。</p>
      <div className="wg-guide-block">想自己建一个世界？创作功能还在完善，推荐先把「世界创作助手.md」交给外部 AI 工具，再导入草稿。<br/>
        <button type="button" className={link} onClick={() => finish(onCreate)}>了解世界创作 →</button>
      </div>
    </>}
  </Sheet>;
}

const chapters = [
  ["不知道接下来做什么？", "问一位居民今天有什么打算，邀请对方带你逛逛。换个时间再来，看看谁还在。也可以去地图上找一件正在发生的事，第二天再打听后续。"],
  ["探索与地图", "默认按住鼠标左键拖动，点击场景标记前往别处或找人。点左上角地名打开地图，选「全部层界」查看其他区域。"],
  ["交谈、动作与同行", "直接说话，或写下动作，例如「（把手里的地图摊开）这条路怎么走？」。多人在场时可选一个名字或「大家」。摸头会附在下一条消息里；点「邀她同行」说明理由，对方也可以拒绝。"],
  ["把眼前的景物发给对方", "在对话中选「框选景物」，先拖动画面，再用矩形或套索选中目标。截图会回到输入框旁，写下问题再发送。需要支持看图的文本模型，不需要生图接口。"],
  ["时间、事件与入夜", "居民会按作息移动。地图上的事件可以参加，也可以路过。点时钟或「故事书」查看今天的动静。没有接口或记录失败时，可以跳过记录进入下一天。"],
  ["记忆与传闻", "入夜记录成功后，有些事会有后续，有些会改变人物印象或成为传闻。在故事书查看影响和知情人。私下说过的话并不会自动让所有人知道。"],
  ["调整体验", "在设置中调整画质、镜头、主动招呼频率和每日事件数量。文本模型页可调回复长度。「故事书 → 作息与偏好」可写剧情偏好，留空就顺其自然。"],
  ["保存与备份", "右上角菜单选「保存并回主页」，等保存完成再退出。Windows 正式版需备份 %LOCALAPPDATA%\\WorldGate\\Player 和安装目录下的 game\\output。备份含私人设置，不要直接分享。"],
  ["导入和创造世界", "在「我的世界 → 导入世界」选择世界文件。自己创作可在「创建世界」下载助手说明，先规划再生成。捏人、扩区时绘制新图要配图像模型，人物入景还需图片编辑能力。已有动态可直接播放，新制动态需完整版、兼容的 NVIDIA 显卡和看图接口。"],
  ["无法对话或加载很慢？", "先在「设置 → 连接测试」单独测试文字 API。检查接口地址、密钥、模型名和额度。全景卡顿可在「界面与镜头 → 画面与性能」切到流畅。"],
];

export function PlayManual({ settings, configure, close }: ModelProps & { close: () => void }) {
  return <Sheet title="开始一段旅程" close={close}>
    <p>我的世界 → 选择世界卡 → 新旅程 → 原版开场 → 进入世界。已有存档时，直接在世界卡里选择存档。</p>
    <p>看全景和地图不需要 API。实时对话、自由身份和每日故事需要文本模型。图像模型仅在制作新图片时需要。测试和使用可能产生费用。</p>
    <ApiHelp />
    <div className="flex flex-wrap gap-3">
      {(["text", "image"] as const).map(tab => <button type="button" key={tab} className={plain} onClick={() => { close(); configure(tab); }}>
        配置{tab === "text" ? "文本" : "图像"}模型 · {configured(settings, tab) ? "已填写" : "未填完整"}
      </button>)}
    </div>
    <div className="divide-y divide-white/10 border-t border-white/10">
      {chapters.map(([title, body]) => <details key={title}>
        <summary className="cursor-pointer py-2 text-[#f4ece0] hover:text-[#e1c48e]">{title}</summary>
        <p className="break-words pb-4 pl-4 text-[13px] leading-6 text-[#d8d0c2]">{body}</p>
      </details>)}
    </div>
  </Sheet>;
}

export function GuideSettings() {
  const { mode } = useGuide();
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#080a0f]/65 p-3.5 text-xs">
    <div className="mr-auto">新手引导<p role="status" className="mt-1 text-white/65">{mode === "off" ? "已跳过，仍可随时查阅游玩说明。" : mode === "welcome" ? "返回首页时显示引导。" : "操作提示只在首次使用时显示。"}</p></div>
    {mode !== "off" && <button type="button" onClick={() => changeGuide("skip")} className={link}>跳过全部引导</button>}
    {mode !== "welcome" && <button type="button" onClick={() => changeGuide("reset")} className={plain}>重新开启引导</button>}
  </div>;
}
