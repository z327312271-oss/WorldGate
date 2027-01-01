import { Eye, Check } from 'lucide-react';
import type { EventId } from './model';
const details: Record<EventId, {
    object: string;
    label: string;
    x: number;
    y: number;
}> = {
    wind: { object: '信号灯与布条', label: '观察排风周期', x: 32, y: 47 },
    relay: { object: '中继箱', label: '检查中继箱', x: 62, y: 53 },
    flood: { object: '泄压口与水位', label: '观察水位', x: 49, y: 45 },
    stranded: { object: '通话器', label: '听清求援', x: 55, y: 48 },
    lift: { object: '货台控制器', label: '检查升降台', x: 61, y: 41 },
    echo: { object: '检修门', label: '听门后的声音', x: 58, y: 42 },
    stairs: { object: '旧箭头', label: '辨认路标', x: 58, y: 52 },
};
// ponytail: interactive engineering sketch for the prototype; final scene art can replace this layer.
export function RoadScene({ event, inspected, resolved, decision, accompanied, onInspect }: {
    event: EventId;
    inspected: boolean;
    resolved: boolean;
    decision: string;
    accompanied: boolean;
    onInspect: () => void;
}) {
    const d = details[event];
    const detoured = decision === 'detour' || decision === 'stairs';
    const playerX = resolved ? detoured ? 236 : 741 : 275;
    const playerY = resolved ? detoured ? 523 : 316 : 389;
    return <div className={`ex-road-scene ${event === 'wind' && decision === 'power' ? 'is-wind-stopped' : ''}`}>
    <svg viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${d.object}的交互场景示意`}>
      <defs>
        <linearGradient id="ex-depth" x2="0" y2="1"><stop stopColor="#253539"/><stop offset="1" stopColor="#0b1115"/></linearGradient>
        <pattern id="ex-grid" width="64" height="64" patternUnits="userSpaceOnUse"><path d="M 64 0 L 0 0 0 64" fill="none" stroke="#88a39e" strokeOpacity=".08"/></pattern>
      </defs>
      <rect width="1000" height="620" fill="url(#ex-depth)"/><rect width="1000" height="620" fill="url(#ex-grid)"/>
      <g fill="#1b282c" stroke="#516264" strokeWidth="1">
        <path d="M30 0H250V620H30Z M740 0H910V620H740Z"/>
        <path d="M80 0V620M135 0V620M188 0V620M784 0V620M850 0V620"/>
        <path d="M250 120L740 190V216L250 147Z M250 190L740 240V258L250 212Z" fill="#314044"/>
      </g>
      <g fill="#e2b67b" opacity=".7">{[0, 1, 2, 3, 4].map(i => <rect key={i} x={764 + i * 23} y={200 + i % 2 * 18} width="9" height="16"/>)}</g>
      <g stroke="#647573" fill="#273a3c" strokeWidth="2">
        <path d="M0 530L335 349H777L1000 487V540L0 620Z"/>
        <path d="M0 485L335 308H777L1000 447M0 519L335 341H777L1000 480" fill="none"/>
        {[0, 1, 2, 3, 4, 5, 6].map(i => <path key={i} d={`M${335 + i * 70} 308V349 M${335 + i * 70} 349L${220 + i * 110} 524`}/>)}
      </g>
      {event === 'wind' && <g>
        <path d="M305 353V231" stroke="#b1aaa0" strokeWidth="7"/>
        <rect x="292" y="222" width="27" height="54" rx="3" fill="#151e20" stroke="#9ca79d"/>
        <circle className={decision === 'power' ? 'ex-lamp-done' : 'ex-lamp'} cx="305" cy="241" r="8" fill="#f07b60"/>
        <path className="ex-ribbon" d="M377 283Q409 267 440 282L443 301Q410 286 377 301Z" fill="#d2ba8e"/>
        <path d="M377 347V266" stroke="#b6b7a5" strokeWidth="4"/>
        <path d="M110 502L235 437V596M142 505L257 445V612" fill="none" stroke="#b7a078" strokeWidth="4"/>
        {[0, 1, 2, 3, 4].map(i => <path key={i} d={`M235 ${468 + i * 26}L257 ${478 + i * 26}`} stroke="#b7a078" strokeWidth="3"/>)}
      </g>}
      {event === 'flood' && <g>
        <path d="M265 361Q350 337 428 350T620 352T830 365L895 448H175Z" fill="#497c82" opacity={decision === 'pump' || decision === 'wait' ? '.12' : '.65'}/>
        <path d="M470 0V270H501V333" fill="none" stroke="#758581" strokeWidth="18"/>
        {decision !== 'pump' && decision !== 'wait' && <path d="M496 333V367M504 333V360" stroke="#93b5b5" strokeWidth="4" strokeDasharray="5 4"/>}
        <rect x="631" y="300" width="44" height="45" fill="#bc985c" stroke="#dfc18b"/><circle cx="653" cy="322" r="11" fill="#1e3337"/>
      </g>}
      {event === 'lift' && <g stroke="#a19b7f" strokeWidth="3">
        <path d="M502 0V408M698 0V408"/>
        <g transform={decision === 'lift' ? 'translate(0,90)' : ''}><path d="M487 242H713V265H487Z" fill="#68716a"/>{decision !== 'lift' && <><rect x="545" y="196" width="49" height="45" fill="#9d815e"/><rect x="600" y="212" width="37" height="29" fill="#7e745c"/></>}</g>
        <rect x="692" y="282" width="27" height="61" fill="#27393a"/><circle cx="706" cy="299" r="5" fill={decision === 'lift' ? '#a9c19a' : '#d6a96a'}/>
      </g>}
      {(event === 'relay' || event === 'stranded') && <g>
        <path d="M600 344V242M590 240H646M637 240V161M619 179H655" stroke="#b9b2a0" strokeWidth="4"/>
        <rect x="575" y="275" width="77" height="66" rx="4" fill="#46514b" stroke="#b7b39d" strokeWidth="2"/>
        <rect x="589" y="287" width="45" height="17" fill={decision === 'signal' ? '#b8c796' : '#8d7957'}/>
        <path d="M590 318H634M590 324H634" stroke="#1b2b2c" strokeWidth="3"/>
        {event === 'stranded' && !accompanied && <g fill="#8ea9a7"><circle cx="450" cy="484" r="9"/><path d="M441 496H459L466 532H434Z"/></g>}
      </g>}
      {event === 'echo' && <g>
        <path d="M515 161H652V349H515Z" fill="#101d21" stroke="#8f9b8e" strokeWidth="4"/>
        <path d={decision === 'salvage' ? 'M515 161L536 191V343L515 349Z' : 'M515 161L620 180V349H515Z'} fill="#42514e" stroke="#8f9b8e" strokeWidth="2"/>
        <path d="M550 121H658V143H550Z" fill="#5b665a"/>
      </g>}
      {event === 'stairs' && <g stroke="#b0b39c" strokeWidth="4" fill="none">
        <path d="M417 478L653 353M400 446L638 319"/>
        {[0, 1, 2, 3, 4, 5, 6].map(i => <path key={i} d={`M${415 + i * 32} ${438 - i * 17}L${428 + i * 32} ${471 - i * 17}`}/>)}
        <path d="M555 297H614L601 284M614 297L601 310" stroke="#dab67a"/>
      </g>}
      <g fill="#bccbc0" transform={`translate(${playerX},${playerY})`}><circle r="6"/><path d="M-6 8H6L9 31H-9Z"/>{accompanied && <g transform="translate(-24,9)" fill="#dfbb7e"><circle r="6"/><path d="M-6 8H6L9 31H-9Z"/></g>}</g>
    </svg>
    <button className={`ex-scene-pin ${inspected ? 'is-read' : ''}`} style={{ left: `${d.x}%`, top: `${d.y}%` }} onClick={onInspect} disabled={resolved}>
      {inspected ? <Check size={16}/> : <Eye size={16}/>}<span>{inspected ? '已观察' : d.label}</span>
    </button>
  </div>;
}
