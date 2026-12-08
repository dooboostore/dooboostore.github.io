// 달·화성·행성 지형(features.json) 생성 (1회성). 실제 위치·크기(공식 경위도, 동경+)를 원·선으로 근사하고, 작은 크레이터는 시드 고정 난수로 채운다.
// 사용(레포 루트): node apps/center/src/pages/world/tools/build-bodies.mjs
// features: { name, kind, circle: [lon, lat, 반지름°] } | { name, kind, line: [[lon,lat]...], width: ° }
//   drift: 경도 방향으로 흐르는 빠르기(°/초, 동쪽 +) — 목성 띠 소용돌이·금성 구름·해왕성 구름처럼 자전과 따로 흐르는 것
//   desc: 누르면 도감 설명
// 그리는 순서 = 배열 순서 (뒤가 위)
import { writeFileSync } from 'node:fs';

const R = { moon: 1737.4, mars: 3389.5, mercury: 2439.7, pluto: 1188.3, arrakis: 6100 }; // 아라키스: 원작 설정상 지구와 비슷한 크기
const deg = (body, diameterKm) => +((diameterKm / 2 / R[body]) * (180 / Math.PI)).toFixed(2);
const N = (ko, en, zh) => ({ ko, en, zh });
const c = (body, name, kind, lon, lat, dKm, extra) => ({ name, kind, circle: [lon, lat, Math.max(0.5, deg(body, dKm))], ...extra });
const C = (name, kind, lon, lat, r, extra) => ({ name, kind, circle: [+lon.toFixed(2), +lat.toFixed(2), r], ...extra });
const L = (name, kind, line, width, extra) => ({ name, kind, line: line.map(([a, b]) => [+a.toFixed(2), +b.toFixed(2)]), width, ...extra });
const wrapLon = (l) => ((((l + 180) % 360) + 360) % 360) - 180;

// 시드 고정 난수 (mulberry32) — 다시 돌려도 같은 크레이터
const rng = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// 크레이터: 그늘 원 + 빛 받은 안쪽(왼쪽 위로 비켜 밝게) — 2톤 명암으로 움푹해 보이게. big 만 안쪽을 그린다
const craters = (body, n, seed, minKm, maxKm, kind = 'crater-s', avoid) => {
  const r = rng(seed);
  const out = [];
  for (let i = 0; out.length < n && i < n * 20; i++) {
    const lon = r() * 360 - 180;
    const lat = (Math.asin(r() * 2 - 1) * 180) / Math.PI; // 구면 균등
    const d = minKm + Math.pow(r(), 2.2) * (maxKm - minKm); // 작은 것이 많게
    if (avoid && avoid(lon, lat)) continue;
    const rr = Math.max(0.35, deg(body, d));
    out.push(C('', kind, lon, lat, rr));
    if (rr > 2.2) out.push(C('', kind + '-in', lon - rr * 0.12, lat + rr * 0.12, rr * 0.72));
  }
  return out;
};
// 광조: 한 점에서 사방으로 가늘어지는 밝은 빛줄기
const rays = (lon, lat, n, len, seed, width = 0.9, kind = 'ray') => {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + r() * 0.6) / n) * Math.PI * 2;
    const l = len * (0.55 + r() * 0.6);
    const k = Math.cos((lat * Math.PI) / 180) || 1;
    return L('', kind, [[lon, lat], [lon + (Math.sin(a) * l * 0.5) / k, lat + Math.cos(a) * l * 0.5], [lon + (Math.sin(a) * l) / k, lat + Math.cos(a) * l]], width * (0.4 + r() * 0.5));
  });
};
// 위도 띠 (한 바퀴). wave: 위도 물결 크기(°), waves: 한 바퀴 물결 수
const band = (kind, lat, width, { wave = 0, waves = 6, phase = 0, drift, step = wave ? 3 : 6, name = '', desc } = {}) => {
  const pts = [];
  for (let lon = -180; lon <= 180; lon += step) pts.push([lon, lat + wave * Math.sin(((lon + phase) * waves * Math.PI) / 180)]);
  return L(name, kind, pts, width, { ...(drift ? { drift } : {}), ...(desc ? { desc } : {}) });
};
// 타원 소용돌이(목성 대적점·흰 타원): 가로로 긴 캡슐 선을 겹겹이
const oval = (kind, lon, lat, w, h, extra) => L(extra?.name ?? '', kind, [[lon - w / 2, lat], [lon + w / 2, lat]], h, extra);
// 작은 원(축이 [plon, plat] 인 고리 위의 점들) — 천왕성처럼 누운 축의 위도 띠
const ringAround = (plon, plat, radius, step = 8) => {
  const rad = Math.PI / 180;
  const p = [Math.cos(plat * rad) * Math.cos(plon * rad), Math.cos(plat * rad) * Math.sin(plon * rad), Math.sin(plat * rad)];
  const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
  const u = norm(cross(p, ref)), v = cross(p, u);
  const pts = [];
  for (let t = 0; t <= 360; t += step) {
    const a = t * rad, cr = Math.cos(radius * rad), sr = Math.sin(radius * rad);
    const x = p.map((pi, i) => pi * cr + sr * (u[i] * Math.cos(a) + v[i] * Math.sin(a)));
    pts.push([Math.atan2(x[1], x[0]) / rad, Math.asin(Math.max(-1, Math.min(1, x[2]))) / rad]);
  }
  return pts;
};

// ───────── 달 ─────────
const moon = [
  c('moon', N('남극-에이트켄 분지', 'South Pole–Aitken Basin', '南极-艾特肯盆地'), 'basin', -169, -53, 2500, { desc: N('달 뒷면 남극의 거대한 충돌 분지예요. 지름 2,500 km, 태양계에서 가장 크고 오래된 분지 중 하나예요.', 'A giant impact basin at the far-side south pole, 2,500 km wide — one of the largest and oldest in the solar system.', '月球背面南极的巨大撞击盆地，直径2500公里，是太阳系最大最古老的盆地之一。') }),
  // 바다(마리아): 용암이 굳은 짙은 평원 — 폭풍의 대양은 원 셋으로 들쭉날쭉하게
  c('moon', N('폭풍의 대양', 'Oceanus Procellarum', '风暴洋'), 'mare', -57.4, 18.4, 1900, { desc: N('달 앞면 서쪽을 덮은 가장 큰 용암 평원이에요. 아폴로 12호가 내렸어요.', 'The largest lava plain, covering the western near side. Apollo 12 landed here.', '覆盖月球正面西部的最大熔岩平原，阿波罗12号在此着陆。') }),
  c('moon', '', 'mare', -50, -2, 1100),
  c('moon', '', 'mare', -70, 35, 900),
  c('moon', N('비의 바다', 'Mare Imbrium', '雨海'), 'mare', -15.6, 32.8, 1146, { desc: N('거대한 충돌로 생긴 둥근 바다예요. 사람 얼굴로 보면 오른쪽 눈이에요.', 'A round mare made by a giant impact — the "right eye" of the Man in the Moon.', '巨大撞击形成的圆形月海，是"月中人"的右眼。') }),
  c('moon', N('맑음의 바다', 'Mare Serenitatis', '澄海'), 'mare', 17.5, 28.0, 674),
  c('moon', N('고요의 바다', 'Mare Tranquillitatis', '静海'), 'mare', 31.4, 8.5, 873, { desc: N('1969년 아폴로 11호가 사람을 처음 달에 내려놓은 곳이에요.', 'Where Apollo 11 first landed humans on the Moon in 1969.', '1969年阿波罗11号首次载人登月的地方。') }),
  c('moon', N('위난의 바다', 'Mare Crisium', '危海'), 'mare', 59.1, 17.0, 556),
  c('moon', N('풍요의 바다', 'Mare Fecunditatis', '丰富海'), 'mare', 51.3, -7.8, 909),
  c('moon', N('감로주의 바다', 'Mare Nectaris', '酒海'), 'mare', 35.5, -15.2, 333),
  c('moon', N('구름의 바다', 'Mare Nubium', '云海'), 'mare', -16.6, -21.3, 715),
  c('moon', N('습기의 바다', 'Mare Humorum', '湿海'), 'mare', -38.6, -24.4, 389),
  c('moon', N('증기의 바다', 'Mare Vaporum', '汽海'), 'mare', 3.6, 13.3, 245),
  c('moon', N('알려진 바다', 'Mare Cognitum', '知海'), 'mare', -23.1, -10.0, 376),
  c('moon', N('모스크바의 바다', 'Mare Moscoviense', '莫斯科海'), 'mare', 147.9, 27.3, 277),
  L(N('추위의 바다', 'Mare Frigoris', '冷海'), 'mare-line', [[-40, 57], [-15, 57.5], [10, 56.5], [35, 57]], 7),
  // 바다 가장자리 더 짙은 띠 (용암이 두꺼운 곳)
  c('moon', '', 'mare-deep', -15.6, 32.8, 700),
  c('moon', '', 'mare-deep', 17.5, 28.0, 420),
  c('moon', '', 'mare-deep', 59.1, 17.0, 330),
  ...craters('moon', 150, 7, 25, 180, 'crater-s', (lon, lat) => Math.hypot(lon + 15, lat - 33) < 14 || Math.hypot(lon - 31, lat - 8) < 12),
  c('moon', N('클라비우스', 'Clavius', '克拉维斯'), 'crater', -14.1, -58.4, 225),
  c('moon', '', 'crater-in', -15.5, -57.4, 170),
  c('moon', N('프톨레마이오스', 'Ptolemaeus', '托勒密'), 'crater', -1.8, -9.2, 153),
  c('moon', N('랑그레누스', 'Langrenus', '朗格伦'), 'crater', 61, -8.9, 132),
  c('moon', N('페타비우스', 'Petavius', '佩塔维斯'), 'crater', 60.4, -25.3, 177),
  c('moon', N('테오필루스', 'Theophilus', '西奥菲勒斯'), 'crater', 26.4, -11.4, 98),
  c('moon', N('아리스토텔레스', 'Aristoteles', '亚里士多德'), 'crater', 17.4, 50.2, 88),
  c('moon', N('그리말디', 'Grimaldi', '格里马尔迪'), 'crater-dark', -68.3, -5.2, 172),
  c('moon', N('플라톤', 'Plato', '柏拉图'), 'crater-dark', -9.3, 51.6, 101),
  // 광조 크레이터: 코페르니쿠스·케플러·프로클루스·티코 — 밝은 빛줄기가 사방으로
  ...rays(-20.1, 9.6, 12, 16, 3, 0.9),
  c('moon', N('코페르니쿠스', 'Copernicus', '哥白尼'), 'crater-bright', -20.1, 9.6, 93, { desc: N('8억 년 전쯤 생긴 젊은 크레이터라 빛줄기(광조)가 아직 밝게 남아 있어요.', 'A young crater (~800 million years old), so its bright rays are still visible.', '大约8亿年前形成的年轻陨石坑，明亮的辐射纹仍清晰可见。') }),
  ...rays(-38.0, 8.1, 8, 9, 4, 0.6),
  c('moon', N('케플러', 'Kepler', '开普勒'), 'crater-bright', -38.0, 8.1, 31),
  ...rays(46.8, 16.1, 7, 8, 5, 0.6),
  c('moon', N('프로클루스', 'Proclus', '普罗克洛斯'), 'crater-bright', 46.8, 16.1, 28),
  c('moon', N('아리스타르코스', 'Aristarchus', '阿利斯塔克'), 'crater-bright', -47.4, 23.7, 40, { desc: N('달 앞면에서 가장 밝은 곳이에요. 맨눈으로도 반짝여요.', 'The brightest spot on the near side — it sparkles even to the naked eye.', '月球正面最亮的地方，肉眼可见其闪耀。') }),
  ...rays(-11.4, -43.3, 16, 34, 9, 1.1),
  c('moon', N('티코', 'Tycho', '第谷'), 'crater-bright', -11.4, -43.3, 85, { desc: N('1억 년 전쯤 생긴 젊은 크레이터예요. 빛줄기가 달의 절반 가까이 뻗어 보름달에서 가장 눈에 띄어요.', 'A young crater (~100 million years old) whose rays stretch nearly half the Moon — the most striking feature at full moon.', '约1亿年前形成的年轻陨石坑，辐射纹几乎延伸到半个月球，是满月时最醒目的特征。') }),
  c('moon', '', 'crater-in', -12.2, -42.6, 55),
];

// ───────── 화성 ─────────
const mars = [
  c('mars', N('타르시스 고원', 'Tharsis', '塔尔西斯高原'), 'highland', -110, 2, 4000),
  // 짙은 알베도 무늬 (망원경으로도 보이는 어두운 땅)
  c('mars', N('유토피아 평원', 'Utopia Planitia', '乌托邦平原'), 'plain-dark', 118, 49.7, 3300),
  c('mars', N('아키달리아 평원', 'Acidalia Planitia', '阿西达利亚平原'), 'plain-dark', -21, 46.7, 2800),
  c('mars', N('시르티스 메이저', 'Syrtis Major', '大瑟提斯'), 'plain-dark', 69.5, 8.4, 1500, { desc: N('화성에서 가장 먼저 망원경으로 찾은 짙은 무늬예요. 오래된 화산 평원이에요.', 'The first dark marking ever spotted on Mars by telescope — an old volcanic plain.', '最早用望远镜在火星上发现的暗色斑纹，是一片古老的火山平原。') }),
  c('mars', '', 'plain-dark', 72, 20, 900),
  c('mars', '', 'plain-dark', 66, -5, 900),
  c('mars', N('에리트레움 바다', 'Mare Erythraeum', '厄立特里亚海'), 'plain-dark', -40, -25, 1800),
  c('mars', N('메리디아니 만', 'Sinus Meridiani', '子午湾'), 'plain-dark', 0, -3, 1000),
  c('mars', N('티레니아 바다', 'Mare Tyrrhenum', '第勒尼安海'), 'plain-dark', 105, -20, 1500),
  c('mars', N('킴메리움 바다', 'Mare Cimmerium', '辛梅里安海'), 'plain-dark', 145, -25, 1700),
  c('mars', N('솔리스 호수 (화성의 눈)', 'Solis Lacus (Eye of Mars)', '太阳湖（火星之眼）'), 'plain-dark', -90, -27, 500),
  c('mars', N('헬라스 평원', 'Hellas Planitia', '希腊平原'), 'basin', 70.5, -42.4, 2300, { desc: N('지름 2,300 km, 깊이 7 km의 거대한 충돌 분지예요. 서리와 먼지로 밝게 보여요.', 'A giant impact basin 2,300 km wide and 7 km deep, bright with frost and dust.', '直径2300公里、深7公里的巨大撞击盆地，因霜和尘埃显得明亮。') }),
  c('mars', N('아르기레 평원', 'Argyre Planitia', '阿耳古瑞平原'), 'basin', -43, -49.7, 1800),
  ...craters('mars', 80, 11, 40, 220),
  // 마리너 계곡: 짙은 골 두 줄 + 서쪽 끝 녹티스 미궁
  L(N('마리너 계곡', 'Valles Marineris', '水手号峡谷'), 'canyon', [[-96, -6], [-86, -8.5], [-76, -10], [-66, -12], [-56, -13], [-46, -11], [-38, -8]], 2.4, { desc: N('길이 4,000 km, 깊이 7 km — 지구의 그랜드캐니언보다 열 배 긴 태양계 최대의 협곡이에요.', '4,000 km long and 7 km deep — ten times longer than the Grand Canyon, the largest canyon in the solar system.', '长4000公里、深7公里，比大峡谷长十倍，是太阳系最大的峡谷。') }),
  L('', 'canyon-deep', [[-90, -7.5], [-80, -9.5], [-70, -11.3], [-60, -12.6], [-50, -12.2]], 0.9),
  L('', 'canyon', [[-104, -6], [-99, -4.5], [-96, -6]], 1.2),
  L('', 'canyon', [[-104, -8], [-100, -9], [-96, -6]], 1.0),
  // 화산: 그림자(오른쪽 아래) → 밝은 산 → 칼데라
  ...[
    [N('올림푸스 산', 'Olympus Mons', '奥林帕斯山'), -133.8, 18.65, 600, N('높이 22 km, 태양계에서 가장 높은 화산이에요. 에베레스트의 2.5배예요.', 'At 22 km tall, the highest volcano in the solar system — 2.5 times Everest.', '高22公里，是太阳系最高的火山，是珠穆朗玛峰的2.5倍。')],
    [N('아르시아 산', 'Arsia Mons', '阿尔西亚山'), -120.1, -8.3, 435],
    [N('파보니스 산', 'Pavonis Mons', '孔雀山'), -113, 1.5, 375],
    [N('아스크라이우스 산', 'Ascraeus Mons', '艾斯克雷尔斯山'), -104.1, 11.9, 460],
    [N('엘리시움 산', 'Elysium Mons', '埃律西昂山'), 146.9, 25, 240],
  ].flatMap(([name, lon, lat, d, desc]) => {
    const r = deg('mars', d);
    return [C('', 'volcano-shade', lon + r * 0.25, lat - r * 0.25, r * 1.02), c('mars', name, 'volcano', lon, lat, d, desc ? { desc } : undefined), C('', 'caldera', lon, lat, Math.max(0.6, r * 0.22))];
  }),
  c('mars', N('게일 크레이터', 'Gale Crater', '盖尔陨石坑'), 'crater', 137.8, -5.4, 154),
  c('mars', N('예제로 크레이터', 'Jezero Crater', '耶泽罗陨石坑'), 'crater', 77.5, 18.4, 49),
  // 극관: 흰 얼음 + 북극 나선 골짜기 + 북극 협곡
  c('mars', N('북극관', 'North Polar Cap', '北极冠'), 'ice', 0, 90, 1000, { desc: N('물 얼음과 드라이아이스가 겹겹이 쌓인 흰 얼음 모자예요. 바람이 깎은 나선 골짜기가 소용돌이쳐요.', 'A white cap of layered water ice and dry ice, swirled by wind-carved spiral troughs.', '由层层水冰和干冰组成的白色冰盖，被风刻出螺旋状的槽谷。') }),
  ...[0, 72, 144, 216, 288].map((a) => L('', 'trough', Array.from({ length: 7 }, (_, i) => [a + i * 22, 88.5 - i * 1.6]), 0.5)),
  L(N('북극 협곡', 'Chasma Boreale', '北极大峡谷'), 'trough', [[-50, 85.5], [-45, 83.5], [-40, 82]], 0.9),
  c('mars', N('남극관', 'South Polar Cap', '南极冠'), 'ice', 0, -90, 420),
  c('mars', '', 'ice', -40, -86, 300),
  // 먼지 폭풍: 옅은 황토빛 구름이 천천히 흐른다
  C('', 'dust', -20, -15, 14, { drift: 0.5 }),
  C('', 'dust', -5, -20, 9, { drift: 0.5 }),
  C('', 'dust', 120, 10, 11, { drift: 0.4 }),
];

// ───────── 수성 ─────────
const mercury = [
  C(N('칼로리스 분지', 'Caloris Basin', '卡路里盆地'), 'basin', -170.8, 30.5, deg('mercury', 1550) * 1, { desc: N('지름 1,550 km — 수성에서 가장 큰 충돌 분지예요. 그 충격이 반대편 땅까지 울퉁불퉁하게 만들었어요.', '1,550 km across — Mercury\'s largest impact basin. Its shock wrinkled the ground on the opposite side.', '直径1550公里，是水星最大的撞击盆地，冲击波让对面的地表也变得崎岖。') }),
  C('', 'basin-ring', -170.8, 30.5, deg('mercury', 1550) * 0.72),
  // 매끈한 평원 (화산 용암) · 짙은 저반사 물질
  C(N('북부 평원', 'Northern Smooth Plains', '北部平原'), 'plain', 30, 70, 28),
  C('', 'dark', 60, -10, 18),
  C('', 'dark', -100, 20, 14),
  C('', 'dark', 150, -35, 16),
  ...craters('mercury', 230, 21, 25, 260),
  c('mercury', N('렘브란트', 'Rembrandt', '伦勃朗'), 'crater', 87.9, -32.9, 716),
  c('mercury', '', 'crater-in', 86.5, -32, 520),
  c('mercury', N('베토벤', 'Beethoven', '贝多芬'), 'crater', -124.2, -20.8, 630),
  c('mercury', '', 'crater-in', -125.5, -20, 460),
  c('mercury', N('톨스토이', 'Tolstoj', '托尔斯泰'), 'crater', -164.7, -15, 390),
  c('mercury', N('라흐마니노프', 'Rachmaninoff', '拉赫玛尼诺夫'), 'crater', 57.6, 27.6, 306),
  c('mercury', '', 'crater-in', 57, 28, 150),
  // 광조 크레이터: 호쿠사이·카이퍼·드뷔시
  ...rays(16.8, 57.8, 14, 40, 31, 1.2),
  c('mercury', N('호쿠사이', 'Hokusai', '北斋'), 'crater-bright', 16.8, 57.8, 114, { desc: N('젊은 크레이터라 밝은 빛줄기가 수천 km나 뻗어 있어요.', 'A young crater whose bright rays stretch thousands of kilometers.', '年轻的陨石坑，明亮的辐射纹延伸数千公里。') }),
  ...rays(-31.3, -11.3, 9, 18, 32, 0.8),
  c('mercury', N('카이퍼', 'Kuiper', '柯伊伯'), 'crater-bright', -31.3, -11.3, 62),
  ...rays(-12.5, -33.9, 10, 22, 33, 0.9),
  c('mercury', N('드뷔시', 'Debussy', '德彪西'), 'crater-bright', -12.5, -33.9, 80),
];

// ───────── 금성: 표면 대신 두꺼운 구름 (4일에 한 바퀴 도는 초회전, 서쪽으로 흐른다) ─────────
const venus = [
  // 구름 아래 대륙 — 보이지 않지만 이름은 남긴다 (화면 중심 이름)
  C(N('아프로디테 대륙', 'Aphrodite Terra', '阿佛洛狄忒高地'), 'highland', 105, -5, 25),
  C(N('이슈타르 대륙', 'Ishtar Terra', '伊什塔尔高地'), 'highland', 27.5, 70, 14),
  // 밝은 구름 띠 (중위도) · 극 소용돌이 고리
  band('cloud-light', 40, 14, { wave: 2, waves: 3, drift: -1.2 }),
  band('cloud-light', -40, 14, { wave: 2, waves: 3, phase: 40, drift: -1.2 }),
  L('', 'cloud-polar', ringAround(0, 90, 18), 5),
  L('', 'cloud-polar', ringAround(0, -90, 18), 5),
  // V(Y)자 짙은 구름 무늬: 적도가 빨리 흘러 꼭짓점이 앞(서쪽), 날개가 뒤로 처진다
  ...[-150, -60, 30, 120].flatMap((lon, i) => [
    L(i === 0 ? N('Y자 구름 무늬', 'Y-shaped cloud feature', 'Y形云纹') : '', 'cloud-v', [[lon + 45, 45], [lon + 22, 22], [lon, 0], [lon + 22, -22], [lon + 45, -45]], 7, { drift: -1.2, ...(i === 0 ? { desc: N('금성 구름은 행성보다 60배 빨리, 4일 만에 한 바퀴를 돌아요. 적도 구름이 앞서 나가서 커다란 Y자 무늬가 생겨요.', 'Venus\'s clouds race around the planet in just 4 days — 60 times faster than it spins. The faster equator stretches them into a giant Y.', '金星的云只需4天就绕行一圈，比行星自转快60倍。赤道的云跑得更快，形成巨大的Y形图案。') } : {}) }),
    L('', 'cloud-v-soft', [[lon + 60, 40], [lon + 35, 18], [lon + 20, 0], [lon + 35, -18], [lon + 60, -40]], 4, { drift: -1.2 }),
  ]),
  band('cloud-dark', 0, 5, { wave: 3, waves: 5, drift: -1.4 }),
];

// ───────── 목성: 띠(어두운 벨트·밝은 존)가 서로 반대로 흐르고, 경계에 소용돌이 ─────────
const jupiterBands = [
  // [종류, 위도 중심, 폭, 흐름 °/초(동 +)]
  ['polar', 62, 28, 0],
  ['belt-faint', 43, 4, 0.5],
  ['belt', 31, 4, -0.6],
  ['belt-strong', 20, 8, 0.8], // 북적도대(NEB) 쪽 짙은 띠 (북온대 NTB)
  ['belt-strong', 12, 9, -0.8], // 북적도 벨트 NEB
  ['zone-eq', 0, 10, 1.2], // 적도 존
  ['belt-strong', -13, 10, -0.9], // 남적도 벨트 SEB
  ['belt', -30, 4, 0.6],
  ['belt-faint', -40, 3, -0.5],
  ['polar', -62, 28, 0],
];
const jupiter = [
  ...jupiterBands.map(([kind, lat, w]) => band(kind, lat, w)),
  // 벨트 가장자리 물결(소용돌이 경계) — 띠마다 반대로 흐른다
  ...jupiterBands.filter(([k]) => k.startsWith('belt')).flatMap(([kind, lat, w, d], i) => [
    band('belt-edge', lat + w / 2, 1.6, { wave: 1.2, waves: 9 + i, phase: i * 23, drift: d }),
    band('belt-edge', lat - w / 2, 1.4, { wave: 1, waves: 11 + i, phase: i * 41, drift: -d }),
  ]),
  // 적도 꽃줄(페스툰): 적도 존으로 늘어진 푸른 회색 띠
  ...Array.from({ length: 9 }, (_, i) => L('', 'festoon', [[-180 + i * 40, 8], [-180 + i * 40 + 6, 3], [-180 + i * 40 + 14, -1]], 1.4, { drift: 1.2 })),
  // 대적점: 연한 테두리(대적점 구멍) → 주황 → 짙은 가운데, 둘레 소용돌이 선
  oval('grs-hollow', -60, -22, 18, 13, { drift: -0.25 }),
  oval('grs', -60, -22, 13, 9, { drift: -0.25, name: N('대적점', 'Great Red Spot', '大红斑'), desc: N('지구보다 큰 소용돌이 폭풍이에요. 350년 넘게 쉬지 않고 돌고 있어요.', 'A storm bigger than Earth that has been swirling for over 350 years.', '比地球还大的旋涡风暴，已经旋转了350多年。') }),
  oval('grs-core', -60, -22, 6, 4.5, { drift: -0.25 }),
  L('', 'grs-swirl', [[-67, -19], [-62, -18.2], [-56, -19], [-53.5, -21.5]], 0.6, { drift: -0.25 }),
  L('', 'grs-swirl', [[-53, -25], [-58, -25.8], [-64, -25], [-66.5, -22.5]], 0.6, { drift: -0.25 }),
  // 흰 타원 폭풍 · 진주 목걸이 (남반구 -40°)
  oval('white-oval', 30, -33, 6, 4, { drift: 0.6, name: N('흰 타원 폭풍', 'White Oval', '白卵'), desc: N('목성 곳곳에 떠 있는 흰 소용돌이 폭풍이에요. 셋이 합쳐져 작은 적점(오벌 BA)이 되기도 했어요.', 'White storm vortices dotted around Jupiter — three merged to form Oval BA, the "Little Red Spot".', '散布在木星各处的白色旋涡风暴，三个合并形成了"小红斑"（BA卵）。') }),
  oval('oval-ba', 120, -33, 6, 4.5, { drift: 0.6, name: N('작은 적점 (오벌 BA)', 'Oval BA (Little Red Spot)', '小红斑（BA卵）') }),
  ...[-150, -110, -20, 60, 160].map((lon) => oval('white-oval', lon, -41, 3, 2.2, { drift: -0.5 })),
  ...[-120, 0, 90].map((lon) => oval('white-oval', lon, 41, 3.4, 2.4, { drift: 0.5 })),
];

// ───────── 폴리페무스 (아바타): 판도라가 도는 푸른 가스 행성 — 목성처럼 띠가 서로 반대로 흐르고, 경계마다 소용돌이 ─────────
// 영화 하늘에 비치는 모습(푸르고 흰 띠·소용돌이)을 바탕으로 이 세계 그림체로 그렸다. 띠 이름은 일반 이름 (영화 설정 이름이 아님)
const polyBands = [
  // [종류, 위도 중심, 폭, 흐름 °/초(동 +)]
  ['polar', 66, 26, 0],
  ['zone', 52, 6, 0.35],
  ['belt', 42, 5, -0.55],
  ['zone', 32, 7, 0.65],
  ['belt-strong', 20, 9, -0.85],
  ['zone-eq', 4, 10, 1.1],
  ['belt-strong', -11, 9, -0.9],
  ['zone', -24, 7, 0.65],
  ['belt', -35, 5, -0.55],
  ['zone', -46, 6, 0.35],
  ['polar', -66, 26, 0],
];
const PB = {
  'zone-eq': [N('적도 밝은 띠', 'Bright equatorial zone', '赤道亮带'), N('폴리페무스 허리를 두른 가장 밝은 띠예요. 높이 솟은 흰 구름이 동쪽으로 가장 빨리 흘러가서, 옆 벨트와 맞닿은 곳마다 물결과 소용돌이가 생겨요.', 'The brightest band around Polyphemus\'s waist. Its high white clouds race eastward fastest, raising waves and eddies wherever it brushes the belts beside it.', '环绕波吕斐摩斯腰间最明亮的带。高耸的白云向东流得最快，与两侧暗带相接处处处翻起波浪和旋涡。')],
  20: [N('북쪽 푸른 벨트', 'Northern blue belt', '北部蓝带'), N('적도 띠 북쪽의 짙은 푸른 띠예요. 적도 띠와 반대 방향(서쪽)으로 흘러서 두 띠 사이가 늘 굽이쳐요.', 'A deep blue belt just north of the equatorial zone. It flows the other way (west), so the seam between them is always rippling.', '赤道带北边的深蓝色带。它朝相反方向（向西）流动，所以两带之间总是波涛起伏。')],
  [-11]: [N('남쪽 푸른 벨트', 'Southern blue belt', '南部蓝带'), N('적도 남쪽의 짙은 띠예요. 큰 푸른 소용돌이가 바로 이 띠 아래쪽에 붙어 굴러가요.', 'The dark belt south of the equator — the Great Blue Storm rolls along its lower edge.', '赤道南边的暗带，大蓝色风暴就贴着它的下缘滚动。')],
  66: [N('북극 안개 모자', 'North polar haze', '北极雾帽'), N('극지방은 띠가 흐려지고 푸르스름한 안개가 모자처럼 덮여 있어요. 그 가장자리에 오로라 고리가 빛나요.', 'Near the poles the bands fade under a bluish haze cap, ringed by a glowing aurora.', '极区的条带变得模糊，蓝色雾气像帽子一样笼罩，边缘环绕着发光的极光环。')],
};
const polyphemus = [
  ...polyBands.map(([kind, lat, w]) => {
    const nd = PB[kind === 'zone-eq' ? 'zone-eq' : lat];
    return band(kind, lat, w, nd ? { name: nd[0], desc: nd[1] } : {});
  }),
  // 띠 경계 물결 — 위·아래 가장자리가 서로 반대로 흐른다 (목성과 같은 방식)
  ...polyBands.filter(([k]) => k !== 'polar').flatMap(([kind, lat, w, d], i) => [
    band('edge', lat + w / 2, 1.3, { wave: 1.1, waves: 8 + i, phase: i * 29, drift: d }),
    band('edge-dark', lat - w / 2, 1.1, { wave: 0.9, waves: 10 + i, phase: i * 47, drift: -d }),
  ]),
  // 적도 띠로 늘어진 청록 꽃줄
  ...Array.from({ length: 10 }, (_, i) => L('', 'festoon', [[-180 + i * 36, 9], [-180 + i * 36 + 5, 4.5], [-180 + i * 36 + 12, 0]], 1.3, { drift: 1.1 })),
  // 큰 푸른 소용돌이: 연한 테 → 푸른 몸 → 짙은 눈, 둘레를 감는 흰 소용돌이 선
  oval('storm-halo', 36, -18, 19, 12, { drift: -0.3 }),
  oval('storm', 36, -18, 14, 8.5, { drift: -0.3, name: N('큰 푸른 소용돌이', 'Great blue storm', '大蓝色风暴'), desc: N('폴리페무스의 띠 사이에서 천천히 구르는 커다란 소용돌이 폭풍이에요. 판도라 밤하늘에 이 행성이 떠오르면 소용돌이 눈이 커다란 눈동자처럼 보인대요. (영화 속 모습을 바탕으로 상상해 그렸어요.)', 'A huge storm rolling slowly between Polyphemus\'s bands. When the planet rises over Pandora\'s night sky, its eye looks like a giant pupil. (Imagined from how it appears in the films.)', '在波吕斐摩斯的条带之间缓缓翻滚的巨大旋涡风暴。当这颗行星升上潘多拉的夜空，风暴之眼就像一只巨大的瞳孔。（根据电影中的样子想象绘制。）') }),
  oval('storm-core', 36, -18, 6, 4, { drift: -0.3 }),
  L('', 'swirl', [[28, -15], [33, -14.2], [40, -14.8], [43, -17]], 0.55, { drift: -0.3 }),
  L('', 'swirl', [[44, -21], [39, -21.8], [32, -21.2], [29.5, -19]], 0.55, { drift: -0.3 }),
  // 흰 폭풍 고리 (남 -30° 줄) · 북쪽 작은 흰 소용돌이들
  oval('white-storm', -70, -29, 6, 3.8, { drift: 0.65, name: N('흰 폭풍', 'White storms', '白色风暴'), desc: N('띠 사이에 진주알처럼 줄지어 떠 있는 흰 소용돌이들이에요. 서로 부딪히면 합쳐져 더 큰 폭풍이 되기도 해요.', 'White eddies strung like pearls between the bands. When two bump together they can merge into a bigger storm.', '像珍珠一样排列在条带之间的白色旋涡。两个相撞时会合并成更大的风暴。') }),
  ...[-140, -10, 80, 150].map((lon) => oval('white-storm', lon, -29, 3.2, 2.2, { drift: 0.65 })),
  ...[-100, 10, 120].map((lon) => oval('white-storm', lon, 37, 3.4, 2.3, { drift: -0.55 })),
  oval('teal-storm', -150, 47, 7, 3.6, { drift: 0.35, name: N('청록 소용돌이', 'Teal eddy', '青绿旋涡'), desc: N('북쪽 높은 위도에서 도는 청록빛 소용돌이예요. 햇빛 각도에 따라 초록에서 파랑으로 빛깔이 바뀌어 보여요.', 'A teal eddy spinning at high northern latitudes — its colour seems to shift from green to blue with the angle of the light.', '在北方高纬度旋转的青绿色旋涡，随着光照角度，颜色似乎在绿与蓝之间变换。') }),
  // 극지 오로라 고리
  L(N('오로라 고리', 'Aurora rings', '极光环'), 'aurora', ringAround(0, 90, 17), 2.6, { desc: N('두 극을 감싼 초록·보라 오로라 고리예요. 별빛 바람이 큰 자기장에 붙잡혀 빛나는 거예요. 판도라에서도 가끔 하늘 끝에 비친대요.', 'Green-and-violet aurora rings around both poles, made where the star wind is caught by the giant planet\'s magnetic field.', '环绕两极的绿紫色极光环，是恒星风被巨大磁场捕获时发出的光。') }),
  L('', 'aurora-soft', ringAround(0, 90, 20), 1.6),
  L('', 'aurora', ringAround(0, -90, 17), 2.6),
  L('', 'aurora-soft', ringAround(0, -90, 20), 1.6),
];
// 폴리페무스는 DESC 표가 아니라 위에서 바로 desc 를 단다

// ───────── 토성: 연한 띠 · 북극 육각형 · 고리(카시니 간극) ─────────
const saturn = [
  band('belt', 28, 10, { wave: 0.6, waves: 7 }),
  band('zone', 15, 10),
  band('belt', 5, 6),
  band('belt', -8, 6),
  band('zone', -20, 12),
  band('belt', -32, 8, { wave: 0.6, waves: 6 }),
  band('polar', 60, 22),
  band('polar', -60, 24),
  // 북극 육각형: 꼭짓점 6개를 대원으로 이으면 정말 육각형으로 보인다
  L(N('북극 육각형', 'North Polar Hexagon', '北极六边形'), 'hexagon', Array.from({ length: 7 }, (_, i) => [-180 + i * 60, 76]), 6, { desc: N('토성 북극을 둘러싼 지름 3만 km의 육각형 제트기류예요. 지구가 네 개 들어가요.', 'A six-sided jet stream 30,000 km across circling Saturn\'s north pole — four Earths would fit inside.', '环绕土星北极、直径3万公里的六边形急流，可以装下四个地球。') }),
  C('', 'hex-inner', 0, 90, 10),
  C('', 'polar-vortex', 0, 90, 2.5),
  // 대백점처럼 가끔 생기는 흰 폭풍 하나
  oval('storm', 80, 40, 8, 3, { drift: 0.4 }),
];

// ───────── 천왕성: 자전축이 98° 누워 있다 — 띠와 고리가 [0, 0] (축) 둘레를 돈다 ─────────
const UP = [0, 0]; // 천왕성 자전축 (이 세계 좌표에서 적도 위)
const uranus = [
  C(N('극 지방 밝은 안개', 'Polar Haze', '极区亮雾'), 'polar-cap', UP[0], UP[1], 24, { desc: N('천왕성은 자전축이 98° 누워 있어서 극이 태양을 정면으로 봐요. 그 극 둘레에 밝은 안개 모자가 생겨요.', 'Uranus is tipped over by 98°, so a pole faces the Sun head-on — a bright haze cap forms around it.', '天王星的自转轴倾斜98°，极点正对太阳，在极区形成明亮的雾帽。') }),
  ...[30, 44, 58, 75].map((r, i) => L('', i % 2 ? 'band-dark' : 'band', ringAround(UP[0], UP[1], r), i === 0 ? 3 : 4)),
  C('', 'band-dark', 180, 0, 30),
  C(N('천왕성 흑점', 'Uranus Dark Spot', '天王星暗斑'), 'spot', 50, 20, 3),
];

// ───────── 해왕성: 짙은 파랑 · 대흑점 · 빠르게 흐르는 흰 메탄 구름 ─────────
const neptune = [
  band('band-light', -25, 10, { wave: 1, waves: 4 }),
  band('band-dark', -50, 6),
  band('band-light', 30, 8),
  band('polar', -72, 20),
  oval('gds-halo', -30, -22, 18, 11, { drift: -1.6 }),
  oval('gds', -30, -22, 13, 8, { drift: -1.6, name: N('대흑점', 'Great Dark Spot', '大暗斑'), desc: N('보이저 2호가 본 지구만 한 검푸른 폭풍이에요. 둘레의 흰 메탄 구름이 함께 따라다녀요.', 'An Earth-sized dark storm seen by Voyager 2, trailed by bright white methane clouds.', '旅行者2号看到的与地球一样大的深蓝色风暴，周围伴随着白色甲烷云。') }),
  L('', 'methane', [[-36, -15.5], [-28, -15], [-20, -16]], 1.6, { drift: -1.6 }),
  oval('scooter', 40, -42, 6, 2.6, { drift: 2.2, name: N('스쿠터', 'Scooter', '滑板车云'), desc: N('다른 구름보다 빨리 달려서 “스쿠터”라는 별명이 붙은 흰 구름이에요.', 'A white cloud nicknamed "Scooter" because it raced around faster than the others.', '一团跑得比其他云更快的白云，因此被称为"滑板车"。') }),
  oval('gds', 120, -55, 4, 3, { drift: 1.4 }),
  oval('methane', 120, -55, 1.6, 1.2, { drift: 1.4 }),
  // 흰 메탄 구름 줄무늬 — 해왕성 바람은 시속 2,000 km, 태양계에서 가장 빠르다
  ...[[25, 30, 2.4], [-5, 60, 2.6], [-38, 140, 2.8], [33, -120, 2.3], [10, -60, 2.5], [-60, 0, 2.2]].map(([lat, lon, d], i) =>
    L(i === 0 ? N('메탄 구름 줄무늬', 'Methane cloud streaks', '甲烷云带') : '', 'methane', [[lon - 14, lat], [lon - 4, lat + 0.6], [lon + 8, lat]], 1.3, { drift: d, ...(i === 0 ? { desc: N('해왕성은 바람이 시속 2,000 km로 태양계에서 가장 빨라요. 높은 곳의 메탄 얼음 구름이 흰 줄로 흘러가요.', 'Neptune has the fastest winds in the solar system — 2,000 km/h — sweeping high methane-ice clouds into white streaks.', '海王星的风速高达每小时2000公里，是太阳系最快的，把高空甲烷冰云吹成白色条纹。') } : {}) })),
];

// ───────── 명왕성: 하트(톰보 지역) · 스푸트니크 평원 얼음 무늬 · 크툴루 ─────────
const pluto = [
  // 적도의 짙은 붉은 땅 (크툴루 · 크룬 · 발로그)
  L(N('크툴루 마쿨라', 'Cthulhu Macula', '克苏鲁暗区'), 'dark', [[45, -8], [80, -2], [115, -6], [145, -10]], 22, { desc: N('명왕성 적도를 따라 고래처럼 길게 누운 짙은 붉은 땅이에요. 메탄이 햇빛에 탄 톨린 색이에요.', 'A long whale-shaped dark red region along Pluto\'s equator, colored by sun-baked tholins.', '沿冥王星赤道延伸、形似鲸鱼的深红色区域，由阳光照射形成的索林着色。') }),
  L('', 'dark', [[-140, -12], [-110, -8], [-80, -14]], 14),
  L('', 'dark-soft', [[150, -12], [168, -18]], 10),
  C(N('로웰 지역 (북극)', 'Lowell Regio', '洛厄尔区'), 'polar', 0, 90, 28),
  // 하트: 위쪽 두 잎 + 아래로 좁아지는 끝 (서쪽 잎 = 스푸트니크 평원)
  C(N('톰보 지역 (하트)', 'Tombaugh Regio (the Heart)', '汤博区（心形）'), 'heart', 196, 24, 13, { desc: N('뉴호라이즌스가 찍은 커다란 하트 모양 얼음 평원이에요. 왼쪽 잎이 질소 얼음 바다 스푸트니크 평원이에요.', 'The great heart-shaped icy plain photographed by New Horizons. Its left lobe is Sputnik Planitia, a sea of nitrogen ice.', '新视野号拍到的巨大心形冰原，左半部是氮冰之海斯普特尼克平原。') }),
  C('', 'heart', 174, 22, 11),
  // 아래로 모이는 V: 두 잎에서 끝점으로 굵은 선 둘 (둥근 끝이 만나 하트 끝이 된다)
  L('', 'heart-line', [[173, 18], [184, -4]].map(([lo, la]) => [wrapLon(lo), la]), 16),
  L('', 'heart-line', [[198, 19], [184, -4]].map(([lo, la]) => [wrapLon(lo), la]), 16),
  C('', 'heart', wrapLon(185), 10, 10),
  C(N('스푸트니크 평원', 'Sputnik Planitia', '斯普特尼克平原'), 'sputnik', 175, 17, 10, { desc: N('질소 얼음이 천천히 끓어오르며 수십 km 크기의 벌집 무늬 세포를 만들어요.', 'Nitrogen ice slowly churns here, forming honeycomb cells tens of kilometers wide.', '氮冰缓慢翻腾，形成数十公里宽的蜂窝状图案。') }),
  // 얼음 세포 무늬 (벌집) — 서쪽 잎 안에 고르게
  ...(() => { const r = rng(91); return Array.from({ length: 10 }, (_, i) => C('', 'ice-cell', 175 + ((i % 3) - 1) * 5 + (r() - 0.5) * 2.4, 26 - Math.floor(i / 3) * 5 + (r() - 0.5) * 2, 1.8 + r() * 0.9)); })(),
  ...craters('pluto', 30, 41, 20, 90, 'crater-s', (lon, lat) => Math.hypot(wrapLon(lon - 180), lat - 15) < 30),
];


// ───────── 듄: 칼라단 — 아트레이데스 가문의 고향 바다 행성. 넓은 바다 · 초록 절벽 섬 · 늘 흐르는 비구름과 폭풍 ─────────
// (가상 행성: 섬 위치는 장면(칼라단 성 30°E 20°N · 칼라 시 해안 33°E 18°N)이 섬 위에 오도록 정했다)
const caladan = [
  ...(() => { const r = rng(7); return Array.from({ length: 26 }, () => C('', 'isle-s', r() * 360 - 180, (Math.asin(r() * 1.7 - 0.85) * 180) / Math.PI, 1.2 + r() * 2.2)); })(),
  C(N('칼라단 본섬', 'Caladan Mainland', '卡拉丹主岛'), 'isle', 31, 19, 9, { desc: N('아트레이데스 가문이 스무 대 넘게 다스려 온 초록 절벽 섬이에요. 바다에서 불어오는 비바람 덕분에 언덕마다 풀과 숲이 짙어요.', 'The green-cliffed island the House Atreides ruled for over twenty generations. Rain blowing in from the sea keeps every hill thick with grass and forest.', '厄崔迪家族统治了二十多代的绿色悬崖岛屿。从海上吹来的风雨让每座山丘都长满了青草和森林。') }),
  C('', 'isle', 26, 24, 5), C('', 'isle', 37, 15, 4.4),
  C('', 'isle-top', 30, 21, 5.4), C('', 'isle-top', 26.4, 25, 2.6),
  C(N('푼디 쌀 논', 'Pundi Rice Paddies', '彭迪稻田'), 'paddy', 35, 16.4, 2.6, { desc: N('칼라단 사람들이 물 위에 가꾸는 푼디 쌀 논이에요. 바다 행성 칼라단의 대표 수출품이랍니다.', 'Pundi rice paddies the people of Caladan grow over the water — the ocean world\'s best-known export.', '卡拉丹人在水面上种植的彭迪稻田，是这颗海洋星球最有名的出口品。') }),
  C(N('칼라단 성', 'Castle Caladan', '卡拉丹城堡'), 'castle', 30, 20, 0.9, { desc: N('바다를 내려다보는 절벽 위에 선 아트레이데스 가문의 성이에요. 폴은 이곳에서 자라며 검술과 베네 게세리트의 가르침을 배웠어요.', 'The Atreides castle on a cliff above the sea. Paul grew up here, learning swordplay and the ways of the Bene Gesserit.', '矗立在俯瞰大海的悬崖上的厄崔迪家族城堡。保罗在这里长大，学习剑术和贝尼·杰瑟里特的教导。') }),
  C(N('칼라 시', 'Cala City', '卡拉城'), 'town', 33, 18, 0.8, { desc: N('칼라단 성 아래 바닷가의 어촌 도시예요. 어부들이 아침마다 배를 몰고 나가고, 비 오는 골목엔 돌집이 옹기종기 모여 있어요.', 'A fishing town on the shore below Castle Caladan. Fishermen sail out every morning, and stone cottages huddle along its rainy lanes.', '卡拉丹城堡下方海边的渔港小城。渔夫每天清晨出海，下雨的小巷里石头房子挤挤挨挨。') }),
  // 비구름 띠 — 바다 행성의 비바람이 동쪽으로 천천히 흐른다
  band('cloud', 38, 2.6, { wave: 3, waves: 5, drift: 0.9 }),
  band('cloud', 8, 2.2, { wave: 2.4, waves: 7, phase: 40, drift: 0.7 }),
  band('cloud', -26, 3, { wave: 3.4, waves: 4, phase: 90, drift: 1.1 }),
  band('cloud', -55, 2.4, { wave: 2, waves: 6, drift: 0.8 }),
  oval('storm', 70, 30, 12, 7, { drift: 1, name: N('칼라단의 폭풍', 'Caladan Storm', '卡拉丹风暴'), desc: N('칼라단 바다에는 커다란 폭풍이 자주 지나가요. 레토 공작은 폭풍 치는 바다를 바라보며 아라키스로 떠날 결심을 했지요.', 'Great storms often sweep across Caladan\'s seas. Duke Leto watched the stormy ocean as he resolved to leave for Arrakis.', '卡拉丹的海上常有大风暴经过。雷托公爵望着风暴中的大海，下定了前往厄拉科斯的决心。') }),
  oval('storm-eye', 70, 30, 4, 3, { drift: 1 }),
  oval('storm', -100, -20, 9, 5, { drift: 1.2 }),
  C('', 'polar', 0, 90, 14), C('', 'polar', 0, -90, 16),
];

// ───────── 듄: 지에디 프라임 — 하코넨 가문의 고향. 검은 태양 아래 흑백 공업 행성 ─────────
const giedi = [
  // 공업 지대 격자 — 경위선을 따라 끊어진 짧은 도로·배관
  ...(() => { const r = rng(13); const out = []; for (let i = 0; i < 70; i++) { const lon = r() * 360 - 180, lat = r() * 120 - 60, len = 4 + r() * 10; out.push(r() < 0.5 ? L('', 'grid', [[lon, lat], [lon + len, lat]], 0.5) : L('', 'grid', [[lon, lat], [lon, lat + len * 0.6]], 0.5)); } return out; })(),
  ...(() => { const r = rng(17); return Array.from({ length: 30 }, () => C('', 'pit', r() * 360 - 180, r() * 110 - 55, 0.8 + r() * 2.2)); })(),
  C(N('검은 기름 바다', 'Black Oil Sea', '黑油海'), 'oil', -60, 15, 14, { desc: N('공장들이 흘려보낸 기름으로 검게 반짝이는 바다예요. 지에디 프라임에는 맑은 물이 거의 남아 있지 않대요.', 'A sea gleaming black with oil poured out by the factories. Hardly any clear water is left on Giedi Prime.', '被工厂排出的油污染得黑亮的海。据说吉迪主星上几乎已经没有清澈的水了。') }),
  C('', 'oil', -30, -20, 8), C('', 'oil', 120, 35, 10),
  C(N('하코 시 (하코넨 수도)', 'Harko City (Harkonnen capital)', '哈克城（哈克南首都）'), 'city', 0, 10, 4, { desc: N('하코넨 남작이 다스리는 지에디 프라임의 수도예요. 거대한 검은 탑과 공장이 끝없이 늘어서 있고, 검은 태양 아래 모든 것이 흑백으로 보여요.', 'Giedi Prime\'s capital, ruled by Baron Harkonnen. Huge black towers and factories stretch endlessly, and under the black sun everything looks black and white.', '哈克南男爵统治的吉迪主星首都。巨大的黑塔和工厂无边无际，在黑色太阳下一切看起来都是黑白的。') }),
  C('', 'city-core', 0, 10, 1.6),
  C(N('광산 지대', 'Mining Belt', '矿区带'), 'mine', 70, -15, 9, { desc: N('행성 땅을 깊게 파 들어간 광산 지대예요. 하코넨 가문은 이렇게 캔 자원과 아라키스의 스파이스로 부를 쌓았어요.', 'A belt of mines dug deep into the planet. House Harkonnen built its wealth on what it dug here and on the spice of Arrakis.', '深深挖进星球地表的矿区带。哈克南家族靠在这里开采的资源和厄拉科斯的香料积累了财富。') }),
  // 매연 띠 — 아주 천천히 흐른다
  band('smog', 30, 3, { wave: 2, waves: 5, drift: 0.4 }),
  band('smog', -10, 2.6, { wave: 2.6, waves: 6, phase: 30, drift: 0.3 }),
  band('smog', -45, 3.4, { wave: 2, waves: 4, phase: 70, drift: 0.5 }),
];

// 이름 있는 지형의 도감 설명 (위에서 desc 를 따로 안 준 것) — 한국어 이름으로 찾는다. 빠지면 생성이 멈춘다
// 아라키스 (『듄』): 원작 지도의 위치 관계를 대략 따른 상상 지리 — 북쪽 극지 근처에 방어벽 산맥과 사람 사는 곳, 남쪽은 끝없는 사막
const D = (ko, en, zh) => ({ desc: N(ko, en, zh) });
const shieldWall = [];
for (let lon = -40; lon <= 70; lon += 5) shieldWall.push([lon, 60 + 5 * Math.sin(((lon + 40) * Math.PI) / 110) - 3 * Math.cos(lon / 9)]);
const arrakis = [
  // 사구 물결: 위도 띠마다 물결치는 가는 선, 아주 천천히 동쪽으로 흐른다 (바람에 모래가 옮겨 가는 느낌)
  ...[-62, -50, -38, -26, -14, -2, 10, 22, 34, 46].map((lat, i) => band(i % 2 ? 'dune-dark' : 'dune-light', lat, 1.1, { wave: 2.4, waves: 9 + (i % 3), phase: i * 17, drift: 0.012 * (i % 2 ? 1 : 0.7) })),
  C(N('탄제루프트 (공포의 땅)', 'Tanzerouft (Land of Terror)', '坦泽鲁夫特（恐怖之地）'), 'erg', -20, -28, 24, D('남반구를 덮은 끝없는 모래바다예요. 큰 모래벌레가 다니는 곳이라 프레멘도 함부로 건너지 않아요.', 'An endless sea of sand covering the southern hemisphere. Great sandworms roam here, so even the Fremen rarely cross it.', '覆盖南半球的无边沙海。巨大的沙虫在此出没，连弗雷曼人也很少横穿。')),
  C(N('대평원 (그레이트 플랫)', 'The Great Flat', '大平原'), 'flat', 8, 34, 15, D('방어벽 남쪽으로 펼쳐진 넓고 평평한 사막이에요. 스파이스 채취기가 가장 많이 일하는 곳이랍니다.', 'A broad, flat desert stretching south of the Shield Wall, where most spice harvesters work.', '屏障墙以南展开的广阔平坦沙漠，大多数香料采集车都在这里作业。')),
  C(N('장례 평원', 'Funeral Plain', '葬礼平原'), 'flat', -22, 50, 6, D('아라킨 서쪽의 메마른 평원이에요. 바람이 쉬지 않고 모래를 쓸고 지나가요.', 'A parched plain west of Arrakeen, swept endlessly by sand-laden wind.', '厄拉奇恩以西的干旱平原，风沙终日不停地吹过。')),
  C(N('투오노 분지', 'Tuono Basin', '图奥诺盆地'), 'basin', 46, 44, 5, D('방어벽 동쪽 바깥의 낮은 분지예요. 작은 마을들이 모래 가장자리에 붙어 살아요.', 'A low basin beyond the eastern Shield Wall, with small villages clinging to the edge of the sand.', '屏障墙东侧外的低洼盆地，小村落依偎在沙地边缘。')),
  C(N('석고 분지', 'Plaster Basin', '石膏盆地'), 'basin', -36, 36, 4, D('하얀 석고가 깔린 옛 바다 바닥이에요. 오래전 아라키스에도 물이 있었다는 흔적이래요.', 'An old sea floor paved with white gypsum — a sign that Arrakis once had water long ago.', '铺满白色石膏的古海床，据说是厄拉科斯很久以前有水的痕迹。')),
  C(N('임페리얼 분지', 'Imperial Basin', '帝国盆地'), 'basin', 8, 61, 4.2, D('방어벽 산맥이 둘러싼 분지로, 수도 아라킨이 이 안에 있어요. 산이 폭풍과 모래벌레를 막아 줘요.', 'A basin ringed by the Shield Wall, holding the capital Arrakeen. The mountains keep out storms and sandworms.', '被屏障墙环绕的盆地，首都厄拉奇恩就在其中。群山挡住了风暴和沙虫。')),
  ...[[-4, 30, 3], [18, 26, 2.4], [-14, 18, 2.8], [30, 34, 2], [2, 12, 3.2]].map(([lo, la, r], i) => C(i ? '' : N('스파이스 지대', 'Spice Fields', '香料田'), 'spice', lo, la, r, i ? {} : D('모래 위로 주황빛 스파이스가 피어나는 곳이에요. 계피 냄새가 바람에 실려 와요.', 'Where orange spice blooms over the sand, its cinnamon scent carried on the wind.', '橙色香料在沙面上绽放的地方，肉桂香随风飘来。'))),
  L(N('방어벽 산맥 (실드 월)', 'The Shield Wall', '屏障墙'), 'shield', shieldWall, 2.2, D('북쪽 사람 사는 땅을 감싸는 거대한 바위 산맥이에요. 코리올리 폭풍과 모래벌레가 넘어오지 못하게 막아 줘요.', 'A vast rocky range sheltering the inhabited north, holding back Coriolis storms and sandworms.', '环绕北方人居之地的巨大岩石山脉，挡住科里奥利风暴和沙虫。')),
  L(N('동쪽 가짜 벽', 'False Wall East', '东假墙'), 'shield', [[38, 52], [44, 48], [48, 42], [50, 36]], 1.4, D('방어벽에서 남쪽으로 뻗은 바위 능선이에요. 프레멘 은신처가 숨어 있어요.', 'A rocky ridge running south from the Shield Wall, hiding Fremen sietches.', '从屏障墙向南延伸的岩石山脊，藏着弗雷曼人的营地。')),
  L(N('서쪽 가짜 벽', 'False Wall West', '西假墙'), 'shield', [[-30, 54], [-36, 48], [-38, 42]], 1.4, D('장례 평원 서쪽을 막아선 바위 능선이에요. 오래된 바람에 깎여 둥글둥글해요.', 'A rocky ridge walling off the west of the Funeral Plain, rounded by ancient winds.', '挡在葬礼平原西侧的岩石山脊，被古老的风磨得圆圆的。')),
  L(N('하바냐 능선', 'Habbanya Ridge', '哈巴尼亚山脊'), 'shield', [[-52, 24], [-46, 20], [-40, 18]], 1.2, D('깊은 사막 한가운데 솟은 바위 능선이에요. 남쪽 프레멘 시에치들의 길잡이가 돼요.', 'A rocky ridge rising in the deep desert, a landmark for the southern Fremen sietches.', '在深沙漠中隆起的岩石山脊，是南方弗雷曼营地的路标。')),
  C(N('북극 얼음 (폴라 싱크)', 'Polar Sink', '极地冰盖'), 'ice', 0, 90, 5, D('북극에 남은 작은 얼음이에요. 아라키스에서 몇 안 되는 물이라 아주 귀하게 여겨요.', 'A small patch of ice at the north pole — one of the few sources of water on Arrakis, and very precious.', '北极残存的一小片冰，是厄拉科斯为数不多的水源之一，十分珍贵。')),
  C('', 'ice', 0, -90, 3),
  C(N('아라킨', 'Arrakeen', '厄拉奇恩'), 'city', 10, 59, 1.1, D('방어벽 아래 임페리얼 분지에 자리 잡은 아라키스의 수도예요. 아트레이데스 가문이 이곳 저택으로 이사 와요.', 'The capital of Arrakis, nestled in the Imperial Basin beneath the Shield Wall. House Atreides moves into the residence here.', '坐落在屏障墙下帝国盆地中的厄拉科斯首都。厄崔迪家族搬进了这里的府邸。')),
  C(N('카르타그', 'Carthag', '卡塔格'), 'city', 34, 64, 0.9, D('아라킨 북동쪽의 옛 수도로, 하코넨이 다스리던 도시예요. 지금은 조용한 바위 도시랍니다.', 'The old capital northeast of Arrakeen, once ruled by the Harkonnens — now a quiet city of rock.', '厄拉奇恩东北方的旧都，曾由哈克南统治，如今是一座宁静的岩石之城。')),
  C(N('시에치 타브르', 'Sietch Tabr', '塔布尔营地'), 'sietch', 26, 48, 0.8, D('스틸가가 이끄는 프레멘의 은신처예요. 바위 속 깊은 곳에 물을 모아 두는 저장고가 있어요.', 'The Fremen refuge led by Stilgar, with a hidden water store deep within the rock.', '斯第尔格带领的弗雷曼营地，岩石深处藏着储水库。')),
];
const DESC = {
  '맑음의 바다': N('비의 바다 옆 둥근 용암 평원이에요. 아폴로 17호가 그 동쪽 가장자리 골짜기에 내렸어요.', 'A round lava plain beside Mare Imbrium. Apollo 17 landed in a valley on its eastern edge.', '雨海旁边的圆形熔岩平原，阿波罗17号降落在它东缘的山谷里。'),
  '위난의 바다': N('달 오른쪽 끝에 외따로 떨어진 둥근 바다예요. 사방이 산으로 둘러싸여 있어요.', 'A lonely round mare on the Moon\'s eastern edge, ringed all around by mountains.', '位于月球东缘、孤零零的圆形月海，四周环绕着山脉。'),
  '풍요의 바다': N('이름은 풍요지만 물 한 방울 없는 마른 용암 평원이에요. 소련의 루나 16호가 여기서 흙을 퍼 갔어요.', 'Despite its name, it\'s a bone-dry lava plain. The Soviet Luna 16 scooped up soil here.', '虽名为"丰富"，却是一片干燥的熔岩平原。苏联月球16号在这里采集了土壤。'),
  '감로주의 바다': N('작지만 깊은 충돌 분지에 용암이 고인 바다예요. 둘레를 산맥이 둥글게 감싸요.', 'A small but deep impact basin filled with lava, wrapped by a ring of mountains.', '一个小而深、充满熔岩的撞击盆地，四周环绕着圆形山脉。'),
  '구름의 바다': N('구름처럼 넓게 퍼진 용암 평원이에요. 레인저 9호가 이 근처에 부딪히며 사진을 보냈어요.', 'A lava plain spread wide like a cloud. Ranger 7 sent photos as it crashed nearby.', '像云一样铺开的熔岩平原，徘徊者7号撞击前在附近传回了照片。'),
  '습기의 바다': N('남서쪽의 작고 둥근 바다예요. 가장자리에 금이 간 땅이 동그랗게 남아 있어요.', 'A small round mare in the southwest, edged by a ring of cracked ground.', '西南方的一个圆形小月海，边缘留着一圈开裂的地面。'),
  '증기의 바다': N('달 한가운데 가까이 있는 작은 용암 평원이에요. 맑음의 바다와 구름 사이를 이어 줘요.', 'A small lava plain near the center of the Moon, linking its neighboring maria.', '靠近月球中央的小熔岩平原，连接着周围的月海。'),
  '알려진 바다': N('레인저 7호가 처음 가까이서 사진을 찍은 뒤 붙은 이름이에요. 아폴로 12호 착륙지 가까이에 있어요.', 'Named after Ranger 7 first photographed it up close. It lies near the Apollo 12 site.', '徘徊者7号首次近距离拍摄后得名，位于阿波罗12号着陆点附近。'),
  '모스크바의 바다': N('달 뒷면에 드문 짙은 바다예요. 뒷면은 껍질이 두꺼워 용암이 거의 올라오지 못했어요.', 'One of the rare dark maria on the far side, where a thicker crust kept most lava down.', '月球背面少见的暗色月海，背面月壳较厚，熔岩很少涌出。'),
  '추위의 바다': N('북쪽 끝을 가로로 길게 지나는 띠 모양 바다예요. 다른 바다처럼 둥글지 않고 길쭉해요.', 'A long band-shaped mare stretching across the far north — not round like the others.', '横贯北部的带状月海，不像其他月海那样是圆形。'),
  '클라비우스': N('달 남쪽의 아주 큰 크레이터예요. 바닥에 작은 크레이터들이 크기 순서대로 활처럼 늘어서 있어요.', 'A huge crater in the south whose floor holds a curved line of smaller craters, shrinking one by one.', '月球南部的巨大陨石坑，坑底一串小陨石坑按大小依次排成弧形。'),
  '프톨레마이오스': N('달 한가운데 있는 넓고 평평한 크레이터예요. 바닥이 용암으로 매끈하게 채워졌어요.', 'A wide, flat crater near the Moon\'s center, its floor smoothed by lava.', '位于月球中央的宽阔平坦陨石坑，坑底被熔岩填得很平滑。'),
  '랑그레누스': N('동쪽 가장자리의 크레이터로, 가운데 봉우리가 우뚝 솟아 있어요. 해 뜰 때 그림자가 길게 생겨요.', 'An eastern-edge crater with a tall central peak that casts long shadows at sunrise.', '月球东缘的陨石坑，中央峰高耸，日出时投下长长的影子。'),
  '페타비우스': N('바닥에 금(골짜기)이 길게 갈라진 크레이터예요. 망원경으로 보면 아주 또렷해요.', 'A crater whose floor is split by a long cracked valley — crisp in a telescope.', '坑底有一道长长裂谷的陨石坑，用望远镜看非常清晰。'),
  '테오필루스': N('감로주의 바다 가장자리에 걸친 깊은 크레이터예요. 가운데 봉우리가 여러 개 솟아 있어요.', 'A deep crater on the edge of Mare Nectaris with a cluster of central peaks.', '位于酒海边缘的深陨石坑，中央耸立着好几座山峰。'),
  '아리스토텔레스': N('북쪽의 큰 크레이터로, 테두리 바깥에 계단 같은 층이 둘러 있어요. 고대 철학자 이름을 땄어요.', 'A large northern crater ringed by terraced walls, named after the ancient philosopher.', '北部的大陨石坑，外围有阶梯状的层，以古代哲学家命名。'),
  '그리말디': N('서쪽 가장자리에서 가장 어두운 크레이터예요. 바닥에 짙은 용암이 고여 있어요.', 'The darkest crater on the western edge, its floor pooled with dark lava.', '月球西缘最暗的陨石坑，坑底积满了深色熔岩。'),
  '플라톤': N('비의 바다 북쪽의 둥근 크레이터예요. 바닥이 어두워서 “검은 호수”처럼 보여요.', 'A round crater north of Mare Imbrium whose dark floor looks like a "black lake".', '雨海北边的圆形陨石坑，坑底很暗，看起来像"黑湖"。'),
  '케플러': N('폭풍의 대양 위의 작고 밝은 크레이터예요. 광조가 사방으로 흩뿌려져 있어요.', 'A small bright crater on Oceanus Procellarum, scattering rays in every direction.', '风暴洋上一个明亮的小陨石坑，辐射纹向四面八方散开。'),
  '프로클루스': N('위난의 바다 옆 밝은 크레이터예요. 비스듬히 부딪혀서 빛줄기가 부채꼴로 한쪽만 퍼져요.', 'A bright crater beside Mare Crisium. Made by a slanting impact, its rays fan out to one side only.', '危海旁的明亮陨石坑，斜向撞击形成，辐射纹只向一侧呈扇形展开。'),
  '타르시스 고원': N('화성 서쪽에 부풀어 오른 거대한 화산 고원이에요. 큰 화산 넷이 그 위에 앉아 있어요.', 'A giant bulging volcanic plateau in the west of Mars, topped by four great volcanoes.', '火星西部隆起的巨大火山高原，上面坐落着四座大火山。'),
  '유토피아 평원': N('북반구의 아주 넓은 평원이에요. 바이킹 2호와 중국의 주룽 탐사차가 여기 내렸어요.', 'A vast northern plain where Viking 2 and China\'s Zhurong rover landed.', '北半球非常广阔的平原，海盗2号和中国的祝融号火星车都降落在这里。'),
  '아키달리아 평원': N('북쪽의 짙은 평원으로, 옛날 바다 바닥이었을지도 몰라요. 영화 마션의 첫 기지가 여기였어요.', 'A dark northern plain that may once have been a sea floor — home to the first base in The Martian.', '北部的暗色平原，可能曾是海底，电影《火星救援》的第一个基地就在这里。'),
  '에리트레움 바다': N('남반구의 넓고 짙은 무늬예요. 옛 천문학자들이 바다인 줄 알고 이름을 붙였어요.', 'A broad dark marking in the south, named by old astronomers who thought it was a sea.', '南半球宽阔的暗色斑纹，早期天文学家以为是海洋而命名。'),
  '메리디아니 만': N('화성 경도 0°가 지나는 짙은 평원이에요. 오퍼튜니티 탐사차가 14년 동안 여기를 누볐어요.', 'The dark plain where Mars\'s prime meridian runs. The Opportunity rover roamed here for 14 years.', '火星本初子午线经过的暗色平原，机遇号火星车在这里漫游了14年。'),
  '티레니아 바다': N('헬라스 북쪽의 짙은 고지대 무늬예요. 크레이터가 많은 오래된 땅이에요.', 'A dark highland marking north of Hellas — old ground crowded with craters.', '希腊平原北边的暗色高地斑纹，是布满陨石坑的古老地面。'),
  '킴메리움 바다': N('남반구에 길게 누운 짙은 무늬예요. 망원경으로 화성을 보면 먼저 눈에 띄어요.', 'A long dark marking lying across the south — one of the first things you notice through a telescope.', '横卧在南半球的长条暗纹，用望远镜看火星时最先映入眼帘。'),
  '솔리스 호수 (화성의 눈)': N('밝은 땅 가운데 동그란 짙은 무늬가 있어 “화성의 눈”이라 불려요. 먼지 폭풍에 따라 모양이 바뀌어요.', 'A round dark patch amid bright ground nicknamed the "Eye of Mars"; its shape shifts with dust storms.', '明亮地面中的圆形暗斑，被称为"火星之眼"，形状随沙尘暴变化。'),
  '아르기레 평원': N('남반구의 둥근 충돌 분지예요. 헬라스처럼 서리가 끼어 밝게 보일 때가 많아요.', 'A round impact basin in the south, often bright with frost like Hellas.', '南半球的圆形撞击盆地，常像希腊平原一样因结霜而显得明亮。'),
  '아르시아 산': N('타르시스 화산 셋 중 가장 남쪽 화산이에요. 꼭대기 칼데라가 지름 110 km나 돼요.', 'The southernmost of the three Tharsis volcanoes, with a summit caldera 110 km wide.', '塔尔西斯三座火山中最南边的一座，山顶火山口宽达110公里。'),
  '파보니스 산': N('타르시스 화산 셋 중 가운데 화산이에요. 적도 바로 위에 앉아 있어요.', 'The middle of the three Tharsis volcanoes, sitting right on the equator.', '塔尔西斯三座火山中位于中间的一座，正好坐落在赤道上。'),
  '아스크라이우스 산': N('타르시스 화산 셋 중 가장 북쪽이자 가장 높은 화산이에요. 높이가 18 km예요.', 'The northernmost and tallest of the three Tharsis volcanoes, about 18 km high.', '塔尔西斯三座火山中最北也最高的一座，高约18公里。'),
  '엘리시움 산': N('타르시스 반대편 엘리시움 지역의 큰 화산이에요. 둘레에 용암이 흐른 자국이 남아 있어요.', 'A large volcano in the Elysium region opposite Tharsis, ringed by old lava flows.', '与塔尔西斯相对的埃律西昂地区的大火山，周围留有熔岩流过的痕迹。'),
  '게일 크레이터': N('가운데 5 km 높이 산(샤프 산)이 솟은 크레이터예요. 큐리오시티 탐사차가 그 산을 오르고 있어요.', 'A crater with a 5 km mountain (Mount Sharp) at its center, which the Curiosity rover is climbing.', '中央耸立着5公里高山（夏普山）的陨石坑，好奇号火星车正在攀登这座山。'),
  '예제로 크레이터': N('옛날 강이 흘러들던 호수 자리예요. 퍼서비어런스 탐사차가 생명의 흔적을 찾고 있어요.', 'An ancient lake bed where a river once flowed in. The Perseverance rover searches here for signs of life.', '曾有河流注入的古湖床，毅力号火星车正在这里寻找生命的痕迹。'),
  '북극 협곡': N('북극 얼음 모자를 깊게 가른 큰 골짜기예요. 그랜드캐니언만큼 깊어요.', 'A great canyon cut deep into the north polar cap — about as deep as the Grand Canyon.', '深深切入北极冰盖的大峡谷，深度与大峡谷相当。'),
  '남극관': N('남극의 하얀 얼음 모자예요. 겨울엔 드라이아이스 서리가 덮여 커지고 여름엔 줄어들어요.', 'The white south polar cap. Dry-ice frost makes it grow in winter and shrink in summer.', '南极的白色冰盖，冬天覆盖干冰霜而变大，夏天则缩小。'),
  '북부 평원': N('수성 북쪽을 덮은 매끈한 용암 평원이에요. 아주 오래전 화산이 땅을 넓게 덮었어요.', 'Smooth lava plains covering Mercury\'s north, laid down by ancient volcanoes.', '覆盖水星北部的平滑熔岩平原，是远古火山大面积覆盖地面形成的。'),
  '렘브란트': N('수성 남쪽의 큰 충돌 분지예요. 화가 렘브란트 이름을 땄어요.', 'A large impact basin in Mercury\'s south, named after the painter Rembrandt.', '水星南部的大撞击盆地，以画家伦勃朗命名。'),
  '베토벤': N('수성에서 손꼽히게 큰 분지예요. 수성의 크레이터는 예술가 이름을 붙이는 전통이 있어요.', 'One of Mercury\'s largest basins — Mercury\'s craters are traditionally named after artists.', '水星上数一数二的大盆地，水星的陨石坑传统上以艺术家命名。'),
  '톨스토이': N('아주 오래된 분지라 테두리가 많이 닳았어요. 작가 톨스토이 이름을 땄어요.', 'An ancient basin whose rim has worn down, named after the writer Tolstoy.', '非常古老的盆地，边缘已磨损许多，以作家托尔斯泰命名。'),
  '라흐마니노프': N('안쪽에 고리가 하나 더 있는 이중 고리 분지예요. 바닥에 화산이 터진 자국도 있어요.', 'A double-ring basin with an inner ring, its floor marked by volcanic vents.', '内部还有一圈环的双环盆地，坑底留有火山喷发的痕迹。'),
  '카이퍼': N('수성에서 처음 이름이 붙은 크레이터 중 하나예요. 젊어서 아주 밝게 빛나요.', 'One of the first craters named on Mercury — young and shining brightly.', '水星上最早命名的陨石坑之一，年轻而明亮。'),
  '드뷔시': N('밝은 광조가 사방으로 길게 뻗은 젊은 크레이터예요. 작곡가 드뷔시 이름을 땄어요.', 'A young crater with long bright rays in every direction, named after the composer Debussy.', '辐射纹向四面八方长长伸展的年轻陨石坑，以作曲家德彪西命名。'),
  '아프로디테 대륙': N('금성 적도의 가장 큰 고원이에요. 두꺼운 구름 아래 숨어 있어 레이더로만 볼 수 있어요.', 'Venus\'s largest highland along the equator, hidden under thick clouds and seen only by radar.', '金星赤道上最大的高原，隐藏在浓厚云层下，只能用雷达看到。'),
  '이슈타르 대륙': N('금성 북쪽 고원으로, 금성에서 가장 높은 맥스웰 산(11 km)이 있어요.', 'A northern highland on Venus holding Maxwell Montes, its tallest peak at 11 km.', '金星北部的高原，有金星最高的麦克斯韦山（11公里）。'),
  '작은 적점 (오벌 BA)': N('흰 타원 폭풍 셋이 2000년에 하나로 합쳐진 소용돌이예요. 몇 년 뒤 붉게 물들어 “작은 적점”이 됐어요.', 'Three white oval storms merged into one in 2000; years later it turned red and became the "Little Red Spot".', '2000年三个白色卵形风暴合并成一个旋涡，几年后变红，成为"小红斑"。'),
  '천왕성 흑점': N('2006년 허블 망원경이 처음 찾은 짙은 소용돌이예요. 해왕성 대흑점처럼 생겼다 사라지기를 반복해요.', 'A dark vortex first spotted by Hubble in 2006, appearing and vanishing like Neptune\'s dark spots.', '2006年哈勃望远镜首次发现的暗色旋涡，像海王星的暗斑一样时隐时现。'),
  '로웰 지역 (북극)': N('명왕성 북극의 밝은 지역이에요. 명왕성을 찾게 한 천문학자 퍼시벌 로웰 이름을 땄어요.', 'Pluto\'s bright north polar region, named after Percival Lowell, whose search led to Pluto\'s discovery.', '冥王星北极的明亮区域，以促成冥王星发现的天文学家洛厄尔命名。'),
};
const nameKo = (n) => (typeof n === 'string' ? n : n?.ko);
const only = process.argv.slice(2); // 인자로 세계 id 를 주면 그 세계만 다시 쓴다 (예: node build-bodies.mjs polyphemus)
for (const [body, features] of [['moon', moon], ['mars', mars], ['mercury', mercury], ['venus', venus], ['jupiter', jupiter], ['saturn', saturn], ['uranus', uranus], ['neptune', neptune], ['pluto', pluto], ['caladan', caladan], ['giedi-prime', giedi], ['arrakis', arrakis], ['polyphemus', polyphemus]].filter(([b]) => !only.length || only.includes(b))) {
  for (const f of features) if (f.name && !f.desc && DESC[nameKo(f.name)]) f.desc = DESC[nameKo(f.name)];
  const miss = features.filter((f) => f.name && !f.desc).map((f) => nameKo(f.name));
  if (miss.length) throw new Error(`${body}: 도감 설명이 없는 지형 ${miss.join(', ')}`);
  const out = `datas/world/worlds/${body}/features.json`;
  writeFileSync(out, JSON.stringify({ features }));
  console.log(`${body}: ${features.length} features → ${out}`);
}
