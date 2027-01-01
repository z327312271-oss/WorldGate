import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { changeGuide, useGuide, type HintId } from "../../lib/firstPlayGuide";

const copy: Record<HintId, string> = {
  panorama: "拖动画面环顾四周。点场景标记找人或移动，点左上角地名打开地图。",
  map: "点地点可前往。想看看更远的地方？选「全部层界」。",
  event: "点事件标记查看发生了什么。可以前往参与，也可以继续自己的旅程。",
  talk: "可以直接说话，也可以描述动作，比如「（摊开地图）我现在在哪儿？」",
  group: "选名字和某个人说话，选「大家」向在场的人一起提问。",
  photo: "先转动视角，再选矩形或套索。框好后回到对话，写下问题再发送。需要支持看图的文本模型。",
  night: "入夜记录成功后，翻开故事书看看后续、人物印象和传闻。不是每件事都会传开。",
};
const offline: Partial<typeof copy> = {
  talk: "原版开场可以直接阅读。想自由交谈，请先到「设置 → 文本模型」配置接口。",
  group: "接通文本模型后，可以选名字单独提问，或选「大家」一起聊。",
  photo: "先转动视角，再框选景物。想把截图发给对方，需配置支持看图的文本模型。",
  night: "未配置文本模型，可以跳过今晚的记录进入下一天。接通后才会生成故事和传闻。",
};

// Remember a hint only after its context has stayed visible, not during scene loading.
export function FirstTimePlayGuide({ id, textReady }: { id: HintId; textReady: boolean }) {
  const guide = useGuide();
  const [visible, show] = useState<HintId | null>(null);
  const enabled = guide.mode !== "off";
  const seen = guide.seen.includes(id);
  useEffect(() => {
    show(null);
    if (!enabled || seen) return;
    const timer = window.setTimeout(() => show(id), 650);
    return () => clearTimeout(timer);
  }, [id, enabled, seen]);
  useEffect(() => {
    if (!visible || visible !== id || !enabled || seen) return;
    const done = () => changeGuide(id);
    const timer = window.setTimeout(done, 11000);
    if (id === "panorama") window.addEventListener("pointermove", moved);
    function moved(e: PointerEvent) { if (e.buttons === 1 && e.target instanceof HTMLCanvasElement) done(); }
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", moved);
      done();
    };
  }, [visible, id, enabled, seen]);
  if (!enabled || seen || visible !== id) return null;
  const placement = id === "night" ? "bottom-[60%] left-1/2 -translate-x-1/2 lg:bottom-3 lg:left-[29%]"
    : id === "map" || id === "event" || id === "panorama" ? "bottom-7 left-1/2 -translate-x-1/2"
    : "top-36 left-6 sm:top-32 sm:left-16";
  return createPortal(
    <aside data-play-hint={id} aria-label="操作提示" className={"pointer-events-none fixed z-[88] w-[min(320px,85vw)] rounded-lg border border-[#e1c48e]/30 bg-[#0b0d12]/90 px-4 py-3 text-[13px] leading-6 text-[#f3ede2] shadow-lg " + placement}
      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <p role="status">{(!textReady && offline[id]) || copy[id]}</p>
      <div className="mt-1 flex justify-between text-xs">
        <button type="button" className="pointer-events-auto py-1.5 text-white/70 hover:text-white" onClick={() => changeGuide("skip")}>跳过全部引导</button>
        <button type="button" className="pointer-events-auto py-1.5 text-[#e1c48e] hover:text-white" onClick={() => changeGuide(id)}>知道了</button>
      </div>
    </aside>, document.body,
  );
}
