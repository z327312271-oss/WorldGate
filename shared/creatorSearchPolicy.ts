/** The author can narrow an enabled project for one request, never re-enable a disabled one.
 * Only inspect the current instruction, not a generated prompt or saved project history. */
export function creatorPlanningSearchPolicy(message: string, allowWebSearch = true): "off" | "auto" | "required" {
  const text = message.trim();
  if (!allowWebSearch || /(?:不(?:要|用|必|需|允许|可以)|别|禁止|无需|关闭|停止)[^，。！？,;；\n]{0,8}(?:联网|搜索|检索|上网|查找|查证|查资料|查一下|查原作|搜一下|参考现实|参考原作)|不(?:联网|上网|搜索|查证|检索|查资料)|离线|\b(?:no|without|do not|don't|never)\s+(?:use\s+)?(?:web\s+search|search|browse|browsing|go online)\b/i.test(text)) return "off";
  return /联网|上网|搜索|检索|查证|查资料|查找.{0,8}(?:资料|来源|官网|维基)|(?:查|看).{0,4}(?:官网|维基)|\bweb search\b/i.test(text) ? "required" : "auto";
}
