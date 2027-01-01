// Quoted speech can start with someone else's name or a third-person pronoun.
// Test for dialogue before guessing that a stage direction was put in quotes.
export function hasQuotedSpeechCue(text: string): boolean {
  return (
    // A vocative addresses someone; it is not an action by that person.
    /^[^，、,。！？「」\s]{1,10}(?:小姐|先生|老师|女士|同学|大人|姐姐|哥哥|妹妹|师傅|师父)[，、,]/.test(text) ||
    /(?:^|[，、；：\s])(?:我|咱|咱们|人家)(?![们]?的(?:名字|书|店))/.test(text) ||
    /^(?:他|她)(?:们)?(?:说[，：]|[^。！？]*我[的们])/.test(text) ||
    /[？?！!]$/.test(text) ||
    /(?:吗|吧|呢|啊|呀|哦|嘛|哈|呐|咧|嘞)[。…]*$/.test(text)
  );
}

// Only for unquoted lines. A short name (e.g. 文) alone is too ambiguous;
// require a physical action or stage direction, not merely a name prefix.
export function hasNarrationCue(text: string): boolean {
  return /^(?:话说(?:完|得)|尾音|等[^，。]{1,14}，(?:她|他)|[\u4e00-\u9fff](?:正(?:低头|抬头|翻着)|往前(?:略微|微微)?倾|停下(?:手|转|脚)))/.test(text) ||
    /[，。](?:[\u4e00-\u9fff]{1,5})(?:忽然|突然)(?:抬起头|转身|安静下来)/.test(text);
}

/** Whether a turn contains any explicit speech quotes (「」/『』/“”/""). */
export function hasExplicitSpeechQuotesInLines(lines: readonly string[]): boolean {
  return lines.some((line) => /[「『“"][^」』”"\n]+[」』”"]/.test(line));
}

/** Whether a line itself is a quoted spoken dialogue line (must start with an opening quote). */
export function isQuotedSpeechLine(line: string): boolean {
  const trimmed = String(line || "").trim();
  if (!trimmed) return false;
  return (
    /^[「『“"]/.test(trimmed) &&
    (/[」』”"]$/.test(trimmed) ||
      trimmed.indexOf("」") > 0 ||
      trimmed.indexOf("』") > 0 ||
      trimmed.indexOf("”") > 0 ||
      trimmed.indexOf('"') > 0)
  );
}

/** Pure environmental / player-sensory narration starters that should not be forced onto an actor. */
export function looksLikePureSceneNarration(text: string): boolean {
  const trimmed = String(text || "").trim();
  if (!trimmed) return false;
  return /^(?:午后|清晨|早晨|上午|正午|傍晚|黄昏|夜晚|深夜|此时|此刻|远处|近处|广场|街道|街面|石板|神社|院子|门外|窗外|空气|微风|晚风|风里|雨声|阳光|日光|灯光|昨天|今天|刚才|离开|穿过|沿着|顺着|直到这时|原本正对着)/.test(
    trimmed,
  );
}

/**
 * Split a mixed "action「speech」" line ONLY when the left prefix is a genuine
 * character action or speech intro (not an inline quoted sign like "木牌上写着「今日公演」").
 */
export function splitMixedActionAndSpeechLine(
  line: string,
  isActionPrefix: (prefix: string) => boolean,
): { leftPart: string; rightQuote: string } | null {
  const match = String(line || "")
    .trim()
    .match(/^([^「『“"]+?)([「『“"][^」』”"]+[」』”"])$/);
  if (!match) return null;
  const leftPart = match[1].trim();
  const rightQuote = match[2].trim();
  if (!leftPart || !rightQuote) return null;
  const looksLikeSignOrLabel = /(?:写着|刻着|标着|印着|挂着|贴着|题着)$/.test(leftPart);
  if (looksLikeSignOrLabel) return null;
  const endsWithSpeechIntro = /[：:说问道笑喊叫答叹补接回哼嘀咕轻声低声]$/.test(leftPart);
  if (endsWithSpeechIntro || isActionPrefix(leftPart)) {
    return { leftPart, rightQuote };
  }
  return null;
}

