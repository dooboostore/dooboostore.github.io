// 실시간 지하철 (지금은 서울만): sector 에 "metro": "metro.json" 이 있으면 그 지역에서 🚇 로 들어간다.
//  - 노선도(역·선·열차 칸 좌표)는 tools/build-metro.py 로 미리 만든 정적 파일 (서울교통공사 안내 화면의 CSS 좌표)
//  - 열차는 그 안내 화면이 5초마다 부르는 traininfoUserMap.do (POST line=1..8) 의 HTML 을 받아 DOMParser 로 읽는다.
//    공식 공개 API 가 아니라 화면 내부 호출이다 → 그쪽이 바뀌면 깨질 수 있다 (실패하면 조용히 안내만).
//    그 서버는 CORS 를 열어 주지 않아 우리 CORS 프록시(Cloudflare Worker)를 거친다. 키 없음.
import { SVGNS, Win } from './entity';

export const PROXY = 'https://sparkling-dew-b13c.visualkhh.workers.dev/?url=';
const CACHE_KEY = 'world.metro';
const TTL = 15000; // 같은 노선을 15초 안에 다시 열면 받은 것 그대로

export type MetroLine = { id: string; color: string; stations: [string, string, number, number][]; edges: [number, number][] };
export type MetroData = { source: { page: string; url: string }; lines: MetroLine[]; trains: Record<string, [number, number, number]> };
// 열차 하나: 번호 · 지금 역 · 상태(도착/출발/접근/이동…) · 행선(…행 / 내선순환) · 화면 좌표 · 진행 각도(0=→ 90=↑)
export type Train = { no: string; station: string; state: string; dest: string; title: string; x: number; y: number; a: number };

// "2432열차  홍대입구 출발 내선순환" → 번호·역·상태·행선
const parseTitle = (title: string) => {
  const s = title.replace(/\s+/g, ' ').trim();
  const m = s.match(/^(\S+?)열차 (.+) (도착|출발|접근|이동|진입|정차) (.+)$/);
  return m ? { no: m[1], station: m[2], state: m[3], dest: m[4] } : { no: s.split(' ')[0], station: '', state: '', dest: '' };
};

// 공식 좌표·각도는 0/90/180/270 뿐이라 비스듬한 선에서 열차가 가로·세로로 선다 → 가장 가까운 선 구간에 붙여 그 방향으로 돌린다.
// 앞뒤는 공식 각도와 같은 쪽, 자리는 진행 방향 오른쪽으로 조금 비켜(상·하행이 선 양쪽에) — 공식 화면과 같은 규칙
const SIDE = 13.5; // 선 반폭(5) + 열차 반폭(4.8) + 숨 쉴 틈
export const onLine = (line: MetroLine, [x, y, a]: [number, number, number]) => {
  const s = line.stations;
  let best = { d: Infinity, px: x, py: y, dx: 1, dy: 0 };
  for (const [i, j] of line.edges) {
    const [ax, ay] = [s[i][2], s[i][3]], [bx, by] = [s[j][2], s[j][3]];
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
    const px = ax + t * (bx - ax), py = ay + t * (by - ay);
    const d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { d, px, py, dx: (bx - ax) / Math.sqrt(L2), dy: (by - ay) / Math.sqrt(L2) };
  }
  const hx = Math.cos((a * Math.PI) / 180), hy = -Math.sin((a * Math.PI) / 180); // 공식 진행 방향 (화면 y 는 아래가 +)
  const k = best.dx * hx + best.dy * hy < 0 ? -1 : 1;
  const dx = best.dx * k, dy = best.dy * k;
  return { x: best.px - dy * SIDE, y: best.py + dx * SIDE, a: (Math.atan2(-dy, dx) * 180) / Math.PI };
};

// 받은 HTML → 열차 목록. 열차 칸 class(T{역코드}_.._v2) 로 공식 화면 좌표를 찾고, 없으면 그 역 점에 둔다
export const parseTrains = (w: Win, html: string, data: MetroData, line: MetroLine): Train[] => {
  const doc = new w.DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('div[class^="T"][title]')].flatMap((el) => {
    const cls = el.className.split(/\s+/)[0];
    const title = el.getAttribute('title') ?? '';
    const p = parseTitle(title);
    let at = data.trains[cls];
    if (!at) {
      const code = cls.match(/^T([0-9A-Z]+?)_/)?.[1];
      const st = line.stations.find((s) => s[0] === code) ?? line.stations.find((s) => s[1].startsWith(p.station));
      if (!st) return [];
      at = [st[2], st[3], 0];
    }
    return [{ ...p, title: title.replace(/\s+/g, ' ').trim(), ...onLine(line, at) }];
  });
};

const readCache = (w: Win, line: string): Train[] | undefined => {
  try {
    const c = JSON.parse(w.localStorage.getItem(CACHE_KEY) ?? 'null');
    return c?.line === line && Date.now() - c.at < TTL ? c.trains : undefined;
  } catch {
    return undefined;
  }
};

export const fetchTrains = async (w: Win, data: MetroData, line: MetroLine): Promise<Train[]> => {
  const hit = readCache(w, line.id);
  if (hit) return hit;
  const r = await w.fetch(PROXY + encodeURIComponent(data.source.url), {
    method: 'POST',
    body: new w.URLSearchParams({ line: line.id, isCb: 'N' }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  const trains = parseTrains(w, await r.text(), data, line);
  try {
    w.localStorage.setItem(CACHE_KEY, JSON.stringify({ line: line.id, at: Date.now(), trains }));
  } catch {
    /* 저장 못 해도 그만 */
  }
  return trains;
};

// 노선도 그리기: 둥근 선 + 흰 역 점 + 이름. 열차는 따로 (drawTrains) — 같은 번호는 자리만 옮겨 스르륵 움직인다
export type LineBox = { bw: number; bh: number; k: number }; // 노선도 원래 크기 · 처음 배율
// 줌 z: 처음 배율의 몇 배
export const sizeLine = (svg: SVGSVGElement, b: LineBox, z: number) => {
  svg.setAttribute('width', String(Math.round(b.bw * b.k * z)));
  svg.setAttribute('height', String(Math.round(b.bh * b.k * z)));
};

export const drawLine = (svg: SVGSVGElement, line: MetroLine, scaleMin: number, boxW: number): LineBox => {
  const s = line.stations;
  const xs = s.map((it) => it[2]), ys = s.map((it) => it[3]);
  const pad = 80; // 오른쪽 옆·비스듬한 이름이 잘리지 않게
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const bw = Math.max(...xs) - x0 + pad, bh = Math.max(...ys) - y0 + pad;
  const k = Math.max(scaleMin, Math.min(1.4, boxW / bw)); // 화면에 맞추되 너무 작아지면 스크롤
  svg.setAttribute('viewBox', `${x0} ${y0} ${bw} ${bh}`);
  sizeLine(svg, { bw, bh, k }, 1);
  svg.style.setProperty('--line', line.color);
  const seg = line.edges.map(([i, j]) => `M${s[i][2]} ${s[i][3]}L${s[j][2]} ${s[j][3]}`).join('');
  const name = (st: (typeof s)[number], i: number) => {
    // 세로로 이어진 역: 오른쪽 옆(열차 자리 바깥)에 가로로. 가로(또는 비스듬히)로 이어진 역: 역 위에서 비스듬히 눕혀서 — 역 간격(약 38)이 좁아 가로로 쓰면 이웃 이름과 겹친다
    const nb = line.edges.filter(([a, b]) => a === i || b === i).map(([a, b]) => s[a === i ? b : a]);
    const vertical = nb.length > 0 && nb.every((o) => Math.abs(o[3] - st[3]) > Math.abs(o[2] - st[2]));
    return vertical
      ? `<text x="${st[2] + 25}" y="${st[3] + 3.5}" text-anchor="start">${st[1]}</text>`
      : `<text x="${st[2] + 8}" y="${st[3] - 22}" text-anchor="start" transform="rotate(-40 ${st[2] + 8} ${st[3] - 22})">${st[1]}</text>`;
  };
  svg.innerHTML =
    `<path class="m-case" d="${seg}"/><path class="m-line" d="${seg}"/><path class="m-shine" d="${seg}"/>` +
    s.map((st, i) => `<g class="m-st" data-i="${i}"><circle cx="${st[2]}" cy="${st[3]}" r="5"/>${name(st, i)}</g>`).join('') +
    `<g class="m-trains"></g>`;
  return { bw, bh, k };
};

// 위에서 본 작은 열차 (앞이 → 쪽): 뒤는 각진 꼬리 + 빨간 후미등, 앞은 총알 머리 + 진한 앞유리 + 노란 전조등 → 어느 쪽으로 가는지 한눈에
const TRAIN =
  `<path class="m-tb" d="M-10 -3.4 Q-10 -4.8 -8.6 -4.8 L3.6 -4.8 Q11 -4.8 11.6 0 Q11 4.8 3.6 4.8 L-8.6 4.8 Q-10 4.8 -10 3.4 Z"/>` +
  `<rect x="-7.6" y="-2.3" width="9" height="4.6" rx="2.1" fill="#fff" opacity="0.92"/>` +
  `<path d="M4.4 -3.4 Q9.2 -3 9.6 0 Q9.2 3 4.4 3.4 Z" fill="#35506b"/>` +
  `<circle cx="10.6" cy="0" r="1.2" fill="#ffe27a" stroke="#5b4636" stroke-width="0.5"/>` +
  `<rect x="-10.4" y="-3.6" width="1.4" height="1.6" rx="0.5" fill="#e8584a"/><rect x="-10.4" y="2" width="1.4" height="1.6" rx="0.5" fill="#e8584a"/>`;

export const drawTrains = (w: Win, svg: SVGSVGElement, trains: Train[]) => {
  const g = svg.querySelector<SVGGElement>('.m-trains');
  if (!g) return;
  const old = new Map([...g.querySelectorAll<SVGGElement>('.m-tr')].map((el) => [el.dataset.no!, el] as const));
  for (const tr of trains) {
    let el = old.get(tr.no);
    old.delete(tr.no);
    const prevA = Number(el?.dataset.a ?? tr.a);
    const a = prevA + ((((-tr.a - prevA) % 360) + 540) % 360) - 180; // SVG 는 시계 방향이 + → -각도. 한 바퀴 돌지 않게 가까운 쪽으로
    if (!el) {
      el = w.document.createElementNS(SVGNS, 'g');
      el.setAttribute('class', 'm-tr new');
      el.dataset.no = tr.no;
      el.innerHTML = `<g class="m-tb-wrap">${TRAIN}</g>`;
      g.appendChild(el);
      w.requestAnimationFrame(() => el!.classList.remove('new'));
    }
    el.dataset.a = String(a);
    el.dataset.title = tr.title;
    el.style.transform = `translate(${tr.x}px, ${tr.y}px)`;
    (el.firstElementChild as SVGGElement).style.transform = `rotate(${a}deg)`;
  }
  old.forEach((el) => {
    el.classList.add('new'); // 사라질 때도 스르륵
    w.setTimeout(() => el.remove(), 800);
  });
};
