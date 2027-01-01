import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createHeadpatReactions, supportsHeadpatReply, headpatTarget } from '../src/components/gameScreen/headpatReply';
import { recordPendingHeadpat, mergeRestoredPendingHeadpats, partitionPendingHeadpatsForParticipants } from '../src/components/gameScreen/headpatContext';
import { useSceneEventReply } from '../src/components/gameScreen/useSceneEventReply';
import { buildNativeChatPromptAndMessages } from '../server/scene/director';

const actors = ['小雪', '小雨'].map((name,i) => ({name,id:'p'+i,characterId:'c'+i,kind:'character' as const,stageSlot:'center' as const}));
test('限定内置世界，不匹配自建同名卡', () => {
  assert(supportsHeadpatReply('custom_gensokyo_20261221_max_review'));
  assert(!supportsHeadpatReply('幻想乡'));
  assert(!supportsHeadpatReply('custom_gensokyo_other'));
});

test('每次有效摸头独立抽一次：首下可中，10% 边界不含，连续不中无保底', () => {
  const draws = [0, 0.09999, 0.1, ...Array(30).fill(0.999), 0.05];
  const state = createHeadpatReactions(() => draws.shift()!);
  assert(state.touch('a'));
  assert(state.touch('b'));
  for (let i = 0; i < 31; i++) assert(!state.touch('a'));
  assert(state.touch('a'));
  assert.equal(draws.length, 0);
});

test('成功后只冷却本人，冷却内不抽，结束后下一摸重新独立判定', () => {
  const draws = [0, 0, 0.6, 0];
  const state = createHeadpatReactions(() => draws.shift()!);
  assert(state.touch('a', 0));
  state.delivered('a', 1000);
  assert(!state.touch('a', 30_999));
  assert.equal(draws.length, 3);
  assert(state.touch('b', 30_999));
  assert(!state.touch('a', 31_000));
  assert(state.touch('a', 31_200));
  assert.equal(draws.length, 0);
});

test('自动摸头：点名目标、只发送客观动作，普通对话仍保留字数下限', () => {
  const base = { currentScene:{id:'scene',title:'广场'}, scenarioTitle:'测试', interactionKind:'dialogue',
    selectedSceneEventParticipantId:'p1', sceneEventParticipants:actors, settings:{dialogueCharTarget:400},
    worldCharacters:{}, playerText:'（你摸了小雨 4 次头）' };
  const built = buildNativeChatPromptAndMessages({...base, stageHarness:{mode:'player_turn',headpatReply:true}});
  assert.match(built.systemPrompt,/被摸头的「小雨」/);
  assert.doesNotMatch(built.systemPrompt,/至少 400 字|主要面向「小雨」开口/);
  assert.match(built.messages.at(-1)!.content,/你摸了小雨 4 次头/);
  assert.match(buildNativeChatPromptAndMessages(base).systemPrompt,/至少 400 字/);
});

// Mount the real hook without a browser, then drive the same async callbacks with a local resolver.
function harness() {
  const noop = () => {};
  let pending = actors.map((a,i) => recordPendingHeadpat([], {characterId:a.characterId,characterName:a.name,delta:i+3})[0]);
  let perf = { id:'turn',source:'dialogue',participants:actors,beats:[],dialogueHistory:[] } as any;
  const calls:any[] = [];
  let finish!:(v:any)=>void, delivered=0, inputWrites=0;
  let hook!:ReturnType<typeof useSceneEventReply>;
  function Mount(){
    hook=useSceneEventReply({sceneEventPerformance:perf, sceneEventInput:{read:()=> '未发的草稿'},
      setSceneEventInput:()=>inputWrites++, sceneEventSelectedParticipantId:'p0',
      buildSceneEventDirectedEvent:()=>({id:'dialogue_event_1'}), worldState:{}, selectedInventoryByHotspot:{},selectedInventoryQuantityByHotspot:{},
      currentScene:{id:'s'}, buildSceneEventPlayerBeat:(_:any,text:string)=>({id:'touch',kind:'player',text}),
      setSceneEventError:noop,setSceneEventGenerating:noop,setSceneEventBeatIndex:noop,setSceneEventRevealedTextLength:noop,
      setSceneEventPerformance:(f:any)=>{perf=f(perf)},sceneEventBeatIndexRef:{current:0},sceneEventRevealedTextLengthRef:{current:0},
      revealAllOnStreamFinishRef:{current:false},updateWorldExtensions:noop,updateHotspot:noop,
      persistSceneEventParticipantPortraitStates:(p:any)=>p,normalizeSceneEventAiBeats:()=>[{kind:'speech',id:'a',speakerId:'p1',text:'嗯？'}],
      consumePendingHeadpats:(ps:any,key:string)=>{
        const { matched } = partitionPendingHeadpatsForParticipants(pending.filter(p=>p.characterKey===key),ps);
        pending=pending.filter(p=>!matched.includes(p));return matched;
      },
      restorePendingHeadpats:(list:any)=>{pending=mergeRestoredPendingHeadpats(pending,list)},
      resolveSceneEventTurn:(req:any)=>{calls.push(req);return new Promise(resolve=>{finish=resolve})},
    } as any);return null;
  }
  renderToStaticMarkup(createElement(Mount));
  const key=pending[1].characterKey;
  assert.equal(headpatTarget(pending[1],actors as any)?.id,'p1');
  return { calls, finish:(v:any)=>finish(v), abort:hook.abortSceneEventReply,
    start:()=>hook.submitSceneEventReply({id:'h'} as any,{headpatKey:key,selectedParticipantId:'p1',text:'',onDelivered:()=>delivered++}),
    extra:()=>{pending=recordPendingHeadpat(pending,{characterId:'c1',characterName:'小雨'})},
    read:()=>({pending,delivered,inputWrites,perf}) };
}

test('多人中只消费被摸者、在途不重复，成功只写一次历史，不清草稿',async()=>{
  const h=harness();const p=h.start(); h.extra();await h.start();
  assert.equal(h.calls.length,1);const req=h.calls[0];
  assert.equal(req.selectedParticipantId,'p1');assert.equal(req.playerText,'（你摸了小雨 4 次头）');
  assert.equal(req.headpatReply,true); assert(!req.scenePhotos && !req.followIntent && !req.storytellerPlan);
  h.finish({outcome:'continue'});await p;
  const state=h.read();assert.equal(state.inputWrites,0);assert.equal(state.delivered,1);
  assert.deepEqual(state.pending.map(e=>e.count),[3,1]);
  assert.deepEqual(state.perf.dialogueHistory.map((t:any)=>t.text),[req.playerText,'嗯？']);
});
for(const abort of [true,false])test(abort?'关闭时撤销，迟到回复不入历史':'失败后合并新增摸头，不循环发送',async()=>{
  const h=harness();const p=h.start();h.extra();if(abort)h.abort();h.finish(abort?{}:null);await p;
  const state=h.read();assert.equal(state.delivered,0);assert.equal(state.inputWrites,0);
  assert.deepEqual(state.pending.map(e=>e.count),[3,5]);assert.equal(state.perf.dialogueHistory.length,0);assert.equal(h.calls.length,1);
});
