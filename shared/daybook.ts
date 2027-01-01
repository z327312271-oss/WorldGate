// A day is the unit of play. A thread is either an encounter or a personal visit.
export const town = [
  { name: '南枝', home: '照相馆', role: '照相师', voice: '二十四岁。喜欢把人逗到破功再按快门。自己一看见镜头就逃。暗房里有一箱底片，都是托她洗掉、她却舍不得抹去的人。她一直想知道自己不在时，朋友们怎么谈论她。' },
  { name: '槐生', home: '山顶钟楼', role: '修钟匠', voice: '二十九岁。讲价寸步不让，心软了就发明一条店规给你免单。会把人许下的时间当真，等到对方来为止。想关店去旅行，又巴不得有人找个借口留他。' },
  { name: '谢喜', home: '小戏院', role: '戏班班主', voice: '三十一岁。想把本镇最难堪的真事演成喜剧；总有人认出来。私下说话短、直，吵输了才开始唱。对外护短，最怕朋友跟她客气。' },
  { name: '何满', home: '桥头面摊', role: '面摊老板', voice: '五十六岁。爱看热闹，真要有人下不来台，他会把一碗面打翻。曾是镇上最受追捧的花旦，做面是为了养嗓，一养就是二十年。' },
  { name: '阿岚', home: '末班渡口', role: '渡船船长', voice: '二十七岁。嘴上总催人下船，心里盼谁留下陪她吃饭。胆大，好胜，一点小事都能拿来打赌。她是南枝唯一肯让拍照的人，却一直没把照片给她看。' },
];
export const names = town.map(p => p.name);
export type Opening = { title: string; actors: string[]; place: string; premise?: string; intro: string };
export type Turn = { input: string; response: string };
export type Day = { day: number; events: Opening[]; threads: Record<string, Turn[]> };
export type Change = { who: string; memory: string };
export type Page = { title: string; actors: string[]; story: string; turns: Turn[]; intro?: string };
export type Chapter = { day: number; pages: Page[]; changes: Change[] };
export type Game = { today: Day; book: Chapter[]; memory: Record<string, string> };
export type Past = { day: number; pages: Pick<Page, 'actors'|'title'|'story'>[] }[];
export type RequestData = { kind: 'first' } | { today: Day; memory: Game['memory'] } & (
  { kind: 'night'; past: Past; focus: string[] } | { kind: 'talk'; thread: string; input: string }
);
export type Plan = { events: Opening[]; stories: { id: string; story: string }[]; changes: Change[] };
export const home = (who: string) => town.find(p => p.name === who)!.home;
export const visit = (who: string) => `去找${who}`;
export const eventId = (i: number) => `事件${i + 1}`;
export function threads(d: Day) {
  const events = d.events.map((e, i) => ({...e, id: eventId(i)}));
  return [...events, ...names.map(who => ({ id: visit(who), title: `和${who}的谈话`, actors: [who], premise: '', intro: '',
    place: events.find(e => e.actors.includes(who))?.place ?? home(who) }))];
}
export function settleThreads(d: Day) {
  return threads(d).flatMap(t => t.intro || d.threads[t.id]?.length ? [{...t, turns: d.threads[t.id] ?? []}] : []);
}
export function nightRequest(g: Game, focus: string[]): RequestData {
  return { kind: 'night', today: g.today, memory: g.memory, focus,
    past: g.book.slice(-3).map(c => ({day: c.day, pages: c.pages.map(({title, actors, story}) => ({title, actors, story}))})) };
}
export class IncompletePlan extends Error {}
function check(ok: unknown, detail: string): asserts ok {
  if (!ok) throw new IncompletePlan(detail);
}
const text = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
export function readPlan(raw: string, today?: Day): Plan {
  const p: Plan = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  check(Array.isArray(p?.events) && p.events.length === 2, '需要两则开场');
  const used = new Set<string>();
  for (const e of p.events) {
    check(text(e.title) && text(e.intro) && Array.isArray(e.actors) && e.actors.length >= 1 && e.actors.length <= 2, '不完整的开场');
    check(e.actors.some(who => names.includes(who) && home(who) === e.place), '参与者与地点不符');
    for (const who of e.actors) {
      check(names.includes(who) && !used.has(who), '名单外或同时在两处的人物');
      used.add(who);
    }
  }
  if (!today) return {events: p.events, stories: [], changes: []};
  const expected = settleThreads(today);
  check(Array.isArray(p.stories) && p.stories.length === expected.length && expected.every(t =>
    p.stories.some(s => s.id === t.id && text(s.story))), '故事书有漏页');
  check(Array.isArray(p.changes) && new Set(p.changes.map(c => c.who)).size === p.changes.length &&
    p.changes.every(c => names.includes(c.who) && text(c.memory)), '人物近况不完整');
  return p;
}
export function advance(g: Game | null, plan: Plan): Game {
  const today: Day = {day: (g?.today.day || 0) + 1, events: plan.events, threads: {}};
  if (!g) return {today, memory: {}, book: []};
  const memory = {...g.memory};
  for (const c of plan.changes) memory[c.who] = c.memory;
  const pages = settleThreads(g.today).map(({id, title, actors, intro, turns}) => ({
    title, actors, intro, turns, story: plan.stories.find(s => s.id === id)!.story,
  }));
  return {today, memory, book: [...g.book, {day: g.today.day, pages, changes: plan.changes}]};
}
