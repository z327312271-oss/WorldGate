// A large card must not burst all regional requests into the provider at once.
export async function settleCreatorConnectionPlans<T, R>(
  regions: T[], plan: (region: T) => Promise<R>, concurrency = 3,
): Promise<PromiseSettledResult<R>[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 6) {
    throw new Error("区域并发必须为1至6之间的整数。");
  }
  const results: PromiseSettledResult<R>[] = new Array(regions.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, regions.length) }, async () => {
    while (next < regions.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await plan(regions[index]) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }));
  return results;
}

export function isTransientCreatorConnectionError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if ((error instanceof Error && error.name === "AbortError")
    || /\b(?:401|403)\b|unauthori[sz]ed|invalid.api.key|quota|billing|credit|balance|余额|配额|content_filter|finish_reason.?=.?(?:length)|response incomplete \(length\)|取消|cancelled|canceled|aborted/i.test(message)) return false;
  if (message.trim() === "terminated") return true;
  return /\b(?:429|502|503|504|524|ECONNRESET|ECONNREFUSED|EPIPE|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|ERR_STREAM_PREMATURE_CLOSE|stream_read_error)\b|HTTP\s+(?:408|425|500|520|522)\b|upstream service temporarily unavailable|unable to forward upstream stream|too many pending requests|too many requests|overloaded|rate.?limit|fetch failed|failed to fetch|network error|socket hang up|unexpected EOF|abnormal closure|premature close|response stream terminated without completion|upstream response stream was interrupted|timeout|timed out|超时|未在\d+秒内完成|没有返回完整成功终态|error occurred while processing your request/i.test(message);
}
