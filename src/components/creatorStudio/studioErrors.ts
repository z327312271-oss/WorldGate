// RULES G30: the creator shows one plain sentence and one next step; the raw
// technical text (ids, field names, provider replies) stays folded underneath.

export type StudioErrorAction = "settings" | "draw" | "retry" | null;

export type StudioErrorSummary = {
  /** One sentence the player can act on. */
  title: string;
  action: StudioErrorAction;
  actionLabel: string;
  /** Lower-urgency content notes are shown in amber, not red. */
  tone: "error" | "notice";
  /** Full original text, folded by default. */
  details: string;
};

const has = (text: string, ...patterns: RegExp[]) => patterns.some((pattern) => pattern.test(text));

export function summarizeStudioError(raw: string): StudioErrorSummary | null {
  const details = raw.trim();
  if (!details) return null;
  if (has(details, /图片供应商配置不完整/, /图片.{0,12}(?:API Key|密钥|Base URL)/i, /image.{0,20}(?:401|403|unauthori[sz]ed|invalid api key)/i)) {
    return { title: "图片模型还没连上：在「引擎与 API 设置」里填图片接口地址和密钥后再画。", action: "settings",
      actionLabel: "打开设置", tone: "error", details };
  }
  if (has(details, /(?:文字|text).{0,12}(?:API Key|密钥|401|403)/i, /没有可用文字模型/)) {
    return { title: "文字模型还没连上：在「引擎与 API 设置」里检查文字接口和密钥。", action: "settings",
      actionLabel: "打开设置", tone: "error", details };
  }
  if (has(details, /缺少全景画面说明|缺少作画说明/)) {
    return { title: "还有场景没写好作画说明。点「画」时会先自动补写。", action: "draw",
      actionLabel: "去画", tone: "error", details };
  }
  // The provider has no route for this model right now (e.g. "No available channel for model"); waiting helps, retrying at once does not.
  if (has(details, /No available channel|无可用渠道|没有可用.{0,4}(?:渠道|线路)|model_not_found|分组.{0,10}不可用/i)) {
    return { title: "图片服务那边这会儿没有可用的线路（供应商的问题，不是你的设置），过几分钟再试。", action: "retry",
      actionLabel: "再试一次", tone: "error", details };
  }
  if (has(details, /超时|时限|timed? ?out|timeout|ETIMEDOUT|ECONNRESET|中断|502|503|504|overload|过载/i,
    /\bterminated\b|临时连接失败|fetch failed|socket hang up|premature close/i)) {
    // "retry" re-runs the unfinished text step, or opens drawing once the text is done.
    return { title: "模型这次太慢或连接断了，已经做好的部分都保存了，可以再试一次。", action: "retry",
      actionLabel: "再试一次", tone: "error", details };
  }
  if (/^作画说明已按核对意见自动重写一次/.test(details)) {
    return { title: "核对时发现个别场景的画面描述和真实道路不一致，已自动重写过一次；画出来后可以在场景里再看看。",
      action: null, actionLabel: "", tone: "notice", details };
  }
  if (has(details, /(?:提示词|作画说明|图片句).{0,40}(?:连接|通路|入口|直达|分岔)/, /(?:连接|通路|入口).{0,40}(?:不存在|对不上|冲突)/)) {
    return { title: "核对时发现个别场景的画面描述和真实道路不一致；画出来后可以在场景里看看，不对就在聊天里说要改哪里。",
      action: null, actionLabel: "", tone: "notice", details };
  }
  if (has(details, /(?:图片|生图|image).{0,20}(?:失败|未生成|没有返回)/i)) {
    return { title: "有场景这次没画出来，已画好的都保存了；再画只会补没画好的。", action: "draw",
      actionLabel: "去画", tone: "error", details };
  }
  const first = details.split(/[。；\n]/)[0].replace(/\b[a-z]\d*__s\d+\b/gi, "").replace(/[（(]\s*[）)]/g, "").trim();
  return { title: first.length > 60 ? `${first.slice(0, 58)}…` : first || "这一步没完成。",
    action: null, actionLabel: "", tone: "error", details };
}
