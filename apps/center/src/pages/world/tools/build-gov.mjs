// 정부 청사(관저) 생성기: datas/world/gov/<나라>.json → 인물 그림(앞·옆·뒤), 실내 장면, 도감 색인, 도시 지도 배치
// 사용(레포 루트): node apps/center/src/pages/world/tools/build-gov.mjs [나라 ...]   (다시 돌려도 안전)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const D = 'datas/world';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const put = (p, s) => { mkdirSync(p.slice(0, p.lastIndexOf('/')), { recursive: true }); writeFileSync(p, s); };

const LINE = '#5b4636';
const G = (s) => `<g stroke="${LINE}" stroke-width="0.45" stroke-linejoin="round" stroke-linecap="round">${s}</g>`;
const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`;
const E = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${extra}/>`;
const NONE = ' stroke="none"';
const stroke = (d, color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`;

const CAP = 'M1.15 7.2 A4.95 4.95 0 1 1 10.85 7.2 ';
const HAIR_FRONT = {
  short: CAP + 'C10.2 5 9.2 4.2 7.6 4 C6.4 4.8 4.6 4.8 3.4 4.4 C2.4 4.8 1.8 5.6 1.4 6.6 Z',
  sidepart: CAP + 'C10.4 5.2 9.4 3.6 8.2 3 C7.4 4.6 4.6 5 1.9 5.4 Z',
  slick: 'M1.3 6.6 A4.9 4.9 0 1 1 10.7 6.6 C10 3.6 8.2 2.9 6 2.9 C3.8 2.9 2 3.6 1.3 6.6 Z',
  buzz: 'M1.5 5.6 A4.7 4.7 0 0 1 10.5 5.6 C9.6 3.4 8 2.8 6 2.8 C4 2.8 2.4 3.4 1.5 5.6 Z',
  bob: 'M0.9 9.6 C0.3 3.4 2.6 1 6 1 C9.4 1 11.7 3.4 11.1 9.6 L9.8 9.6 C10.4 6.4 9.4 4.4 7.8 3.6 C6.4 5 3.8 5.4 2.2 5.6 C1.8 6.8 1.9 8.2 2.2 9.6 Z',
  curly: 'M1.2 7.4 Q0 6 1.2 4.8 Q0.8 2.8 2.8 2.6 Q3.2 0.6 5.2 1.3 Q6.4 0 7.8 1.3 Q9.8 0.8 9.8 2.8 Q11.6 3.2 10.9 5 Q12 6.4 10.8 7.4 Q10.6 5.2 9 4.2 Q8 5 6.8 4.2 Q5.6 5 4.4 4.2 Q3.2 5 2.6 4.6 Q1.4 5.6 1.2 7.4 Z',
};
for (const k of ['long', 'bun', 'ponytail']) HAIR_FRONT[k] = HAIR_FRONT.sidepart;

function head(look, view) {
  const { skin, hair, hairColor: hc, glasses, facial, age, gender } = look;
  const side = view === 'left';
  const back = view === 'back';
  let under = '';
  let s = '';
  if (hair === 'long') under = P(side ? 'M6 2 C11 2 11.8 7 10.8 13.2 L6.4 13.2 Z' : 'M1.2 6 C0.4 10 1 12 1.8 13.2 L10.2 13.2 C11 12 11.6 10 10.8 6 Z', hc);
  if (hair === 'bun') under = E(side ? 9.8 : 6, side ? 3 : 1.4, 1.9, 1.7, hc);
  if (hair === 'ponytail') under = P(side ? 'M10 4 Q13 6 11.4 11 Q10.4 8 9.4 7 Z' : back ? '' : 'M9.6 3.6 Q12.4 5 11.2 9.6 Q10.4 7 9.4 6 Z', hc);
  s += look.face === 'square' ? P('M1.35 5.8 C1.35 -0.4 10.65 -0.4 10.65 5.8 L10.6 8 Q10.2 10.7 6 10.8 Q1.8 10.7 1.4 8 Z', skin)
    : look.face === 'oval' ? E(6, 6.1, 4.5, 4.9, skin)
      : look.face === 'long' ? E(6, 6.2, 4.35, 5.1, skin) : E(6, 6, 4.7, 4.7, skin);
  if (side) s += E(1.35, 7.4, 0.65, 0.6, skin) + E(6.9, 7.2, 0.75, 1, skin);
  else if (!['long', 'bob'].includes(hair)) s += E(1.35, 7, 0.6, 0.85, skin) + E(10.65, 7, 0.6, 0.85, skin);

  // 머리카락
  if (hair === 'bald') s += '';
  else if (hair === 'balding') {
    s += back ? P('M1.4 6 Q1.6 10 6 10.2 Q10.4 10 10.6 6 Q8.4 7.6 6 7.6 Q3.6 7.6 1.4 6 Z', hc)
      : side ? P('M5.6 5.6 Q10.8 3.6 10.6 7.4 Q9.8 9.6 7.6 9.4 Q8 7 5.6 5.6 Z', hc)
        : P('M1.3 7 Q1 4.6 2.4 3.4 Q2.2 5 2.6 6 Z', hc) + P('M10.7 7 Q11 4.6 9.6 3.4 Q9.8 5 9.4 6 Z', hc);
    if (!back) s += stroke('M4.2 2 Q6 1.2 8 2.2', hc, 0.4);
  } else if (back) {
    const low = ['bob', 'long'].includes(hair) ? 10.6 : ['buzz', 'slick'].includes(hair) ? 8.6 : 9.2;
    s += P(`M1.2 7 A4.9 4.9 0 1 1 10.8 7 Q10.6 ${low} 9 ${low} Q6 ${low + 1} 3 ${low} Q1.4 ${low} 1.2 7 Z`, hc, hair === 'buzz' ? ' fill-opacity="0.8"' : '');
    if (hair === 'ponytail') s += P('M4.8 8 Q6 7.4 7.2 8 Q8 12.4 6 13.6 Q4 12.4 4.8 8 Z', hc);
    if (hair === 'bun') s += E(6, 6.4, 2.1, 1.9, hc);
    if (hair === 'curly') s += stroke('M3 4 q1 -1 2 0 M6.5 3 q1 -1 2 0 M4.5 6.5 q1 -1 2 0 M7.6 6.4 q1 -1 2 0', '#ffffff55', 0.4);
  } else if (side) {
    const low = ['bob', 'long'].includes(hair) ? 10.4 : 8.8;
    s += hair === 'buzz' ? P('M2 3.8 A4.7 4.7 0 0 1 10.6 7 Q9 8.6 8 6 Q6 3.4 2 3.8 Z', hc, ' fill-opacity="0.8"')
      : P(`M1.8 3.8 C3.4 0.4 9.6 0.4 10.9 5 Q11.4 8 10 ${low} Q8.2 ${low + 0.4} 7.6 ${low - 1} Q8 6 6.4 5.6 Q6 4 5.2 3.8 Q3.6 4.6 1.8 3.8 Z`, hc);
  } else s += P(HAIR_FRONT[hair] ?? HAIR_FRONT.short, hc, hair === 'buzz' ? ' fill-opacity="0.8"' : '') + stroke('M3 3.2 Q4.4 1.9 6.2 1.9', '#ffffff44', 0.45);

  // 얼굴
  let face = '';
  if (!back) {
    const [erx, ery] = { narrow: [0.62, 0.45], big: [0.68, 0.9], hooded: [0.58, 0.55] }[look.eyes] ?? [0.55, 0.75];
    const eye = (x) => E(x, 7, erx, ery, '#3d2b22') + E(x + 0.18, 7 - ery / 3, 0.2, 0.2, '#fff')
      + (look.eyes === 'hooded' ? stroke(`M${x - 0.75} 6.55 Q${x} 6.15 ${x + 0.75} 6.55`, '#8a5a45', 0.25) : '');
    const xs = side ? [3.1] : [4.2, 7.8];
    face += xs.map(eye).join('');
    face += (side ? [3.4] : [3.1, 8.9]).map((x) => E(x, 8.3, 0.8, 0.45, '#ff9e9e', ' opacity="0.45"')).join('');
    const browC = age === 'senior' ? '#9a948e' : hair === 'bald' ? '#6b5a4e' : hc;
    const [ends, mid, bw] = { thick: [5.75, 5.4, 0.55], thin: [5.7, 5.4, 0.18], arched: [5.85, 5.05, 0.3], flat: [5.6, 5.6, 0.35] }[look.brows] ?? [5.75, 5.4, 0.3];
    face += xs.map((x) => stroke(`M${x - 0.7} ${ends} Q${x} ${mid} ${x + 0.7} ${ends}`, browC, bw)).join('');
    if (!side) face += stroke('M5.8 7.9 Q6.1 8.15 6.4 7.9', '#c08a70', 0.2);
    if (age === 'senior') face += stroke(side ? 'M2.4 9 q0.3 0.5 0.8 0.6' : 'M3.7 8.8 q0.2 0.6 0.7 0.8 M8.3 8.8 q-0.2 0.6 -0.7 0.8', '#c08a70', 0.2);
    const mx = side ? 2.6 : 6;
    if (facial === 'beard') face += P(side ? 'M1.6 8 Q3 9 4.6 8.2 Q6.4 8 7 7.4 Q7.2 11 4 11 Q1.8 10.6 1.6 8 Z' : 'M1.9 7.8 Q3.6 9 6 8.6 Q8.4 9 10.1 7.8 Q10 11.2 6 11.4 Q2 11.2 1.9 7.8 Z', look.facialColor ?? hc, ' stroke-width="0.3"');
    if (facial === 'stubble') face += E(side ? mx + 0.5 : mx, 9.3, side ? 1.3 : 2.4, 1, hc, ' opacity="0.25"' + NONE);
    if (facial === 'goatee') face += P(`M${mx - 0.9} 9.4 Q${mx} 10 ${mx + 0.9} 9.4 L${mx} 11 Z`, look.facialColor ?? hc, ' stroke-width="0.25"');
    face += look.mouth === 'grin' ? P(`M${mx - 0.9} 8.75 Q${mx} 10.1 ${mx + 0.9} 8.75 Z`, '#ffffff', ` stroke="#8a4f3f" stroke-width="0.25"`)
      : stroke(`M${mx - 0.6} 9 Q${mx} ${{ flat: 9, pursed: 8.8 }[look.mouth] ?? 9.45} ${mx + 0.6} 9`, '#8a4f3f', 0.35);
    if (['mustache', 'beard', 'goatee'].includes(facial)) face += stroke(`M${mx - 1.1} 8.6 Q${mx - 0.4} 8 ${mx} 8.4 Q${mx + 0.4} 8 ${mx + 1.1} 8.6`, look.facialColor ?? hc, 0.55);
    if (gender === 'female') face += xs.map((x) => stroke(`M${x - 0.75} 6.45 l-0.35 -0.3`, '#3d2b22', 0.22)).join('') + stroke(`M${mx - 0.5} 9 Q${mx} 9.35 ${mx + 0.5} 9`, '#c9584f', 0.4);
  }
  if (glasses !== 'none' && !back) {
    const frame = glasses === 'rimless' ? '#8d97a3' : '#3a3533';
    const w = glasses === 'rimless' ? 0.2 : 0.35;
    const lens = (x) => glasses === 'round' ? `<circle cx="${x}" cy="7" r="1.25" fill="#dff1ff" fill-opacity="0.3" stroke="${frame}" stroke-width="${w}"/>`
      : `<rect x="${x - 1.35}" y="5.95" width="2.7" height="2" rx="0.5" fill="#dff1ff" fill-opacity="0.3" stroke="${frame}" stroke-width="${w}"/>`;
    face += side ? lens(3.1) + stroke('M4.4 6.8 L6.6 7', frame, w) : lens(4.2) + lens(7.8) + stroke('M5.45 6.8 Q6 6.5 6.55 6.8', frame, w);
  }
  return { under: under ? G(under) : '', head: G(s) + face };
}

function headwear(look, view) {
  const c = look.headColor ?? '#ffffff';
  const back = view === 'back';
  const side = view === 'left';
  switch (look.head) {
    case 'ghutra': {
      const d = back ? 'M0.6 12.6 C-0.2 3 2 0.6 6 0.6 C10 0.6 12.2 3 11.4 12.6 Q6 14 0.6 12.6 Z'
        : side ? 'M2 4.4 C2.6 1.4 4.4 0.6 6.4 0.6 C10.4 0.8 12 4 11.4 12.6 L8 12 Q8.6 6 6 4.2 Q4 3.8 2 4.4 Z'
          : 'M0.6 12.4 C-0.2 3 2 0.6 6 0.6 C10 0.6 12.2 3 11.4 12.4 L9.6 11.6 C10.6 7 9.6 3.8 6 3.8 C2.4 3.8 1.4 7 2.4 11.6 Z';
      const check = c === '#ffffff' ? '' : stroke('M2 5 L1.4 10 M10 5 L10.6 10 M3.4 1.8 Q6 1 8.6 1.8', '#ffffffaa', 0.45);
      return G(P(d, c)) + check + stroke('M1.9 3.6 Q6 2 10.1 3.6', '#2a2421', 0.7) + stroke('M2.1 2.7 Q6 1.2 9.9 2.7', '#2a2421', 0.7);
    }
    case 'turban':
      return G(P('M1 5 C0.6 1.6 3 0 6 0 C9 0 11.4 1.6 11 5 Q9 3.6 6 3.8 Q3 3.6 1 5 Z', c)) + stroke('M2 3.6 Q5 1 9.6 1.6 M1.6 2.8 Q6 3.4 10.4 3', '#00000033', 0.3);
    case 'hijab':
    case 'headwrap': {
      if (look.head === 'headwrap') return G(P('M1.1 5.4 C0.6 1.4 3 0.2 6 0.2 C9 0.2 11.4 1.4 10.9 5.4 Q6 2.6 1.1 5.4 Z', c) + E(8.2, 1, 1.4, 1, c));
      const d = back ? 'M0.8 12 C0 2.6 2.4 0.8 6 0.8 C9.6 0.8 12 2.6 11.2 12 Q6 13.6 0.8 12 Z'
        : side ? 'M2.2 4 C3 1.4 4.6 0.8 6.4 0.8 C10.6 1 11.8 5 11 12 Q8 13 5 11.6 Q7.4 9 6.6 6 Q5.6 3.6 2.2 4 Z'
          : 'M0.8 12 C0 2.6 2.4 0.8 6 0.8 C9.6 0.8 12 2.6 11.2 12 Q9.4 12.6 8.2 11.4 C11 8 10 3.4 6 3.4 C2 3.4 1 8 3.8 11.4 Q2.6 12.6 0.8 12 Z';
      return G(P(d, c));
    }
    case 'cap':
      return G(P(side ? 'M2 3.6 C2.6 0 9.8 0 10.4 3.6 Z' : 'M1.8 3.6 C1.6 -0.6 10.4 -0.6 10.2 3.6 Z', c) + P(side ? 'M0.4 4.4 Q3 2.8 10.4 3.4 L10.4 4.2 Q4 3.8 0.4 4.4 Z' : back ? 'M1.8 3.4 L10.2 3.4 L10.2 4.2 L1.8 4.2 Z' : 'M1.6 3.4 Q6 2.6 10.4 3.4 Q9.4 5 6 4.8 Q2.6 5 1.6 3.4 Z', '#2f2a28')) + (back ? '' : E(side ? 3.4 : 6, 1.9, 0.75, 0.75, '#f2c641', ` stroke="${LINE}" stroke-width="0.2"`));
    case 'fez':
      return G(P('M3.4 2.8 L4 -0.4 L8 -0.4 L8.6 2.8 Z', c)) + stroke('M6 -0.4 Q9 0 8.8 2', '#2f2a28', 0.35);
    case 'kufi':
      return G(P('M2 3.8 C2.2 0 9.8 0 10 3.8 Q6 2.6 2 3.8 Z', c));
    case 'crown':
      return G(P('M3 2.6 L2.8 -0.6 L4.6 0.8 L6 -1.2 L7.4 0.8 L9.2 -0.6 L9 2.6 Z', '#f2c641'));
    default:
      return '';
  }
}

function body(look, view, gesture) {
  const { outfit, suit = '#3f4a5a', shirt = '#ffffff', tie, skin, build } = look;
  const side = view === 'left';
  const front = view === 'front';
  const w = build === 'slim' ? 0.88 : build === 'broad' ? 1.14 : 1;
  const long = ['thawb', 'robe', 'dress'].includes(outfit);
  const sporty = outfit === 'jersey';
  const shoes = E(side ? 4.9 : 4.6, 16.9, 1.3, 0.8, '#3a3533') + E(side ? 6.9 : 7.4, 16.9, 1.3, 0.8, '#3a3533');
  let s = shoes;
  if (outfit === 'skirtsuit') s += P('M4.4 15.6 L4.4 16.6 L5.4 16.6 L5.4 15.6 Z M6.6 15.6 L6.6 16.6 L7.6 16.6 L7.6 15.6 Z', skin) + P('M3.7 15.8 L4 13.4 L8 13.4 L8.3 15.8 Z', suit);
  else if (sporty) s += P('M4.6 14.4 L4.6 16.6 L5.5 16.6 L5.5 14.4 Z M6.5 14.4 L6.5 16.6 L7.4 16.6 L7.4 14.4 Z', skin) + P('M4.6 15.7 L5.5 15.7 L5.5 16.6 L4.6 16.6 Z M6.5 15.7 L7.4 15.7 L7.4 16.6 L6.5 16.6 Z', look.socks ?? shirt, ' stroke-width="0.25"') + P('M3.7 15.2 L3.9 13.4 L8.1 13.4 L8.3 15.2 L6.3 15.2 L6 14.4 L5.7 15.2 Z', look.pants ?? shirt);
  else if (!long) s += P('M3.6 16.4 L4 13.6 L8 13.6 L8.4 16.4 Z', outfit === 'military' || outfit === 'maosuit' ? suit : look.pants ?? suit) + stroke('M6 14.2 L6 16.3', LINE, 0.3);
  const armC = suit;
  // 팔은 몸통 뒤에 (제스처가 있으면 앞모습에서는 몸통 위에 따로 그린다)
  const restL = E(2.9, 12.6, 0.9, 1.6, armC, ' transform="rotate(14 2.9 12.6)"') + E(2.55, 14, 0.6, 0.6, skin);
  const restR = E(9.1, 12.6, 0.9, 1.6, armC, ' transform="rotate(-14 9.1 12.6)"') + E(9.45, 14, 0.6, 0.6, skin);
  if (!side && !(front && gesture)) s += restL + restR;
  const bot = long ? 16.6 : 14;
  s += P(side ? `M4.1 ${bot} C3.9 11.6 4.6 10.2 6.2 10.2 C7.8 10.2 8.4 11.6 8.2 ${bot} Z` : long
    ? `M2.9 ${bot} C3 11.8 3.8 10.2 6 10.2 C8.2 10.2 9 11.8 9.1 ${bot} Z`
    : `M3.2 ${bot} C3 11.6 3.8 10.2 6 10.2 C8.2 10.2 9 11.6 8.8 ${bot} Z`, suit);
  if (side) s += E(6.2, 12.6, 0.95, 1.6, armC) + E(6.2, 14.1, 0.6, 0.6, skin);
  let deco = '';
  if (front) {
    if (outfit === 'suit' || outfit === 'skirtsuit') {
      deco += P('M4.8 10.3 L6 13.2 L7.2 10.3 Z', shirt, ' stroke-width="0.2"');
      if (tie) deco += P('M6 10.7 L5.6 12.2 L6 13.3 L6.4 12.2 Z', tie, ' stroke-width="0.2"');
      deco += stroke('M4.7 10.4 L4.3 11.5 L5.1 11.7 L5.8 13 M7.3 10.4 L7.7 11.5 L6.9 11.7 L6.2 13', LINE, 0.22) + E(6, 13.6, 0.18, 0.18, '#d9d2c5', NONE);
      if (look.pocket) deco += P('M7.3 12.3 L8.1 12.3 L7.95 11.8 L7.65 12.05 L7.45 11.75 Z', look.pocket, ' stroke-width="0.15"');
    } else if (outfit === 'jersey') {
      deco += stroke('M4.9 10.4 Q6 11.5 7.1 10.4', shirt, 0.45) + (look.number != null ? `<text x="6" y="13.3" font-size="2.3" font-weight="700" text-anchor="middle" font-family="sans-serif" stroke="none" fill="${shirt}">${look.number}</text>` : '');
    } else if (outfit === 'tshirt') {
      deco += stroke('M4.9 10.4 Q6 11.3 7.1 10.4', LINE, 0.25);
    } else if (outfit === 'stage') {
      deco += P('M4.9 10.3 L6 13.4 L7.1 10.3 Z', shirt, ' stroke-width="0.2"') + [[4.1, 11.4], [7.9, 11.8], [4.5, 13], [7.4, 13.3], [3.9, 12.4], [8.2, 10.9]].map(([x, y]) => E(x, y, 0.17, 0.17, '#fff6c2', NONE)).join('');
    } else if (outfit === 'military') {
      deco += E(3.9, 10.9, 0.9, 0.45, '#f2c641') + E(8.1, 10.9, 0.9, 0.45, '#f2c641');
      deco += [['4.1', '#d6453d'], ['4.7', '#4f6fb0'], ['5.3', '#f2c641']].map(([x, c]) => `<rect x="${x}" y="11.7" width="0.5" height="0.7" fill="${c}"/>`).join('');
      deco += [11.2, 12.2, 13.2].map((y) => E(6.6, y, 0.24, 0.24, '#f2c641', NONE)).join('') + stroke('M5.2 10.4 L6 11.2 L6.8 10.4', LINE, 0.25);
    } else if (outfit === 'maosuit' || outfit === 'nehru') {
      deco += stroke('M5.2 10.4 Q6 10.9 6.8 10.4 M6 10.9 L6 ' + (outfit === 'nehru' ? '13.9' : '13.8'), LINE, 0.3) + [11.4, 12.3, 13.2].map((y) => E(6.35, y, 0.22, 0.22, '#d9d2c5', NONE)).join('');
    } else if (outfit === 'thawb') deco += stroke('M5.2 10.5 Q6 11 6.8 10.5 M6 11 L6 13', LINE, 0.3);
    else deco += stroke('M4.6 10.6 Q6 12.2 7.4 10.6', '#f2c641', 0.4) + stroke('M3.6 14.2 Q6 14.8 8.4 14.2', LINE, 0.3);
  } else if (view === 'back' && sporty && look.number != null) deco += `<text x="6" y="13" font-size="2.6" font-weight="700" text-anchor="middle" font-family="sans-serif" stroke="none" fill="${shirt}">${look.number}</text>`;
  else if (view === 'back') deco += stroke(long ? 'M6 12 L6 16.4' : 'M6 11.2 L6 13.9', LINE, 0.25) + stroke('M4.8 10.6 Q6 11 7.2 10.6', LINE, 0.3);
  if (front) {
    const c = look.pinColor ?? '#f2c641';
    deco += {
      flag: `<rect x="7.25" y="11.15" width="0.85" height="0.55" rx="0.1" fill="${c}" stroke="${LINE}" stroke-width="0.12"/>`,
      badge: E(7.6, 11.45, 0.38, 0.38, c, ` stroke="${LINE}" stroke-width="0.15"`),
      ribbon: stroke('M7.3 11.1 L7.9 12.3 M7.9 11.1 L7.3 12.3', c, 0.3),
      brooch: E(7.55, 11.4, 0.5, 0.5, c, ` stroke="${LINE}" stroke-width="0.18"`) + E(7.4, 11.25, 0.15, 0.15, '#fff', NONE),
    }[look.pin] ?? '';
  }
  const scale = w === 1 ? '' : ` transform="translate(${(6 * (1 - w)).toFixed(2)} 0) scale(${w} 1)"`;
  // 'custom' = 그 사람만의 시그니처 동작: look.custom 에 손으로 그린 팔·소품·애니메이션 (클래스는 인물 id 로 시작)
  const arms = front && gesture === 'custom' && look.custom ? look.custom : front && gesture && gesture !== 'dance' ? gestureArms(gesture, armC, skin, restL, restR) : '';
  // [몸통, 제스처 팔] 로 나눠 돌려준다: 손이 얼굴에 닿는 동작은 팔만 머리 위에 그려야 옷 장식이 안 가려진다
  return [`<g${scale}>` + G(s) + G(deco) + '</g>', arms && `<g${scale}>${arms}</g>`];
}

// 제스처: 평소 자세(gsr)와 특유의 동작(gsa)을 번갈아 보인다. 클래스 정의는 모든 인물이 같아야 한다 (한 문서에 섞여 들어감)
const GESTURE_CSS = '<style>.gsr{animation:gs-rest 7s steps(1) infinite}.gsa{opacity:0;animation:gs-act 7s steps(1) infinite}@keyframes gs-rest{0%,55%{opacity:1}56%,100%{opacity:0}}@keyframes gs-act{0%,55%{opacity:0}56%,100%{opacity:1}}.gsm{animation:gs-wag .7s ease-in-out infinite alternate;transform-box:view-box;transform-origin:8.6px 11.4px}@keyframes gs-wag{from{transform:rotate(-9deg)}to{transform:rotate(9deg)}}.gsp{animation:gs-pump .5s ease-in-out infinite alternate}@keyframes gs-pump{to{transform:translateY(-0.9px)}}</style>';

function gestureArms(kind, suit, skin, restL, restR) {
  const arm = (d, hx, hy, extra = '') => stroke(d, LINE, 1.95) + stroke(d, suit, 1.2) + E(hx, hy, 0.75, 0.75, skin, ` stroke="${LINE}" stroke-width="0.3"`) + extra;
  const finger = (d) => stroke(d, LINE, 0.75) + stroke(d, skin, 0.4);
  const R = (d, x, y, extra) => arm(d, x, y, extra);
  // [왼팔(null = 평소), 오른팔, 오른팔 움직임]
  const [l, r, move = ''] = {
    wave: [null, R('M8.3 11.2 Q11 11 11.3 8.6', 11.4, 8), 'gsm'],
    thumbsup: [null, R('M8.3 11.4 Q10.2 13 10.6 11.4', 10.7, 11, finger('M10.7 10.6 L10.7 9.5')), 'gsp'],
    fist: [null, R('M8.3 11.2 Q11.4 11 11 8', 11, 7.4), 'gsp'],
    victory: [null, R('M8.3 11.4 Q10.8 12 10.9 10.2', 10.9, 9.8, finger('M10.6 9.5 L10.1 8.2 M11.2 9.5 L11.7 8.2'))],
    salute: [null, R('M8.3 11.2 Q12.4 9.6 10.2 5.6', 9.8, 5.3)],
    point: [null, R('M8.3 11.4 Q10 12 11.2 11.2', 11.4, 11, finger('M11.7 10.9 L12.6 10.4'))],
    adjustglasses: [null, R('M8.3 11.4 Q11.4 11.4 9.8 8', 9.6, 7.5)],
    speak: [null, R('M8.3 11.4 Q10.6 13.2 10 11.6', 9.9, 11.4), 'gsp'],
    handonheart: [null, R('M8.3 11.2 Q10 13.4 6.6 12.2', 6.3, 12.1)],
    openhands: [arm('M3.7 11.2 Q2 13.4 0.9 11.8', 0.8, 11.6), R('M8.3 11.2 Q10 13.4 11.1 11.8', 11.2, 11.6)],
    namaste: [arm('M3.7 11.2 Q2.6 13.6 5.5 12.4', 5.6, 12.2), R('M8.3 11.2 Q9.4 13.6 6.5 12.4', 6.4, 12.2)],
    clasp: [arm('M3.6 11.2 Q2.8 13.8 5.4 13.9', 5.6, 13.9), R('M8.4 11.2 Q9.2 13.8 6.6 13.9', 6.4, 13.9)],
    armscrossed: [arm('M3.7 11.2 Q2.4 13.4 7.8 12.3', 8, 12.2), R('M8.3 11.2 Q9.6 14 4.2 13', 4, 13)],
    heart: [arm('M3.7 11.2 Q1.8 13 5 12', 5.3, 11.9), R('M8.3 11.2 Q10.2 13 7 12', 6.7, 11.9, P('M6 12.9 C3.8 11.4 4.6 9.8 6 10.8 C7.4 9.8 8.2 11.4 6 12.9 Z', '#e8565f', ` stroke="${LINE}" stroke-width="0.25"`))],
    sing: [null, R('M8.3 11.4 Q10.4 12.2 8 10.6', 7.8, 10.4, `<path d="M7.7 10.3 L6.9 9.5" stroke="${LINE}" stroke-width="0.8" stroke-linecap="round"/>` + E(6.7, 9.3, 0.6, 0.6, '#3a3533', ` stroke="#c9ced6" stroke-width="0.2"`))],
    trophy: [null, R('M8.3 11.2 Q11.2 11 11 9', 11, 8.6, P('M9.6 5.6 L11.8 5.6 Q11.7 7.6 10.7 7.8 Q9.7 7.6 9.6 5.6 Z M10.1 8.2 L11.3 8.2 L11.1 7.7 L10.3 7.7 Z', '#f2c641', ` stroke="${LINE}" stroke-width="0.25"`)), 'gsp'],
    kick: [null, null],
    dance: [null, null],
    bow: [null, null],
    nod: [null, null],
  }[kind] ?? [null, null];
  if (!l && !r) return G(restL + restR);
  const act = (l ?? restL) + (move ? `<g class="${move}">${r}</g>` : r);
  return `<g class="gsr">${G(restL + restR)}</g><g class="gsa">${G(act)}</g>`;
}

const person = (look, view, gesture) => {
  const h = head(look, view);
  const over = look.overlay?.[view] ? `<g stroke-linejoin="round" stroke-linecap="round">${look.overlay[view]}</g>` : '';
  const g = view === 'front' ? gesture : undefined;
  let top = h.head + headwear(look, view) + over;
  let [torso, gestureArm] = body(look, view, g);
  if (g === 'kick') torso += '<style>.gs-ball{animation:gs-ball 1.1s ease-in-out infinite alternate}@keyframes gs-ball{from{transform:translateY(0)}to{transform:translateY(-4.5px)}}</style><g class="gs-ball">' + `<circle cx="10.2" cy="15.8" r="1.3" fill="#fff" stroke="${LINE}" stroke-width="0.35"/><path d="M10.2 15.2 l0.55 0.4 -0.2 0.65 h-0.7 l-0.2 -0.65 Z" fill="#3a3533"/>` + '</g>';
  if (g === 'dance') {
    // 춤: 온몸이 박자에 맞춰 통통 뛰며 좌우로, 두 팔을 번갈아 든다
    const arm = (d, x, y, cls) => `<g class="${cls}">${stroke(d, LINE, 1.95)}${stroke(d, look.suit ?? '#3f4a5a', 1.2)}${E(x, y, 0.75, 0.75, look.skin, ` stroke="${LINE}" stroke-width="0.3"`)}</g>`;
    const css = '<style>.gs-dance{animation:gs-dance 1.2s ease-in-out infinite;transform-box:view-box;transform-origin:6px 17px}@keyframes gs-dance{0%,100%{transform:rotate(-6deg)}25%{transform:translateY(-1px)}50%{transform:rotate(6deg)}75%{transform:translateY(-1px)}}.gs-l{animation:gs-on 1.2s steps(1) infinite}.gs-r{animation:gs-on 1.2s steps(1) -0.6s infinite}.gs-dl{animation:gs-on 1.2s steps(1) -0.6s infinite}.gs-dr{animation:gs-on 1.2s steps(1) infinite}@keyframes gs-on{0%,50%{opacity:1}51%,100%{opacity:0}}</style>';
    const [bare] = body(look, view, 'dance');
    const arms = arm('M3.7 11.2 Q0.9 10.6 0.8 8.2', 0.8, 7.8, 'gs-l') + arm('M3.7 11.2 Q2 13.2 1.6 14', 1.5, 14.2, 'gs-dl') + arm('M8.3 11.2 Q11.1 10.6 11.2 8.2', 11.2, 7.8, 'gs-r') + arm('M8.3 11.2 Q10 13.2 10.4 14', 10.5, 14.2, 'gs-dr');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 18">${css}<g class="gs-dance">${h.under}${bare}${top}${arms}</g></svg>\n`;
  }
  if (g === 'bow' || g === 'nod') {
    const move = `<style>.gs-${g}{animation:gs-${g} 6s ease-in-out infinite}@keyframes gs-${g}{0%,60%,100%{transform:none}${g === 'bow' ? '72%,86%{transform:translateY(1.7px)}' : '66%,78%{transform:translateY(0.7px)}72%{transform:none}'}}</style>`;
    top = `${move}<g class="gs-${g}">${top}</g>`;
  }
  // 손이 얼굴에 닿는 동작은 머리 위에 그려야 보인다
  const handsOverHead = ['wave', 'fist', 'salute', 'victory', 'adjustglasses', 'sing', 'trophy', 'custom'].includes(g);
  const all = h.under + torso + (handsOverHead || look.head === 'ghutra' ? top + gestureArm : gestureArm + top);
  // 온몸 동작(점프·회전): look.bodyClass 를 주면 인물 전체를 그 클래스로 감싼다. 애니메이션은 look.custom 의 <style> 에 (선택자는 그 클래스만)
  const whole = g === 'custom' && look.bodyClass ? `<g class="${look.bodyClass}">${all}</g>` : all;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 18">${g ? GESTURE_CSS : ''}${whole}</svg>\n`;
};

const ENTITY = JSON.stringify({
  foot: [0.5, 1],
  views: { front: { svg: 'front.svg' }, left: { svg: 'left.svg' }, right: { mirror: 'left' }, back: { svg: 'back.svg' } },
  parts: [{ use: 'parts/shadow.svg', at: [6, 17.6], scale: 0.75, under: true }],
}, null, 2) + '\n';

const ICON = { head: '👑', pm: '🎖️', minister: '💼', staff: '📋', music: '🎤', sports: '🏅', actor: '🎬' };
// gov = 정부 청사, stars = 공연장·경기장 (파일 형식은 같다)
const KINDS = { gov: { prefix: 'gov-', emoji: '🏛️' }, stars: { prefix: 'star-', emoji: '🎪' } };
const sources = () => Object.keys(KINDS).filter((k) => existsSync(`${D}/${k}`)).flatMap((k) => readdirSync(`${D}/${k}`).filter((f) => f.endsWith('.json')).map((f) => ({ kind: k, name: f.slice(0, -5) })));
const LANG = ['ko', 'en', 'zh'];

/** entities.json 은 손으로 정리된 큰 파일이라 통째로 다시 쓰지 않고 필요한 줄만 끼워 넣는다 */
function index(entries) {
  let text = readFileSync(`${D}/entities.json`, 'utf8');
  const have = new Map(JSON.parse(text).entities.map((e) => [e.id, e]));
  const add = [];
  for (const e of entries) {
    const old = have.get(e.id);
    if (!old) add.push(e);
    else if (e.desc && JSON.stringify(e.desc) !== JSON.stringify(old.desc)) {
      // 사람 설명은 gov/stars JSON 이 원본 — 고치면 도감에도 따라간다
      const i = text.indexOf(`"id": "${e.id}",`);
      const desc = JSON.stringify(e.desc, null, 2).replace(/\n/g, '\n      ');
      text = text.slice(0, i) + text.slice(i).replace(/"desc": \{(?:\s*"\w+": "(?:[^"\\]|\\.)*",?)*\s*\}/, () => `"desc": ${desc}`);
    } else if (e.enter && !old.enter) text = text.replace(`"id": "${e.id}",`, () => `"id": "${e.id}",\n      "enter": "${e.enter}",`);
  }
  if (add.length) {
    const at = text.lastIndexOf('\n  ]');
    const body = add.map((e) => JSON.stringify(e, null, 2).replace(/^/gm, '    ')).join(',\n');
    text = text.slice(0, at) + ',\n' + body + text.slice(at);
  }
  JSON.parse(text);
  writeFileSync(`${D}/entities.json`, text);
}

/** 도시 지도에 관저를 세운다 (이름표는 enter 가 있는 개체라 엔진이 붙인다) */
function place(gov) {
  const r = gov.residence;
  const [country, city] = r.city.id.split('/');
  const file = `${D}/worlds/earth/${country}/${city}/sector.json`;
  const sector = read(`${D}/worlds.json`).worlds.find((w) => w.id === 'earth').sectors.find((s) => s.id === r.city.id);
  if (!sector || !existsSync(file)) return console.warn(`(도시 지도 없음) ${r.city.id}: 먼저 build-city.py 로 만들고 worlds.json 에 등록`);
  let text = readFileSync(file, 'utf8');
  if (text.includes(`"${r.id}"`)) return;
  const json = JSON.parse(text);
  const [[w, s], [e, n]] = sector.bounds;
  const [W, H] = json.local.size;
  const at = [Math.round(((r.lon - w) / (e - w)) * W), Math.round(((n - r.lat) / (n - s)) * H)];
  // shortcut: 지도 범위 살짝 밖(카이로 헬리오폴리스 대통령궁)은 가장자리 안쪽에 세운다. 정확히 하려면 그 도시 bounds 를 넓힌다
  const clamped = [Math.min(W - 70, Math.max(70, at[0])), Math.min(H - 70, Math.max(70, at[1]))];
  if (clamped[0] !== at[0] || clamped[1] !== at[1]) console.warn(`(가장자리로 당김) ${r.id} ${at} → ${clamped}`);
  at.splice(0, 2, ...clamped);
  text = text.replace(/"placements"\s*:\s*\[/, (m) => `${m}\n    {"use": "${r.id}", "at": [${at}], "scale": 1.1}${json.placements.length ? ',' : ''}`);
  JSON.parse(text);
  writeFileSync(file, text);
}

/** spot 이 있는 스타는 그 도시 지도에 내보낸다: near(랜드마크 이름 일부 또는 "x,y") 근처, 없으면 원래 사람들이 걷는 길 */
function scatter(all) {
  const earth = read(`${D}/worlds.json`).worlds.find((w) => w.id === 'earth').sectors;
  for (const s of earth) {
    const file = `${D}/worlds/earth/${s.id}/sector.json`;
    if (!existsSync(file)) continue;
    const before = readFileSync(file, 'utf8');
    let text = before.replace(/\n\s*\{"use": "[^"]*\/people\/star-[^\n]*\},?(?=\n)/g, '').replace(/,(\s*\n\s*\])/g, '$1');
    const here = all.filter((o) => o.spot.city === s.id);
    if (here.length) {
      const json = JSON.parse(text);
      const walkers = json.placements.filter((p) => p.area && p.use.includes('/people/'));
      let paths = [...new Map(walkers.map((p) => [String(p.area), p.area])).values()];
      // 걷는 사람이 없는 지도는 랜드마크 발치를 길로 쓴다
      if (!paths.length) paths = json.placements.filter((p) => p.use.includes('/landmark/') && typeof p.at?.[0] === 'number').map((p) => [p.at[0] - 30, p.at[1] + 24, 60, 16]);
      if (!paths.length) throw new Error(`${s.id}: 사람을 세울 곳 없음`);
      const scale = walkers[0]?.scale ?? 1;
      const lines = here.map((o, i) => {
        const { near } = o.spot;
        let at = near?.match(/^\d+,\d+$/) ? near.split(',').map(Number) : undefined;
        if (near && !at) {
          const mark = json.placements.find((p) => p.use.includes(near) && typeof p.at?.[0] === 'number');
          if (!mark) throw new Error(`${o.id}: ${s.id} 에 ${near} 없음`);
          at = [mark.at[0] + 14, mark.at[1] + 26];
        }
        if (!at) {
          const [x, y, w, h] = paths[(i * 3 + 1) % paths.length];
          at = [x + Math.round(w * (((i * 37) % 100) / 100)), y + Math.round(h / 2)];
        }
        return `    ${JSON.stringify({ use: o.use, count: 1, area: [at[0] - 14, at[1] - 7, 28, 14], scale, behavior: { type: 'wander', speed: 5, pause: [4, 12] } })}`.replace('{"use":', '{"use": ');
      });
      text = text.replace(/"placements"\s*:\s*\[/, (m) => `${m}\n${lines.join(',\n')}${json.placements.length ? ',' : ''}`);
    }
    JSON.parse(text);
    if (text !== before) writeFileSync(file, text);
  }
}

/** 실내: 수장은 가운데 서 있고, 나머지는 자기 자리 근처를 걸어 다닌다 */
function interior(gov, kind) {
  const dir = `${D}/${gov.residence.interior ? 'interiors/' + gov.residence.interior : 'interiors/gov-' + gov.country}`;
  const lead = gov.officials.filter((o) => o.tier === 'head' || o.tier === 'pm').slice(0, 4); // 더 많으면 이름표가 겹친다
  const rest = gov.officials.filter((o) => !lead.includes(o));
  const use = (o) => `${gov.country}/people/${KINDS[kind].prefix}${o.id}`;
  const placements = [];
  const labels = [];
  if (kind === 'stars') {
    // 무대: spot(바깥 도시)이 없는 사람만 여기서 앞을 보고 공연, 발밑에 이름표
    const here = gov.officials.filter((o) => !o.spot);
    here.forEach((o, i) => {
      const x = Math.round(480 + (i - (here.length - 1) / 2) * 230);
      const y = 350 + (i % 2) * 70;
      placements.push({ use: use(o), at: [x, y], scale: 4.2 });
      labels.push({ text: o.name, at: [x, y + 20], size: 11, info: { emoji: ICON[o.tier] ?? '⭐', kind: '지명', title: o.name, desc: o.desc } });
    });
  }
  if (kind === 'gov') lead.forEach((o, i) => {
    const x = Math.round(480 + (i - (lead.length - 1) / 2) * Math.min(150, 700 / Math.max(1, lead.length - 1)));
    const y = 300 + [26, -18, 4, -30][i % 4]; // 일렬 차렷이 되지 않게
    placements.push({ use: use(o), at: [x, y], scale: 4.6 });
    labels.push({ text: o.role, at: [x, y + 22], size: 12, info: { emoji: ICON[o.tier], kind: '지명', title: o.name, desc: o.desc } });
  });
  const cols = Math.min(6, Math.ceil(rest.length / 2)) || 1;
  const rows = Math.ceil(rest.length / cols);
  if (kind === 'gov') rest.forEach((o, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, rest.length - row * cols);
    // 줄·칸을 흩뜨린다 (i 로 정해 다시 만들어도 같은 자리)
    const x = Math.round(480 + ((i % cols) - (inRow - 1) / 2) * 138 + ((i * 53) % 71) - 35 + (row % 2) * 40);
    const y = Math.round((rows > 1 ? 390 + row * (170 / (rows - 1)) : 450) + ((i * 37) % 61) - 30);
    placements.push({ use: use(o), count: 1, area: [x - 70, y - 30, 140, 50], scale: 4, behavior: { type: 'wander', speed: 8, pause: [3, 9] } });
  });
  const extra = existsSync(`${dir}/labels.json`) ? read(`${dir}/labels.json`) : [];
  for (const l of extra) labels.push({ text: l.text, at: l.at, size: 11, info: { emoji: l.emoji || '🏛️', kind: '지명', title: l.text, desc: l.desc } });
  put(`${dir}/sector.json`, JSON.stringify({ local: { size: [960, 600], ground: 'ground.svg' }, placements, labels }, null, 2) + '\n');
}

/** 태양계 책의 '인물' 칸: 나라별 대통령·총리 (한국 먼저, 나머지는 가나다) */
function intro() {
  const govs = readdirSync(`${D}/gov`).map((f) => read(`${D}/gov/${f}`));
  const file = `${D}/worlds.json`;
  let text = readFileSync(file, 'utf8');
  const index = JSON.parse(text);
  const sectors = index.worlds.find((w) => w.id === 'earth').sectors;
  const dex = new Map(read(`${D}/entities.json`).entities.map((e) => [e.id, e]));
  const flag = (cc) => String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0)));
  const region = Object.fromEntries(LANG.map((l) => [l, new Intl.DisplayNames([l], { type: 'region' })]));
  govs.sort((a, b) => (b.cc === 'KR') - (a.cc === 'KR') || region.ko.of(a.cc).localeCompare(region.ko.of(b.cc), 'ko'));
  const people = govs.filter((g) => sectors.some((s) => s.id === g.residence.city.id)).map((g) => ({
    book: Object.fromEntries(LANG.map((l) => [l, `${flag(g.cc)} ${region[l].of(g.cc)}`])),
    list: g.officials.filter((o) => o.tier === 'head' || o.tier === 'pm').slice(0, 4)
      .map((o) => ({ use: `${g.country}/people/gov-${o.id}`, world: 'earth' })).filter((p) => dex.has(p.use)),
  }));
  for (const { kind, name } of sources().filter((s) => s.kind === 'stars')) {
    const g = read(`${D}/${kind}/${name}.json`);
    const list = g.officials.map((o) => ({ use: `${g.country}/people/star-${o.id}`, world: 'earth' })).filter((p) => dex.has(p.use));
    if (list.length) people.push({ book: g.group, list });
  }
  // worlds.json 은 큰 파일이라 solar 묶음 부분만 갈아 끼운다
  const start = text.indexOf('{', text.indexOf('"solar":'));
  let end = start;
  for (let depth = 0, str = false; end < text.length; end++) {
    const c = text[end];
    if (str) { if (c === '\\') end++; else if (c === '"') str = false; }
    else if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) break;
  }
  const solar = { ...index.systems.solar, people };
  text = text.slice(0, start) + JSON.stringify(solar, null, 2).replace(/\n/g, '\n    ') + text.slice(end + 1);
  JSON.parse(text);
  writeFileSync(file, text);
}

const only = process.argv.slice(2);
for (const { kind, name: c } of sources().filter((s) => !only.length || only.includes(s.name))) {
  const gov = read(`${D}/${kind}/${c}.json`);
  const room = gov.residence.interior ?? `gov-${c}`;
  const r = gov.residence;
  const problems = [];
  if (!existsSync(`${D}/entities/${r.id}`)) problems.push('관저 그림');
  if (!existsSync(`${D}/interiors/${room}/ground.svg`)) problems.push('실내 바닥');
  for (const o of gov.officials) for (const k of ['name', 'role', 'desc']) if (LANG.some((l) => !o[k]?.[l])) problems.push(`${o.id}.${k}`);
  if (problems.length) { console.warn(`(건너뜀) ${c}: ${problems.join(', ')}`); continue; }
  const entries = [{ id: r.id, enter: `interiors/${room}`, name: r.name, emoji: KINDS[kind].emoji, kind: '랜드마크', desc: r.desc }];
  for (const o of gov.officials) {
    const id = `${gov.country}/people/${KINDS[kind].prefix}${o.id}`;
    put(`${D}/entities/${id}/entity.json`, ENTITY);
    for (const v of ['front', 'left', 'back']) put(`${D}/entities/${id}/${v}.svg`, person(o.look, v, o.signature?.gesture));
    const name = Object.fromEntries(LANG.map((l) => [l, `${o.name[l]} (${o.role[l]})`]));
    const t = o.signature?.trait;
    const desc = Object.fromEntries(LANG.map((l) => [l, t?.[l] ? `${o.desc[l]} ${t[l]}` : o.desc[l]]));
    entries.push({ id, name, emoji: ICON[o.tier] ?? '💼', kind: '사람', desc });
  }
  index(entries);
  interior(gov, kind);
  place(gov);
  console.log(`✓ ${c}: ${gov.officials.length}명`);
}
scatter(sources().flatMap(({ kind, name }) => {
  const g = read(`${D}/${kind}/${name}.json`);
  return g.officials.filter((o) => o.spot).map((o) => ({ ...o, use: `${g.country}/people/${KINDS[kind].prefix}${o.id}` }));
}));
intro();
