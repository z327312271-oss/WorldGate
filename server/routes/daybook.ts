import { defaultSettings } from '../../src/config/defaultSettings';
import { IncompletePlan, names, town, threads, readPlan, settleThreads, type RequestData, type Turn } from '../../shared/daybook';
import { applyServerProviderDefaults, extractChatCompletionText, fetchWithRetry, jsonHeaders, resolveChatCompletionsUrl } from '../providerUtils';
import type { Express } from 'express';

const setting = `回潮镇，海中小岛。街坊拿怪事过日子：潮水有时送还人们亲手丢掉的东西，送回来的东西往往换过主人。怪事可以有，也可以没有。玩家是刚搬来租住的成年人，身份细节由本人说。写简体中文，叙述用第二人称「你」指来客，正文里不出现「玩家」二字。口语对白用「」。只用名单里的五名成年人和玩家，不凭空增加有戏份的人。每个人都有自己的私心；玩家打字是言行或尝试，不能替别人决定结果。不能替玩家说话、许诺、行动、回忆或规定情绪。`;
const cast = town.map(p => `${p.name}（${p.home}，${p.role}）：${p.voice}`).join('\n');
const director = `${setting}\n${cast}
你写的是可以走进去的故事。想想此人偏要在今天做的事，以及哪一个小细节暴露了她不肯说出口的心思。有人想把一件事办得漂亮，偏偏做法叫另一个人很难办。也可以写明目张胆的偏爱、令人想插一手的坏主意。别把每件事都写成发现神秘物件、猜谜、请玩家跑腿。对话让人一听就明白。读者看见场面自然会动心，不需要旁白分析。
明日两件事，在不同地方。每件 actors 只填一到两个人名，place 必须从其中一人的工作地原名选取（照相馆、山顶钟楼、小戏院、桥头面摊、末班渡口），另一人是来客。两件事的人名不能重叠。其余人可单独拜访。title 是能让人想去看一眼的小标题，不剧透。premise 用一句话说清若没有来客，在场的人自己正在做什么、图什么，给没去的事结算用。intro 是玩家走到现场时读到的开头，约 160～220 字，分段，有对白，直接让玩家撞见动作或一句话。人一进门，局面就该变得更有意思。让读者马上想说出一句具体的话，哪怕只是想跟谁合伙使个坏。别写选项、总结或预定答案。至少一篇直接有人对刚到场的玩家开口，但只有发生过 turns 的事件才算玩家真的在场。
若有今日材料，先写今晚的书。stories 必须逐个照抄传入的 id，各用 80～130 字写一个有落点的小场景，包括无人参与的事、普通谈话和人走以后的事。已经亲历的事实不能翻案，不替玩家补完没做的事。人物只知道亲历或有人转告的事。turns 为空，开场中针对来客说的话、动作都没发生，独立写当事人后来怎么办，不提玩家。留意对话里一句具体的话在事后有何分量。changes 中每人至多一次，写变了的人的最新近况（每人一两句），整合仍有效的旧记忆，保留其根据与主观误解，不打分。不必人人都变。今晚要有进展，写到有人做了出乎意料却合乎性格的决定，不用收摊、叹气、想起一句话来填篇幅。新一天让不同经历碰一碰，有新局面再续，切勿在开头把昨天的谈话复述一遍。让人物用行动证明他记得，不用说「我记得」。偏爱名单是镜头倾向，兼顾最近没什么戏份的人。不要天天重复同一招。
只交一份合法 JSON 对象，换行用 \\n：{"stories":[{"id":"原id","story":"正文"}],"changes":[{"who":"姓名","memory":"此人现在记得、相信或正在经历什么"}],"events":[{"place":"地点原名","actors":["姓名"],"title":"标题","premise":"没有来客时的起因","intro":"开头"},{"place":"地点原名","actors":["姓名"],"title":"标题","premise":"没有来客时的起因","intro":"开头"}]}。`;

// Keep the full transcript in the book. Only send the beginning and recent turns of very long conversations.
function excerpt(turns: Turn[]) {
  return turns.length > 12 ? [...turns.slice(0, 2), ...turns.slice(-10)] : turns;
}
function material(t: ReturnType<typeof settleThreads>[number]) {
  // Without a reply the scene's hypothetical exchange with the visitor never happened.
  const {premise, intro, turns, ...rest} = t;
  return {...rest, intro:turns.length ? intro : premise || intro, turns:excerpt(turns)};
}
export function compose(data: RequestData) {
  if (data.kind === 'first') return {system: director, prompt: '开局第一天。stories、changes 均为空数组。写两件气质不同的事，别总是神秘照片、修钟、请人上船。开头不先交代背景。不重复人设条目，发挥想象力。'};
  const {today, memory} = data;
  if (data.kind === 'night') return {system: director, prompt: JSON.stringify({
    今日需结算的id: settleThreads(today).map(t => t.id), 今天: today.day, 最近几天: data.past, 人物近况: memory,
    今日材料: settleThreads(today).map(material), 明天想多看谁: data.focus.filter(n => names.includes(n)),
  })};
  const scene = threads(today).find(t => t.id === data.thread);
  if (!scene || !data.input?.trim()) throw new Error('missing scene');
  const others = settleThreads(today).filter(t => t.id !== scene.id && t.actors.some(n => scene.actors.includes(n)))
    .map(material);
  const people = town.filter(p => scene.actors.includes(p.name)).map(p => ({...p, 近况: memory[p.name]}));
  return {system: `${setting}\n只演现场名单里的人。像在和熟人演一场戏，先接住玩家这句话或动作，再让对方按自己的意思做点事。真人说话，有时一句话就够了。直接给现场正文，分行，动作简短，对白注明人名，不写选项和分析。不要写到明天。${scene.intro ? '接续开场，别重复登场。' : '这是私下见面，别强行拉回其他事。'}\n${JSON.stringify({今天:today.day, 现场:scene, 现场人物:people, 相关背景:others, 本场记录:excerpt(today.threads[scene.id] || [])})}`, prompt: data.input};
}

export async function play(data: RequestData, signal?: AbortSignal) {
  const {system, prompt} = compose(data);
  // Use only the server's own configured project text provider, never a caller-supplied URL or key.
  const settings = {textApiType: 'custom', textBaseUrl: process.env.DEFAULT_TEXT_BASE_URL || defaultSettings.textBaseUrl,
    textModel: process.env.DEFAULT_TEXT_MODEL || defaultSettings.textModel, textApiKey: ''};
  applyServerProviderDefaults({settings});
  if (!settings.textApiKey) throw new Error('unconfigured');
  const response = await fetchWithRetry(resolveChatCompletionsUrl(settings.textBaseUrl), {
    method:'POST', headers:jsonHeaders(settings.textApiKey), signal,
    body:JSON.stringify({model:settings.textModel, temperature:0.9, reasoning_effort:'low', max_tokens:data.kind === 'talk' ? 1600 : 6500,
      ...(data.kind === 'talk' ? {} : {response_format:{type:'json_object'}}),
      messages:[{role:'system', content:system}, {role:'user', content:prompt}]})
  }, {label:'daybook', retries:0, timeoutMs:150000});
  if (!response.ok) throw new Error(`provider ${response.status}`);
  const payload = await response.json();
  if (payload.choices?.[0]?.finish_reason === 'length') throw new IncompletePlan('篇幅超出了模型的输出上限');
  const raw = extractChatCompletionText(payload).trim();
  if (!raw) throw new Error('empty');
  if (data.kind === 'talk') return {response:raw};
  return {plan:readPlan(raw, data.kind === 'night' ? data.today : undefined)};
}

export function registerDaybook(app: Express) {
  app.post('/api/daybook', async (req, res) => {
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '') ||
        req.headers.origin !== `http://localhost:${req.socket.localPort}` || !req.is('application/json')) {
      res.sendStatus(403); return;
    }
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      if (!['first','night','talk'].includes(req.body.kind)) {res.sendStatus(400); return;}
      res.json(await play(req.body, controller.signal));
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      const reason = message === 'unconfigured' ? '本地服务还没有配置默认文字模型。' :
        /^provider \d+$/.test(message) ? `文字模型返回 ${message.slice(9)}。` :
        e instanceof IncompletePlan ? `这一稿没能落笔：${e.message}。` : e instanceof SyntaxError ? '模型给的篇章不完整。' : '暂时没有收到文字模型的回答。';
      if (!res.destroyed) res.status(502).json({error:reason});
    }
  });
}
