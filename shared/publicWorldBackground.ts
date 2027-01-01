// Use only the same public lore as ordinary dialogue; never forward a card's production instructions.
export function publicWorldBackground(systemPrompt?: string) {
  const source = String(systemPrompt || "");
  return Array.from(
    source.matchAll(/【([^】]+)】([\s\S]*?)(?=【[^】]+】|$)/g),
  )
    .filter((match) => /世界观|时代|社会|文化|生活常识|公共常识|说话基调|对话风格|台词风格/.test(match[1]))
    .filter(
      (match) =>
        !/生成|图片|视觉|地点|地图|玩法|任务|事件|写作|文字/.test(match[1]),
    )
    .map((match) => {
      const publicBackground = match[2]
        .trim()
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .filter(
          (paragraph) =>
            !/这张卡|本卡|玩家|玩法|生成|图片|写作|创作|设计重点|世界的反差来自/.test(
              paragraph,
            ),
        )
        .join("\n\n");
      return publicBackground ? `【${match[1]}】${publicBackground}` : "";
    })
    .filter(Boolean)
    .join("\n")
    .slice(0, 1800);
}

export function storyWorldBrief(card: { description?: string; systemPrompt?: string } | null | undefined, limit: number) {
  const background = publicWorldBackground(card?.systemPrompt);
  const description = String(card?.description || "").trim();
  if (!background || description.includes(background)) return description.slice(0, limit);
  const intro = description.slice(0, Math.max(Math.floor(limit / 3), limit - background.length - 1));
  return [intro, background].filter(Boolean).join("\n").slice(0, limit);
}
