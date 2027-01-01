export const SAVE_KEY = 'world-gate:expedition-demo:v1';
export type EventId = 'wind' | 'relay' | 'flood' | 'stranded' | 'lift' | 'echo' | 'stairs';
export type District = 'gate' | 'inn' | 'workshop' | 'radio' | 'market';
export type Choice = {
    id: string;
    label: string;
    detail: string;
    supplies?: number;
    cells?: number;
    parts?: number;
    clue?: boolean;
    detour?: boolean;
    rescued?: boolean;
    outcome: string;
};
export type Encounter = {
    title: string;
    text: string;
    clue: string;
    choices: Choice[];
};
export const EVENTS: Record<EventId, Encounter> = {
    wind: {
        title: '风压连桥',
        text: '布条被吹得绷直，桥头的红灯正在闪。左侧检修梯可以绕到桥下。你需要到达对面的通路。',
        clue: '红灯连续闪三次后，布条会垂下，桥面安静下来。排风机正在周期性停转。你记住了这个规律。',
        choices: [
            { id: 'timing', label: '等三次红灯，趁风停过桥', detail: '依据刚观察到的规律；不额外消耗', clue: true, outcome: '你等到布条垂下才踏上桥面。脚下只有轻轻的振动。以后再看到这种灯号，你就知道该等什么。' },
            { id: 'power', label: '接入电芯，暂停排风机', detail: '电芯 −1；带回一枚旧控制器', cells: 1, parts: 1, outcome: '排风机停下来了。你取下失效的旧控制器，安全穿过桥面。电芯用掉了，控制器可以带回城镇。' },
            { id: 'detour', label: '走桥下检修梯', detail: '路线增加 1 个区域；之后还需 1 份口粮', detour: true, outcome: '你放弃了桥面，沿左侧检修梯向下。行程图增加了一格：检修侧梯。' },
        ],
    },
    relay: {
        title: '失声中继站',
        text: '通路旁的中继箱只剩断续的电流声。主路可以继续走；如果给中继箱通电，也许能确认前方信号。',
        clue: '线路通向远处的聚落。中继箱不是门锁，断电不会阻止你前进；通电能收到当地人的声音。',
        choices: [
            { id: 'signal', label: '给中继箱供电', detail: '电芯 −1；获得前方居民的来信与 2 枚零件', cells: 1, parts: 2, outcome: '电流声里响起一句：“如果有人听见，我们这里的灯还亮着。”你记录了频率，收起箱内可用的备用零件。' },
            { id: 'pass', label: '不接通中继箱，沿主路前进', detail: '不额外消耗；暂时不知道前方住着谁', outcome: '你记下箱体的位置，继续沿主路走。前方的信号仍旧只是地图上的一个黑色轮廓。' },
        ],
    },
    flood: {
        title: '渗水廊道',
        text: '一段检修廊道积着冷却水。水面已淹过踏板。电泵能够抽干通道，旁边也有一条更高的侧梯。',
        clue: '水流来自上方泄压口，每轮排放后都会暂时下降。可以等水位回落；需要停留并吃掉一份备用口粮。',
        choices: [
            { id: 'pump', label: '启动排水泵', detail: '电芯 −1；从露出的箱底取回 2 枚零件', cells: 1, parts: 2, outcome: '水位下降，踏板重新露出来。你跨过干燥的通道，也从箱底带走两枚尚能使用的接头。' },
            { id: 'wait', label: '等这一轮排水结束', detail: '备用口粮 −1；路线长度不变', supplies: 1, clue: true, outcome: '你在高处吃完一份口粮，等到水流停止，再踏着露出的踏板通过。' },
            { id: 'detour', label: '沿侧梯绕过积水', detail: '路线增加 1 个区域；之后还需 1 份口粮', detour: true, outcome: '你选择了更高的检修侧梯。它没有积水，但把这段旅程拉长了一个区域。' },
        ],
    },
    stranded: {
        title: '有人留下的呼叫',
        text: '路边的通话器里传来一名巡检员的声音。他在下层平台，腿受了伤，口粮也用完了。主路仍然畅通。',
        clue: '他说自己还能慢慢走，只需要食物和有人带路。带上他不会增加区域数，但需要分出一份备用口粮。',
        choices: [
            { id: 'help', label: '分出一份口粮，带他同行', detail: '口粮 −1；让他与你同行', supplies: 1, rescued: true, outcome: '你把口粮送下去，等他扶着栏杆走上来。他叫阿岑，会跟着你走完这段路。' },
            { id: 'mark', label: '留下坐标，先去城里求援', detail: '不额外消耗；抵达后将坐标交给巡路站', outcome: '你记录了准确的平台编号，答应到城里就派人回来。你还没有救出他，这件事仍等着后续处理。' },
        ],
    },
    lift: {
        title: '停摆货运台',
        text: '升降货台停在半空。检修道可以绕到上层；给控制器供电，可以把货台降下来并带上遗留货物。',
        clue: '货台的安全锁没有损坏。电芯足够完成一次升降，货物里有能用来修理设备的组件。',
        choices: [
            { id: 'lift', label: '接上电芯，乘货台上去', detail: '电芯 −1；带回 3 枚零件', cells: 1, parts: 3, outcome: '货台缓缓下降。你和货箱一起升到上层，把三枚完好的组件装进携行袋。' },
            { id: 'stairs', label: '走绕行检修道', detail: '路线增加 1 个区域；之后还需 1 份口粮', detour: true, outcome: '你留下货箱，转向旁边的检修道。行程比原来多了一格，但电芯保留了下来。' },
        ],
    },
    echo: {
        title: '门后的回声',
        text: '出口旁有一扇没有封死的检修门。里面传出规律的金属碰撞声。你可以继续赶路，也可以停下来确认。',
        clue: '碰撞声与头顶输送机的节奏相同，是货物反复碰到卡住的挡板，没有东西在追赶你。',
        choices: [
            { id: 'salvage', label: '清开挡板，取出组件', detail: '备用口粮 −1；带回 3 枚零件', supplies: 1, clue: true, parts: 3, outcome: '你花了一段时间把挡板拨回原位，取出三枚未损坏的组件。规律的撞击声终于停了。' },
            { id: 'leave', label: '记下位置，继续赶路', detail: '不额外消耗；把这处设备标在旅途记录里', outcome: '你在手绘图上留下一个记号，沿出口继续走。现在的目标是抵达城镇，维修可以留给后来的人。' },
        ],
    },
    stairs: {
        title: '检修侧梯',
        text: '绕行的侧梯贴着巨构外壁延伸。主路在栏杆另一边重新出现；这段额外路程已经消耗了一份口粮。',
        clue: '扶手上的旧箭头与前方通路相连。你已经绕过刚才的障碍，可以回到主路。',
        choices: [{ id: 'rejoin', label: '沿旧箭头回到主路', detail: '不额外消耗', outcome: '你从侧梯回到主路。刚才的障碍留在身后，下一段行程仍通向原先选定的城镇。' }],
    },
};
export const TOWNS = [
    { id: 'home', name: '第九居住脊', image: 'platform', resident: '守门人老岑', description: '房屋、市场和修理铺贴着巨构的骨架生长。熟悉的灯在身后，三个陌生信号在远处回应。', greeting: '“先看清要走几段路，再跨出这道门。回来的人，都带着别人不知道的东西。”' },
    { id: 'a', name: '暖管街', image: 'corridor', resident: '蒸汽铺的禾姨', description: '热管穿过摊棚，人们把饭锅架在废热出口旁。你闻见了久违的热汤味。', greeting: '“原来那头还住着人。先坐吧，把路上看见的慢慢说。”' },
    { id: 'b', name: '灯廊集', image: 'gallery', resident: '修灯人阿录', description: '高处的廊桥挂满暖灯，每盏灯都标着一个家庭。远处的冷光照不到这里。', greeting: '“我们以为那条路已经断了。你走过来，本身就是个好消息。”' },
    { id: 'c', name: '回声市', image: 'bridge', resident: '收音人小弥', description: '狭窄街市的声音在高墙间回荡。电台藏在卖菜的铺面上方，持续呼唤外面的人。', greeting: '“我在电台里听见过脚步声。没想到真的有人循着信号来了。”' },
    { id: 'd', name: '旧轨里', image: 'platform', resident: '值夜员陆桥', description: '停运货轨下面又长出一片生活。居民用旧货箱搭起店面，把灯接在同一根线上。', greeting: '“带来的不只是零件，还有另一座城仍在生活的消息。”' },
    { id: 'e', name: '烟囱巷', image: 'corridor', resident: '面摊老板谷生', description: '狭窄巷道里有温暖的蒸汽。人们正在讨论一条很久没人走过的外侧通道。', greeting: '“吃完再上路。这里还听得见更远的信号。”' },
    { id: 'f', name: '终灯站', image: 'gallery', resident: '电台员小北', description: '灯廊尽头是一间小小的电台。墙上挂着一路相连的城镇名字，你的出发地也在其中。', greeting: '“你带回的路线让这些名字连起来了。这一段远行，可以好好记下来。”' },
] as const;
export type TownId = typeof TOWNS[number]['id'];
export const townById = (id: TownId) => TOWNS.find(t => t.id === id)!;
export const travelerName = (id: TownId) => ({ home: '阿岑', a: '陆青', b: '阿岑', c: '牧遥', d: '阿柳', e: '小砾', f: '北桥' })[id];
export const DISTRICTS: {
    id: District;
    name: string;
    text: string;
    x: number;
    y: number;
}[] = [
    { id: 'inn', name: '歇脚住区', text: '睡一觉，吃顿热饭，把口粮和电芯准备好。', x: 0, y: 0 },
    { id: 'workshop', name: '修理工坊', text: '把带回的组件做成额外电芯槽，下一程能多带一枚电芯。', x: 1, y: 0 },
    { id: 'radio', name: '电台街区', text: '电台收到三个方向的回应。目的地的生活，要亲自到达才能看见。', x: 0, y: 1 },
    { id: 'market', name: '旧街市场', text: '听当地人说话，把你走过的路和他们的生活联系起来。', x: 1, y: 1 },
    { id: 'gate', name: '外侧城门', text: '跨出这里才进入旅途。城里的五个区域可以自由走动，不消耗行路口粮。', x: 2, y: 1 },
];
export const ITINERARIES: {
    label: string;
    bearing: string;
    risk: string;
    reward: number;
    events: EventId[];
    forecast: string;
}[] = [
    { label: '沿廊近路', bearing: '东侧', risk: '较低', reward: 1, events: ['wind', 'relay'], forecast: '路短，设备较少。留意排风信号，适合先熟悉远行。' },
    { label: '上层绕行', bearing: '东北侧', risk: '中等', reward: 2, events: ['flood', 'stranded', 'relay'], forecast: '有积水和滞留者的求援。为临时停留多留一份口粮。' },
    { label: '外环旧道', bearing: '东南侧', risk: '较高', reward: 4, events: ['wind', 'lift', 'stranded', 'echo'], forecast: '旧设备和可打捞的组件较多。电芯用在哪里，需要取舍。' },
];
export function itinerary(id: TownId) { return ITINERARIES[(TOWNS.findIndex(t => t.id === id) - 1) % 3]; }
export type Trip = {
    destination: TownId;
    origin: TownId;
    events: EventId[];
    index: number;
    inspected: boolean;
    resolved: boolean;
    decision?: string;
    outcome: string;
    found: number;
    rescued: boolean;
    callsForHelp: boolean;
    choices: string[];
};
export type Arrival = {
    destination: TownId;
    origin: TownId;
    regions: number;
    salvaged: number;
    reward: number;
    rescued: boolean;
    callsForHelp: boolean;
    choices: string[];
    added?: TownId;
};
export type ExpeditionState = {
    version: 1;
    phase: 'town' | 'road' | 'arrival';
    town: TownId;
    district: District;
    pool: TownId[];
    reserve: TownId[];
    supplies: number;
    cells: number;
    parts: number;
    upgraded: boolean;
    provisioned: boolean;
    trip: Trip | null;
    journal: Arrival[];
    knowledge: string[];
    townHeard: TownId[];
    notice: string;
    retreats: number;
};
export function newExpedition(): ExpeditionState {
    return { version: 1, phase: 'town', town: 'home', district: 'gate', pool: ['a', 'b', 'c'], reserve: ['d', 'e', 'f'], supplies: 6, cells: 1, parts: 0, upgraded: false, provisioned: true, trip: null, journal: [], knowledge: [], townHeard: [], notice: '', retreats: 0 };
}
export type Action = {
    type: 'district';
    district: District;
} | {
    type: 'depart';
    destination: TownId;
} | {
    type: 'inspect';
} | {
    type: 'choose';
    id: string;
} | {
    type: 'advance';
} | {
    type: 'enterTown';
} | {
    type: 'rest';
} | {
    type: 'upgrade';
} | {
    type: 'talk';
} | {
    type: 'retreat';
};
export function choiceBlocked(state: ExpeditionState, choice: Choice): string {
    if (!state.trip || state.phase !== 'road' || state.trip.resolved)
        return '这段事件已经结束';
    if (choice.clue && !state.trip.inspected && !state.knowledge.includes(state.trip.events[state.trip.index]))
        return '先观察现场';
    if ((choice.cells || 0) > state.cells)
        return '电芯不足';
    if ((choice.supplies || 0) > state.supplies)
        return '备用口粮不足';
    return '';
}
export function reduceExpedition(state: ExpeditionState, action: Action): ExpeditionState {
    const s = state;
    if (action.type === 'district')
        return s.phase === 'town' ? { ...s, district: action.district, notice: '' } : s;
    if (action.type === 'rest')
        return s.phase === 'town' && s.district === 'inn' && !s.provisioned ? { ...s, supplies: 6, cells: s.upgraded ? 2 : 1, provisioned: true, notice: '热饭和休息让你缓了过来。口粮补足到 6 份，电芯已充好。' } : s;
    if (action.type === 'upgrade')
        return s.phase === 'town' && s.district === 'workshop' && s.parts >= 4 && !s.upgraded ? { ...s, parts: s.parts - 4, upgraded: true, cells: s.cells + 1, notice: '工坊装好了第二个电芯槽，并为你充好一枚电芯。以后的每次休整都能带两枚出发。' } : s;
    if (action.type === 'talk')
        return s.phase === 'town' && s.district === 'market' ? { ...s, townHeard: [...new Set([...s.townHeard, s.town])], notice: townById(s.town).greeting } : s;
    if (action.type === 'enterTown')
        return s.phase === 'arrival' ? { ...s, phase: 'town', district: 'market', notice: '' } : s;
    if (action.type === 'depart') {
        if (s.phase !== 'town' || s.district !== 'gate' || !s.pool.includes(action.destination))
            return s;
        const route = itinerary(action.destination);
        if (s.supplies < route.events.length)
            return { ...s, notice: `至少需要 ${route.events.length} 份行路口粮，请先到歇脚住区补给。` };
        return { ...s, phase: 'road', supplies: s.supplies - 1, notice: '', trip: { destination: action.destination, origin: s.town, events: [...route.events], index: 0, inspected: false, resolved: false, outcome: '', found: 0, rescued: false, callsForHelp: false, choices: [] } };
    }
    const t = s.trip;
    if (!t || s.phase !== 'road')
        return s;
    if (action.type === 'retreat')
        return { ...s, phase: 'town', town: t.origin, district: 'inn', supplies: 0, cells: 0, trip: null, provisioned: false, retreats: s.retreats + 1, notice: '你放下沿途打捞的重物，发出撤返信号。巡路队把你带回出发地。目的地仍在行程图上，可以休整后再试。' + (t.rescued ? `${travelerName(t.destination)}也随你回到了城里。` : '') };
    if (action.type === 'inspect')
        return { ...s, knowledge: [...new Set([...s.knowledge, t.events[t.index]])], trip: { ...t, inspected: true } };
    if (action.type === 'choose') {
        const event = EVENTS[t.events[t.index]];
        const choice = event.choices.find(c => c.id === action.id);
        if (!choice || choiceBlocked(s, choice))
            return s;
        const events = [...t.events];
        if (choice.detour)
            events.splice(t.index + 1, 0, 'stairs');
        return { ...s, supplies: s.supplies - (choice.supplies || 0), cells: s.cells - (choice.cells || 0), trip: { ...t, events, resolved: true, decision: choice.id, outcome: choice.outcome.replace('阿岑', travelerName(t.destination)), found: t.found + (choice.parts || 0), rescued: t.rescued || !!choice.rescued, callsForHelp: t.callsForHelp || (t.events[t.index] === 'stranded' && choice.id === 'mark'), choices: [...t.choices, `${event.title}：${choice.label}`] } };
    }
    if (action.type === 'advance' && t.resolved) {
        if (t.index + 1 < t.events.length) {
            if (s.supplies < 1)
                return { ...s, notice: '没有下一段路的口粮了。可以发出撤返信号，回城补给后再出发。' };
            return { ...s, supplies: s.supplies - 1, notice: '', trip: { ...t, index: t.index + 1, inspected: false, resolved: false, decision: '', outcome: '' } };
        }
        const added = s.reserve[0];
        const report: Arrival = { destination: t.destination, origin: t.origin, regions: t.events.length, salvaged: t.found, reward: itinerary(t.destination).reward, rescued: t.rescued, callsForHelp: t.callsForHelp, choices: t.choices, ...(added ? { added } : {}) };
        return { ...s, phase: 'arrival', town: t.destination, trip: null, provisioned: false, notice: '', parts: s.parts + report.salvaged + report.reward, pool: [...s.pool.filter(id => id !== t.destination), ...(added ? [added] : [])], reserve: s.reserve.slice(1), journal: [...s.journal, report] };
    }
    return s;
}
// Only this small, versioned demo save is restored. Regular game/session saves are never read or written.
export function parseExpedition(raw: string | null): ExpeditionState | null {
    if (!raw)
        return null;
    try {
        const s = JSON.parse(raw) as ExpeditionState;
        const ids: readonly string[] = TOWNS.map(t => t.id);
        const isTown = (id: unknown) => typeof id === 'string' && ids.includes(id);
        const uniqueTowns = (items: unknown) => Array.isArray(items) && items.every(isTown) && new Set(items).size === items.length;
        if (s.version !== 1 || !['town', 'road', 'arrival'].includes(s.phase) || !isTown(s.town) || !DISTRICTS.some(d => d.id === s.district))
            return null;
        if (!uniqueTowns(s.pool) || !uniqueTowns(s.reserve) || !uniqueTowns(s.townHeard) || s.pool.length > 3 || [...s.pool, ...s.reserve].includes('home') || s.pool.includes(s.town) || s.reserve.includes(s.town) || s.pool.some(id => s.reserve.includes(id)))
            return null;
        if (![s.supplies, s.cells, s.parts, s.retreats].every(n => Number.isInteger(n) && n >= 0) || s.supplies > 6 || s.cells > 2)
            return null;
        if (typeof s.upgraded !== 'boolean' || typeof s.provisioned !== 'boolean' || typeof s.notice !== 'string' || !Array.isArray(s.knowledge) || !s.knowledge.every(k => Object.hasOwn(EVENTS, k)))
            return null;
        if (!Array.isArray(s.journal) || s.journal.length > 6 || s.journal.some(r => !isTown(r.destination) || !isTown(r.origin) || !Number.isInteger(r.regions) || r.regions < 2 || !Array.isArray(r.choices) || !r.choices.every(c => typeof c === 'string') || !Number.isInteger(r.reward) || !Number.isInteger(r.salvaged) || (r.added && !isTown(r.added))))
            return null;
        if (s.journal.some(r => r.destination === 'home' || r.reward < 0 || r.salvaged < 0 || typeof r.rescued !== 'boolean' || typeof r.callsForHelp !== 'boolean'))
            return null;
        const visited = s.journal.map(r => r.destination);
        if (new Set(visited).size !== visited.length || visited.some(id => [...s.pool, ...s.reserve].includes(id)) || visited.length + s.pool.length + s.reserve.length !== 6)
            return null;
        if (s.town !== (s.journal.at(-1)?.destination || 'home'))
            return null;
        if (s.phase === 'arrival' && !s.journal.length)
            return null;
        if (s.phase === 'road') {
            const t = s.trip;
            if (t?.decision !== undefined && typeof t.decision !== 'string')
                return null;
            if (!t || t.origin !== s.town || !s.pool.includes(t.destination) || typeof t.rescued !== 'boolean' || typeof t.callsForHelp !== 'boolean' || !Array.isArray(t.events) || !t.events.length || t.events.length > 8 || !t.events.every(e => Object.hasOwn(EVENTS, e)))
                return null;
            if (!Number.isInteger(t.index) || t.index < 0 || t.index >= t.events.length || typeof t.inspected !== 'boolean' || typeof t.resolved !== 'boolean' || typeof t.outcome !== 'string' || !Number.isInteger(t.found) || t.found < 0 || !Array.isArray(t.choices) || !t.choices.every(c => typeof c === 'string'))
                return null;
        }
        else if (s.trip !== null)
            return null;
        return s;
    }
    catch {
        return null;
    }
}
