import { describeDialogueGameplay, evaluateDialogueGameplayAction, findDialogueGameplayActor } from "../src/lib/dialogueGameplay";
import type { DialogueGameplayContext } from "../src/lib/dialogueGameplay";

export function dialogueGameplayContext(body: any): DialogueGameplayContext | null {
  const contract = body.scenarioDialogueGameplay;
  const characterId = body.hotspot?.characterId || body.dialogueCharacterProfile?.id;
  if (!characterId || !body.worldState || !findDialogueGameplayActor(contract, characterId)) return null;
  return {
    scenario: { id: "dialogue", title: body.scenarioTitle, description: "", systemPrompt: "",
      dialogueGameplay: contract, statusPanel: body.scenarioStatusPanel,
      itemDefinitions: body.scenarioItemDefinitions },
    worldState: body.worldState, statusValues: body.statusValues || {},
    worldCharacters: body.worldCharacters || {}, characterId,
    sceneId: body.currentScene?.id, locationKey: body.currentScene?.locationKey,
  };
}

export function buildGameplayDialoguePrompt(body: any): string | null {
  const context = dialogueGameplayContext(body);
  if (!context) return null;
  const knowledge = describeDialogueGameplay(context);
  const profile = body.dialogueCharacterProfile || {};
  const inventory = (body.worldState.inventory || []).filter((item: any) => item.quantity > 0)
    .map((item: any) => ({ name: item.name, quantity: item.quantity, description: item.description }));
  return `你扮演一个真实可行动的游戏中的${body.characterName || profile.name}，用中文回应眼前玩家。
这是作者创作的同人小情境，不是原作事件。语气来自人物性格；自然简短，通常2至4句，不罗列任务菜单。可以聊天、拒绝、开玩笑，也可以接受合理的变通。不要每次催任务，不要替玩家做决定。
人物性格：${profile.personality || ""}
说话方式：${profile.speakingStyle || ""}
当前地点：${body.currentScene?.title || ""}
当前游戏时间（分钟）：${body.worldState.runtime?.totalMinutes}
当前玩家真实持有：${JSON.stringify(inventory)}
你自己的情境、已知事实和可行动作：${JSON.stringify(knowledge)}
知识边界：只能知道上面的事实及本次对话里对方说过的话；对方的说法可能是假话，不能因此改写物品归属或认定别处已经完成。不要编造别人的动机、私下谈话或未发生的结果。没有材料、没有授权或已完成的动作均不能成功。
执行合同：只有玩家明确要求或同意现在执行，才从available=true中选择最多一个gameplayActionId；询问、假设、考虑、未来承诺不执行。意图可用不同措辞，只要代价和实际结果一致；超出现有能力应说明具体障碍，讨论能做的办法，不能假装已经执行。需花大量时间的动作必须先在对话中告知代价并获得同意。gameplayActionId为空则本轮没有物品、任务、通行许可等实际改变，text不得宣称这些已经改变；非空时按照该动作的真实result描述结果。不得返回任何自创动作ID、数值补丁或规则。重复执行应承认之前的结果，不再次给物品或奖励。
不要把系统字段、状态码、actionId、校验等技术词说给玩家；不存在的物品就自然说明没看见。允许玩家离开、不帮忙、纯闲聊，不能惩罚未承诺的拒绝。
近期对话：${JSON.stringify((body.dialogueHistory || []).slice(-18).map((t: any) => ({ role: t.role, text: t.text })))}
玩家这次说：${body.playerText || "（刚走近，向对方自然打招呼）"}
只返回 JSON：{"text":"人物的回应", "gameplayActionId":null, "portraitMood":"平静"}`;
}

export function validateGameplayDialogueResult(body: any, raw: any) {
  const context = dialogueGameplayContext(body);
  if (!context) return null;
  const id = typeof raw?.gameplayActionId === "string" ? raw.gameplayActionId.trim() : "";
  const selected = id ? evaluateDialogueGameplayAction(context, id) : null;
  const rejection = id && (!selected || !selected.evaluation.available)
    ? selected?.evaluation.availabilityMessage || "这里无法执行这个行动。"
    : "";
  return {
    gameplayActionId: id && !rejection ? id : undefined,
    text: rejection ? `这件事还没有发生：${rejection}` : String(raw?.text || raw?.dialogue || ""),
    statusUpdates: [], worldUpdates: [], hotspotUpdates: {},
  };
}
