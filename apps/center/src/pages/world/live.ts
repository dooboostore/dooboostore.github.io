// 실시간 지구 데이터 (키 없음 · CORS 허용 · 무료)
//   - 지금 날씨(한 지점): Open-Meteo (https://open-meteo.com) — 비상업 무료, 시간당 5,000 → localStorage 캐시·한도 초과 시 1시간 쉼
//   - 지구 구름: NASA GIBS 위성 영상 (https://gibs.earthdata.nasa.gov) — 이미지 한 장, 한도 없음
//   - 열대저기압(태풍·허리케인): GDACS (https://www.gdacs.org, EU 공동연구센터·UN) — 지금 활동 중인 것의 현재 위치
//   - 밤 도시 불빛: NASA GIBS VIIRS Black Marble — 여러 해를 합성한 고정 영상 (오늘 밤 실시간 아님). 30일 캐시
//   - 오로라: NOAA SWPC OVATION (https://www.swpc.noaa.gov) — 약 5분마다 갱신되는 30분 예보, 한도 없음
//   - 국제우주정거장: wheretheiss.at — 초당 1회 정도. 앞으로 36분 위치 10개를 한 번에 받아 30분마다
//   - 파도·대기질: Open-Meteo Marine / Air Quality — 날씨와 같은 한도(분당 600·시간 5,000)·같은 쉼 규칙
//   - 지진: USGS (https://earthquake.usgs.gov) — 지난 하루 M4.5 이상, 1분마다 갱신, 한도 없음. 기본 꺼짐
//   - 태양 흑점: NOAA SWPC solar_regions (https://www.swpc.noaa.gov) — 하루 한 번 갱신되는 활동 영역 목록, 6시간 캐시
//   - 가상 이름: FakerAPI (https://fakerapi.it) — 실제 사람 아님. 브라우저 직접 호출은 CORS 로 막혀 cors 프록시(metro.ts PROXY)를 거친다
// 실패하면 undefined → 부르는 쪽이 world.json 의 기본(그림용) 구름·태풍을 그대로 쓴다.
import type { Route } from "./traffic";
import type { Win } from "./entity";
import { PROXY } from "./metro";

export type Weather = "clear" | "cloudy" | "rain" | "storm" | "snow" | "fog";

// WMO 날씨 코드 → 이 세계의 날씨
export const wmoWeather = (code: number): Weather =>
  code >= 95
    ? "storm"
    : (code >= 71 && code <= 77) || code === 85 || code === 86
      ? "snow"
      : (code >= 51 && code <= 67) || (code >= 80 && code <= 82)
        ? "rain"
        : code === 45 || code === 48
          ? "fog"
          : code >= 2
            ? "cloudy"
            : "clear";

const getJson = async (w: Win, url: string) => {
  const r = await w.fetch(url, { signal: AbortSignal.timeout(15000) }); // 응답 없는 서버에 붙잡히지 않게
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};

// Open-Meteo 무료 한도는 시간당 5,000 (한 요청의 지점 수만큼 센다). 새로고침마다 다시 물으면 금방 넘는다 →
//   ① 응답을 localStorage 에 ttl 동안 두고 새로고침·다른 탭에서도 그대로 쓴다
//   ② 한도 초과(429 등)를 받으면 1시간 동안 아예 묻지 않는다 (그동안은 그림용 구름·맑음)
const BLOCK_KEY = "world.live.block";
// 날씨 캐시 Worker (Cloudflare, KV 저장). 허용 Origin: dooboostore.github.io, localhost:3002
//   /weather?lat&lon → 1° 칸 지금 날씨 (30분) · /clouds → 12° 격자(위도 ±60, 위도 바깥 → 경도 안쪽 순) 330 지점 구름양 (1시간)
const WEATHER_WORKER = "https://world-weather.visualkhh.workers.dev/";
const store = (w: Win) => {
  try {
    return w.localStorage;
  } catch {
    return undefined;
  }
};
async function meteo<T>(
  w: Win,
  key: string,
  ttlMs: number,
  url: string,
  block = BLOCK_KEY,
): Promise<T | undefined> {
  const ls = store(w);
  const now = Date.now();
  try {
    const hit = JSON.parse(ls?.getItem(key) ?? "null");
    if (hit && now - hit.at < ttlMs) return hit.v as T;
  } catch {
    /* 깨진 캐시 무시 */
  }
  if (Number(ls?.getItem(block) ?? 0) > now) return undefined;
  try {
    const r = await w.fetch(url);
    if (!r.ok) {
      if (r.status === 429) ls?.setItem(block, String(now + 60 * 60000)); // 한도 초과 → 한 시간 쉼
      return undefined;
    }
    const v = (await r.json()) as T;
    try {
      ls?.setItem(key, JSON.stringify({ at: now, v }));
    } catch {
      /* 저장 공간 부족 — 이번엔 캐시 없이 */
    }
    return v;
  } catch {
    return undefined;
  }
}

// 한 지점의 지금 날씨
export async function liveWeather(
  w: Win,
  lon: number,
  lat: number,
): Promise<Weather | undefined> {
  // 1° 칸 단위로 묻고 30분 둔다
  const la = Math.round(lat),
    lo = Math.round(lon);
  // 우리 날씨 캐시 Worker (Open-Meteo 를 Worker 가 칸마다 30분에 한 번만 부르고 모두 나눠 쓴다)
  const j = await meteo<{ current: { weather_code: number } }>(w, `world.live.wx.${la},${lo}`, 30 * 60000, `${WEATHER_WORKER}weather?lat=${la}&lon=${lo}`, 'world.live.block.worker');
  if (j) return wmoWeather(j.current.weather_code);
  // 예비: 노르웨이 기상청 MET Norway (키 없음 · CORS · 전 지구). symbol_code → 날씨
  const m = await meteo<{ properties: { timeseries: { data: { next_1_hours?: { summary: { symbol_code: string } } } }[] } }>(
    w,
    `world.live.met.${la},${lo}`,
    30 * 60000,
    `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la}&lon=${lo}`,
    'world.live.block.met',
  );
  const code = m?.properties.timeseries[0]?.data.next_1_hours?.summary.symbol_code;
  if (!code) return undefined;
  return /thunder/.test(code) ? 'storm' : /snow|sleet/.test(code) ? 'snow' : /rain/.test(code) ? 'rain' : /fog/.test(code) ? 'fog' : /cloudy|partly/.test(code) ? 'cloudy' : 'clear';
}

// 지구 전체 구름: NASA GIBS 위성 영상 (MODIS Terra·Aqua 일일 구름양, 키 없음 · CORS · 호출 한도 없음)
//   전 지구 구름양 지도를 360×180 PNG 한 장으로 받아(위성 둘 = 두 장) 캔버스에서 픽셀을 읽는다 → 지점마다 묻던 Open-Meteo 호출 0
//   어제(UTC) 낮 영상이라 '어제 낮의 구름'이다. 궤도 사이 빈 줄은 두 위성을 겹쳐 메운다
// 색 → 구름양(%): GIBS 색표(MODIS_Cloud_Fraction.xml)는 띠(R,G)마다 B 가 1 씩 늘며 값이 1 씩 는다. 60% 이상 띠만 적어 둔다
const CLOUD_BANDS: [number, number, number][] = [
  [255, 255, 57], [240, 190, -1], [187, 136, 69], [122, 90, 73], [110, 0, 82], [170, 0, 88], [255, 0, 95],
];
const cloudPct = (r: number, g: number, b: number, a: number) => {
  if (a < 128) return -1; // 자료 없음
  const band = CLOUD_BANDS.find(([R, G]) => R === r && G === g);
  return band ? band[2] + b : 0; // 띠에 없는 색 = 60% 미만
};

const loadPixels = (w: Win, url: string) =>
  new Promise<ImageData | undefined>((resolve) => {
    const img = new w.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const cv = w.document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) return resolve(undefined);
      ctx.drawImage(img, 0, 0);
      resolve(ctx.getImageData(0, 0, cv.width, cv.height));
    };
    img.onerror = () => resolve(undefined);
    img.src = url;
  });

// 지구 구름: 우리 Worker 의 지금 구름양 (실패하면 NASA GIBS 어제 위성 영상)
export async function liveClouds(w: Win): Promise<Route[] | undefined> {
  return (await workerClouds(w)) ?? (await gibsClouds(w));
}

async function workerClouds(w: Win): Promise<Route[] | undefined> {
  const j = await meteo<{ current: { cloud_cover: number } }[]>(w, 'world.live.clouds2', 60 * 60000, `${WEATHER_WORKER}clouds`, 'world.live.block.worker');
  if (!Array.isArray(j)) return undefined;
  const jit = (i: number) => ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1) - 0.5;
  const out: Route[] = [];
  let i = 0;
  for (let lat = -60; lat <= 60; lat += 12)
    for (let lon = -180; lon < 180; lon += 12, i++) {
      const c = j[i]?.current?.cloud_cover ?? 0;
      if (c < 85) continue; // 짙게 낀 곳만
      // 격자 그대로면 줄 맞춰 선 것처럼 보여서 그리는 자리만 칸 안에서 고정 흔들림
      const lo = +(((lon + jit(i) * 9 + 540) % 360) - 180).toFixed(1),
        la = +(lat + jit(i + 999) * 9).toFixed(1);
      out.push({
        use: 'globe/cloud.svg',
        kind: 'air',
        z: 600,
        name: `실시간 구름 (구름양 ${Math.round(c)}%)`,
        dur: 900,
        pingpong: true,
        size: 24 + (c - 85) * 1.1,
        opacity: 0.42 + ((c - 85) / 15) * 0.28,
        upright: true,
        path: [
          [lo - 2, la],
          [lo + 2, la + 0.6],
        ],
      });
    }
  return out;
}

async function gibsClouds(w: Win): Promise<Route[] | undefined> {
  const day = new Date(Date.now() - 36 * 3600000).toISOString().slice(0, 10); // 처리가 끝난 어제 영상
  const wms = (layer: string) =>
    `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${layer}&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=360&HEIGHT=180&FORMAT=image/png&TIME=${day}`;
  const maps = (await Promise.all([loadPixels(w, wms('MODIS_Terra_Cloud_Fraction_Day')), loadPixels(w, wms('MODIS_Aqua_Cloud_Fraction_Day'))])).filter(
    (m): m is ImageData => !!m,
  );
  if (!maps.length) return undefined;
  // 경위도 → 픽셀 (1° = 1px), 둘레 3×3 평균, 두 위성 중 자료 있는 쪽의 큰 값
  const at = (lon: number, lat: number) => {
    let best = -1;
    for (const m of maps) {
      let sum = 0,
        n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = Math.min(359, Math.max(0, Math.floor(lon + 180) + dx)),
            y = Math.min(179, Math.max(0, Math.floor(90 - lat) + dy));
          const k = (y * m.width + x) * 4;
          const v = cloudPct(m.data[k], m.data[k + 1], m.data[k + 2], m.data[k + 3]);
          if (v >= 0) {
            sum += v;
            n++;
          }
        }
      if (n >= 5) best = Math.max(best, sum / n);
    }
    return best;
  };
  // 12° 격자 + 지점마다 고정 흔들림 (줄 맞춰 선 것처럼 보이지 않게)
  const jit = (i: number) => ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1) - 0.5;
  const out: Route[] = [];
  for (let lat = -60, i = 0; lat <= 60; lat += 12)
    for (let lon = -180; lon < 180; lon += 12, i++) {
      const lo = +(((lon + jit(i) * 9 + 540) % 360) - 180).toFixed(1),
        la = +(lat + jit(i + 999) * 9).toFixed(1);
      const c = at(lo, la);
      if (c < 95) continue; // 거의 다 덮인 곳만 (85% 부터 띄우니 400개 가까이로 지저분했다)
      out.push({
        use: 'globe/cloud.svg',
        kind: 'air',
        z: 600,
        name: `구름 (어제 위성 관측 구름양 ${Math.round(c)}% · NASA GIBS)`,
        dur: 900,
        pingpong: true,
        size: 24 + (c - 95) * 2.4,
        opacity: 0.42 + ((c - 95) / 5) * 0.25,
        upright: true,
        path: [
          [lo - 2, la],
          [lo + 2, la + 0.6],
        ],
      });
    }
  return out;
}

const STORM_KO: [RegExp, string][] = [
  [/Hurricane|Typhoon/i, "태풍"],
  [/Tropical Storm/i, "열대폭풍"],
  [/Tropical Depression/i, "열대저압부"],
  [/Low/i, "저기압"],
];

// 지금 활동 중인 열대저기압 (GDACS)
export async function liveStorms(w: Win): Promise<Route[] | undefined> {
  try {
    // 우리 Worker 가 1시간 받아 둔 것 먼저 (GDACS 는 자주 느리거나 멈춘다), 안 되면 GDACS 직접
    const j = await getJson(w, `${WEATHER_WORKER}storms`).catch(() =>
      getJson(w, "https://www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP?eventlist=TC"),
    );
    type F = {
      geometry: { coordinates: [number, number] };
      properties: {
        eventtype: string;
        iscurrent: string | boolean;
        eventname: string;
        severitydata?: { severity?: number; severitytext?: string };
      };
    };
    return (j.features as F[])
      .filter(
        (f) =>
          f.properties.eventtype === "TC" &&
          String(f.properties.iscurrent) === "true",
      ) // 이 목록에는 지진 등도 섞여 온다
      .map((f) => {
        const [lon, lat] = f.geometry.coordinates;
        const p = f.properties;
        const kmh = p.severitydata?.severity ?? 0;
        const kind =
          STORM_KO.find(([re]) =>
            re.test(p.severitydata?.severitytext ?? ""),
          )?.[1] ?? "열대저기압";
        return {
          use: "globe/typhoon",
          kind: "air" as const,
          z: 300,
          name: `실시간 ${kind} ${p.eventname.replace(/-\d+$/, "")}${kmh ? ` · 최대 ${Math.round(kmh)} km/h` : ""} (GDACS)`,
          dur: 240,
          pingpong: true,
          size: Math.max(36, Math.min(80, 30 + kmh / 4)),
          path: [
            [lon, lat],
            [lon + 0.4, lat + 0.3],
          ],
        };
      });
  } catch {
    return undefined;
  }
}

const hm = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

// ---- 밤 도시 불빛 (NASA GIBS VIIRS Black Marble) ----
// 0.5° 픽셀(720×360) 중 밝은 곳만 [경도, 위도, 밝기 1|2] 점으로. 고정 영상이라 30일 둔다
export type Light = [number, number, number];
export async function cityLights(w: Win): Promise<Light[] | undefined> {
  const ls = store(w);
  try {
    const hit = JSON.parse(ls?.getItem('world.live.lights') ?? 'null');
    if (hit && Date.now() - hit.at < 30 * 86400000) return hit.v;
  } catch {
    /* 깨진 캐시 무시 */
  }
  const m = await loadPixels(
    w,
    'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_Black_Marble&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=720&HEIGHT=360&FORMAT=image/png',
  );
  if (!m) return undefined;
  const v: Light[] = [];
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const k = (y * m.width + x) * 4;
      const lum = m.data[k] * 0.3 + m.data[k + 1] * 0.59 + m.data[k + 2] * 0.11; // 바탕 땅·바다는 64 아래
      if (lum >= 64) v.push([+(x / 2 - 179.75).toFixed(2), +(89.75 - y / 2).toFixed(2), lum >= 128 ? 2 : 1]);
    }
  try {
    ls?.setItem('world.live.lights', JSON.stringify({ at: Date.now(), v }));
  } catch {
    /* 저장 공간 부족 — 이번엔 캐시 없이 */
  }
  return v;
}

// ---- 오로라 (NOAA SWPC OVATION) ----
// 65,160 칸([경도 0~359, 위도 -90~90, 확률 %])을 반구마다 경도 10° 띠의 가운데 위도(세기 가중 평균)로 줄인다 → 선 몇 개
// grid: 지점 세기 조회용 (장면 하늘 오로라 세기)
// lines: 실제로 센 구간(끊긴 호들) · ring: 고리 전체 (빈 경도는 양옆 위도로 이어 닫는다 — 낮쪽처럼 약한 곳도 옅은 빛무리는 이어진다)
export type Aurora = { at: string; grid: Uint8Array; hemis: { lines: [number, number][][]; ring: [number, number][]; width: number; max: number }[] };
// 10° 칸 점들을 2° 간격으로 매끄럽게 (Catmull-Rom, 위도만 보간 — 경도는 등간격). closed 면 고리(마지막 점 = 첫 점)
const smooth = (pts: [number, number][], closed: boolean): [number, number][] => {
  const n = closed ? pts.length - 1 : pts.length;
  if (n < 3) return pts;
  const at = (i: number) => pts[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  const out: [number, number][] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const dl = ((p2[0] - p1[0] + 540) % 360) - 180; // 날짜변경선을 건너도 10°
    for (let k = 0; k < 5; k++) {
      const t = k / 5;
      const la = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t * t + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t * t * t);
      out.push([((p1[0] + dl * t + 540) % 360) - 180, la]);
    }
  }
  out.push(closed ? out[0] : pts[n - 1]);
  return out;
};
export async function liveAurora(w: Win): Promise<Aurora | undefined> {
  try {
    const j = await getJson(w, 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json');
    const grid = new Uint8Array(360 * 181);
    for (const [lo, la, v] of j.coordinates as [number, number, number][]) grid[lo * 181 + la + 90] = v;
    const hemis = [1, -1].map((h) => {
      const lines: [number, number][][] = [];
      let cur: [number, number][] = [];
      let max = 0,
        wsum = 0,
        n = 0;
      const lat36: (number | undefined)[] = [];
      for (let b = 0; b <= 36; b++) {
        let sv = 0,
          sl = 0,
          lo = 90,
          hi = -90;
        for (let lon = (b % 36) * 10; lon < (b % 36) * 10 + 10; lon++)
          for (let a = 50; a <= 80; a++) { // 오로라 고리 범위 — 극점 근처(80° 위)는 모형 잡음이라 고리 가운데가 메워졌다
            const v = grid[lon * 181 + h * a + 90];
            if (v < 3) continue; // 극점 근처 잡음·약한 곳은 버림
            sv += v;
            sl += v * a;
            lo = Math.min(lo, a);
            hi = Math.max(hi, a);
            max = Math.max(max, v);
          }
        if (!sv) {
          if (cur.length > 1) lines.push(cur);
          cur = [];
          continue;
        }
        cur.push([(((b * 10 + 5 + 180) % 360) - 180), h * (sl / sv)]);
        if (b < 36) lat36[b] = sl / sv;
        wsum += hi - lo + 1;
        n++;
      }
      if (cur.length > 1) lines.push(cur);
      const known = lat36.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
      const ring: [number, number][] = [];
      if (known.length)
        for (let b = 0; b <= 36; b++) {
          const i = b % 36;
          let la = lat36[i];
          if (la == null) {
            // 원형으로 가장 가까운 앞뒤 값 사이를 선형 보간
            const prev = [...known].reverse().find((k) => k < i) ?? known[known.length - 1];
            const next = known.find((k) => k > i) ?? known[0];
            const span = (next - prev + 36) % 36 || 36;
            const f = ((i - prev + 36) % 36) / span;
            la = lat36[prev]! + (lat36[next]! - lat36[prev]!) * f;
          }
          ring.push([(((i * 10 + 5 + 180) % 360) - 180), h * la]);
        }
      return { lines: lines.map((l) => smooth(l, false)), ring: smooth(ring, true), width: n ? Math.min(8, wsum / n) : 0, max }; // 굵기 상한 8°: 실제 고리 띠는 수 도 — 넓으면 고리 구멍이 메워져 덩어리로 보인다
    });
    return { at: j['Observation Time'], grid, hemis };
  } catch {
    return undefined;
  }
}
// 한 지점 둘레(±3°)의 가장 센 오로라 확률 %
export const auroraAt = (a: Aurora, lon: number, lat: number) => {
  let m = 0;
  for (let dx = -3; dx <= 3; dx++)
    for (let dy = -3; dy <= 3; dy++) {
      const lo = ((Math.round(lon) + dx) % 360 + 360) % 360,
        la = Math.max(-90, Math.min(90, Math.round(lat) + dy));
      m = Math.max(m, a.grid[lo * 181 + la + 90]);
    }
  return m;
};

// ---- 국제우주정거장 (wheretheiss.at) ----
// 2분 전부터 4분 간격 10곳(36분) — base(world.json 의 그림용 ISS)의 모양·크기는 그대로, 경로만 진짜로. t0 = 첫 지점 시각
export async function liveIss(w: Win, base: Route): Promise<Route | undefined> {
  try {
    const now = Math.floor(Date.now() / 1000) - 120;
    const ts = Array.from({ length: 10 }, (_, i) => now + i * 240);
    const j = (await getJson(w, `https://api.wheretheiss.at/v1/satellites/25544/positions?timestamps=${ts.join(',')}`)) as { latitude: number; longitude: number; timestamp: number }[];
    if (!Array.isArray(j) || j.length < 2) return undefined;
    const at = hm(Date.now());
    return {
      ...base,
      count: 1,
      pingpong: false,
      period: undefined,
      path: j.map((p) => [p.longitude, p.latitude]),
      dur: j[j.length - 1].timestamp - j[0].timestamp,
      t0: j[0].timestamp,
      name: {
        ko: `국제우주정거장 · 실시간 위치 (wheretheiss.at, ${at} 받음)`,
        en: `International Space Station · live position (wheretheiss.at, fetched ${at})`,
        zh: `国际空间站 · 实时位置 (wheretheiss.at, ${at} 获取)`,
      },
    };
  } catch {
    return undefined;
  }
}

// ---- 지진 (USGS, 지난 하루 M4.5 이상) ----
export async function liveQuakes(w: Win): Promise<Route[] | undefined> {
  try {
    const j = await getJson(w, 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
    type F = { geometry: { coordinates: [number, number, number] }; properties: { mag: number; place: string; time: number } };
    return (j.features as F[]).map((f) => {
      const [lon, lat] = f.geometry.coordinates;
      const { mag, place, time } = f.properties;
      const m = mag.toFixed(1);
      return {
        use: 'globe/quake.svg',
        kind: 'sea' as const,
        upright: true,
        dur: 600,
        pingpong: true,
        size: Math.round(28 + (mag - 4.5) * 14),
        path: [
          [lon, lat],
          [lon + 0.01, lat],
        ],
        name: {
          ko: `지진 M${m} · ${place} · ${hm(time)} (USGS)`,
          en: `Earthquake M${m} · ${place} · ${hm(time)} (USGS)`,
          zh: `地震 M${m} · ${place} · ${hm(time)} (USGS)`,
        },
      };
    });
  } catch {
    return undefined;
  }
}

// ---- 바다 파도·대기질 (Open-Meteo, 한 지점) ----
// 1° 칸 단위로 묻고 30분 둔다. 내륙이면 파고가 null
export async function liveSea(w: Win, lon: number, lat: number): Promise<{ wave?: number; pm25?: number }> {
  const la = Math.round(lat),
    lo = Math.round(lon);
  const [m, a] = await Promise.all([
    meteo<{ current?: { wave_height?: number | null } }>(w, `world.live.sea.${la},${lo}`, 30 * 60000, `https://marine-api.open-meteo.com/v1/marine?latitude=${la}&longitude=${lo}&current=wave_height`),
    meteo<{ current?: { pm2_5?: number | null } }>(w, `world.live.air.${la},${lo}`, 30 * 60000, `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${la}&longitude=${lo}&current=pm2_5,pm10`),
  ]);
  return { wave: m?.current?.wave_height ?? undefined, pm25: a?.current?.pm2_5 ?? undefined };
}

// ---- 태양 흑점 (NOAA SWPC 활동 영역, 가장 최근 관측일만) ----
// 위치 = 위도 + 캐링턴 경도 (태양과 함께 도는 좌표 — 태양 세계의 경도). 크기 = 면적(백만분의 반구) → 실제 반지름의 약 2배로 과장.
// 무리 모양: 큰 선행 흑점 + (쌍극 등급이면) 후행 흑점 + 작은 흑점들, 퍼짐 = extent(경도 폭)
export type SunRegion = { name: import('./i18n').Text; desc: import('./i18n').Text; circles: [number, number, number][] };
type SwpcRegion = { observed_date: string; region: number; latitude: number; carrington_longitude: number; location: string; area: number | null; extent: number | null; number_spots: number | null; spot_class: string | null; c_xray_events: number | null; m_xray_events: number | null; x_xray_events: number | null };
export async function liveSunspots(w: Win): Promise<SunRegion[] | undefined> {
  const all = await meteo<SwpcRegion[]>(w, 'world.live.sun', 6 * 3600000, 'https://services.swpc.noaa.gov/json/solar_regions.json', 'world.live.block.swpc');
  if (!Array.isArray(all) || !all.length) return undefined;
  const day = all.reduce((m, r) => (r.observed_date > m ? r.observed_date : m), '');
  return all
    .filter((r) => r.observed_date === day && r.latitude != null && r.carrington_longitude != null)
    .map((r) => {
      const lon = ((r.carrington_longitude + 540) % 360) - 180,
        lat = r.latitude;
      const n = Math.max(1, r.number_spots ?? 1),
        cls = r.spot_class ?? 'Axx';
      const big = Math.max(0.8, Math.sqrt(2 * Math.max(10, r.area ?? 10) * 1e-6) * 57.3 * 2.2);
      const ext = Math.max(2.5, r.extent ?? 3);
      let seed = r.region; // 영역 번호로 고정된 흩뿌림 (새로고침해도 같은 모양)
      const rnd = () => ((seed = (seed * 16807) % 2147483647) % 1000) / 1000;
      const circles: [number, number, number][] = [[lon + ext * 0.35, lat, big]];
      if (!/^[AH]/.test(cls)) {
        circles.push([lon - ext * 0.35, lat + (rnd() - 0.5) * 1.2, big * 0.7]);
        for (let i = 0; i < Math.min(4, n - 2); i++) circles.push([lon + (rnd() - 0.5) * ext * 0.7, lat + (rnd() - 0.5) * 2, big * (0.28 + rnd() * 0.17)]);
      }
      const f = `C${r.c_xray_events ?? 0}/M${r.m_xray_events ?? 0}/X${r.x_xray_events ?? 0}`;
      return {
        name: { ko: `흑점군 ${r.region}`, en: `Sunspot group ${r.region}`, zh: `太阳黑子群 ${r.region}` },
        desc: {
          ko: `NOAA 활동 영역 ${r.region} · 위치 ${r.location} · 흑점 ${n}개 · 등급 ${cls} · 면적 ${r.area ?? '?'} (백만분의 반구) · 플레어 ${f} · ${day} 관측 (NOAA SWPC)`,
          en: `NOAA active region ${r.region} · ${r.location} · ${n} spots · class ${cls} · area ${r.area ?? '?'} millionths of a hemisphere · flares ${f} · observed ${day} (NOAA SWPC)`,
          zh: `NOAA活动区 ${r.region} · 位置 ${r.location} · 黑子 ${n} 个 · 等级 ${cls} · 面积 ${r.area ?? '?'}（百万分之一半球）· 耀斑 ${f} · ${day} 观测（NOAA SWPC）`,
        },
        circles,
      };
    });
}

// 가상 이름 n 개 (locale: FakerAPI 언어, 예 ko_KR). 같은 seed 면 언제 받아도 같은 목록. 한·중·일은 성+이름 붙여서, 베트남은 성 이름, 나머지는 이름 성
export async function fakeNames(w: Win, locale: string, seed: number, gender?: "female" | "male", n = 200): Promise<string[]> {
  const url = `https://fakerapi.it/api/v2/persons?_quantity=${n}&_locale=${locale}&_seed=${seed}${gender ? `&_gender=${gender}` : ""}`;
  const j: { data: { firstname: string; lastname: string }[] } = await getJson(w, PROXY + encodeURIComponent(url));
  return j.data.map((p) => (/^(ko|ja|zh)_/.test(locale) ? `${p.lastname}${p.firstname}` : locale.startsWith("vi_") ? `${p.lastname} ${p.firstname}` : `${p.firstname} ${p.lastname}`));
}
