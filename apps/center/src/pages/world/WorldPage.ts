import { attribute, elementDefine, event, eventDelegate, innerHtml, onConnectedAfter, onConnectedBefore, onConnectedBodyShadow, onDisconnected, query, requestAnimationFrame, resizeObserver, setInterval } from '@dooboostore/simple-web-component';
import { Router } from '@dooboostore/core-web';
import { geoInterpolate, geoCircle, geoContains, geoDistance, geoGraticule10, geoOrthographic, geoPath, geoRotation } from 'd3-geo';
import { EntityRegistry, SVGNS, Win } from './entity';
import { mountScene, Picked, Scene, SectorJson, StoryAir } from './scene';
import { getLang, isLang, LANGS, setLang, t, Text, tKind, tr } from './i18n';
import { Aurora, auroraAt, cityLights, fakeNames, Light, liveAurora, liveClouds, liveIss, liveQuakes, liveSea, liveStorms, liveSunspots, liveWeather } from './live';
import { distanceKm, Station, stationsNear } from './radio';
import { drawLine, drawTrains, fetchTrains, LineBox, MetroData, sizeLine, Train } from './metro';
import { Route, Traffic } from './traffic';
import { playVoice, stopVoice, Voice } from './voice';

const tagName = 'center-world-page';
const DATA = '/datas/world/';

type LL = [number, number];
type LonLat = { lon: number; lat: number };
type View = LonLat & { k: number };
type Bounds = [[number, number], [number, number]]; // [[서경, 남위], [동경, 북위]]
type Sector = { id: string; name: Text; desc?: Text; geo: LonLat; zoom: [number, number]; local?: boolean; bounds?: Bounds; focus?: Bounds; country?: string; outline?: LL[]; metro?: string }; // outline: 미리 줄여 둔 경계 실루엣 (tools/build-outlines.py). metro: 실시간 지하철 노선도 파일 (sector 폴더 기준, metro.ts)
// system: 이 세계가 속한 묶음 (worlds.json 의 systems — 태양계 solar, 듄 dune …). desc: 묶음 시트의 한 줄 설명
// around: 이 세계가 도는 세계 (달 → 지구) — 묶음 카드에서 그 옆에 작게. source: 영화(film)·원작 소설(book)에 나오는 세계 (이야기 묶음)
type WorldMeta = { id: string; name: Text; icon: string; system: string; desc?: Text; around?: string; source?: 'film' | 'book'; sectors: Sector[] };
// 묶음(세계 모음) = 책장의 책 한 권: mine(내가 쓴 이야기)·이름·아이콘·소개. 줄거리·장(章)은 books/<묶음>.json 에 따로 (펼칠 때 받는다)
// 묶음(세계 모음): 이름·아이콘·소개 + guide(작품 안내: 제목 있는 칸마다 항목들) + notice(출처·비공식 안내 한 줄)
// people: 인물 목록 (책별) — 인물 자체(이름·설명)는 entities.json, 여기는 순서와 사는 세계만
type SystemMeta = { mine?: boolean; name: Text; icon: string; desc?: Text; notice?: Text; guide?: { title: Text; items: { icon: string; name: Text; desc: Text }[] }[]; people?: { book: Text; list: { use: string; world?: string }[] }[] };
type Style = { fill?: string; stroke?: string; opacity?: number };
type WorldJson = {
  radiusKm: number;
  surface: [string, string];
  glow: string;
  countries?: string;
  land?: string[];
  border?: string;
  features?: string;
  styles?: Record<string, Style>;
  spin: number;
  radio?: boolean;
  atmosphere?: boolean;
  graticule?: boolean; // false: 경위선을 그리지 않는다 (태양처럼 땅이 없는 세계)
  // 고리: 자전축 pole([경도, 위도], 기본 북극) 둘레의 띠 [안 반지름, 바깥 반지름 (행성 반지름 배), 색, 불투명도]. 뒤쪽 반은 행성 뒤에, 앞쪽 반은 앞에 그린다 (토성·천왕성·해왕성)
  rings?: { pole?: LL; bands: [number, number, string, number][] };
  traffic?: Route[];
  story?: StoryAir; // 이 세계 이야기 속 기본 시간·날씨 (장면 sector.json 의 story 가 우선)
};
type Country = { type: 'Feature'; properties: { iso: string; name: Text }; geometry: any };
type FeatureJson = { name?: Text; kind: string; circle?: [number, number, number]; line?: LL[]; width?: number; desc?: Text; drift?: number }; // desc: 누르면 도감. drift: 자전과 따로 경도 방향으로 흐르는 빠르기 °/초 (목성 띠·금성 구름)
type Feat = { f: FeatureJson; geo: any; el: SVGPathElement };
// 도감 항목: entities.json 의 개체 항목, sector.json 의 info[지명]
// 도감 카드 그림 창 바탕 (분류별 파스텔)
const ART_BG: Record<string, string> = { 랜드마크: '#fbe3c0', 건물: '#f4dccb', 자연: '#d6efc7', 동물: '#fde2cf', 사람: '#fadbe1', 탈것: '#d7e7f7', 구조물: '#e8e1f3', 하늘: '#dbe4fb', 바다: '#cfeef2', 지명: '#efe6d2', 지역: '#efe6d2', 세계: '#e3dcf7', 지형: '#e9e3d6', 흑점: '#fcd9b8' };
// 책 내용 (books/<묶음>.json): summary = 줄거리(남의 작품은 우리 말로 쓴 요약만), chapters = 내가 쓴 이야기의 장. 글 속 [글자](world:… | place:세계/장소 | person:인물) 는 링크
// 인물이 사는 곳: 세계 장면(world+sector) 또는 실내(inside). name 은 버튼에 쓰는 장소 이름
type Home = { world: string; sector?: string; inside?: { key: string; path: string; name: Text; world?: string }; name: string };
// 인물(characters.json): 사람 하나 = 유일한 id('책/사람'), 이름, 모습들(looks = 개체 id, 이야기 순서). 소설 링크는 이 id 로 사람을 부른다
type CharJson = { name: Text; looks: string[] };
type BookJson = { summary?: Text; chapters?: { id: string; title: Text; text: Text }[] };
type DexEntry = { no?: number; name?: Text; title?: Text; emoji?: string; kind?: string; desc?: Text; metro?: boolean; world?: string; enter?: string; fake?: boolean; gender?: 'female' | 'male'; voice?: Voice }; // voice: 도감 ▶ 로 듣는 소리 재료 (voice.ts) // fake: 특징 없는 보행자 — 지역 나라에 맞는 가상 이름을 붙여도 되는 개체 (gender 는 그 이름의 성별). enter: 안으로 들어가는 장면 폴더 (datas/world 기준, sector 와 같은 형식) // metro: 누르면 그 지역 실시간 지하철로 들어가는 입구. world: 그 세계로 가는 칩 (촬영지 → 아라키스)
// 누른 것: 장면 개체(use)·지명(label) 또는 지구본 교통(use + place = 항로 이름). geo = 지금 위치
type Dex = { use?: string; label?: import('./scene').Label; sectorId?: string; place?: Text; moving: boolean; geo?: () => LL | undefined; key?: string };
type Mounted = { scene: Scene; wrap: SVGGElement; clip: SVGClipPathElement; line: SVGPathElement; at: number };

const K_MIN = 0.7;
const K_MAX = 30000; // 독도처럼 아주 작은 섬도 화면에 채울 수 있게
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
// 태양 직하점 [경도, 위도] — 천문 연감 근사식 (오차 0.01° 수준). n = J2000.0 이후 일수
const subsolar = (ms: number): LL => {
  const n = ms / 86400000 - 10957.5;
  const rad = Math.PI / 180;
  const g = (357.528 + 0.9856003 * n) * rad;
  const lam = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / rad;
  return [wrap(ra - (280.46061837 + 360.98564736629 * n)), Math.asin(Math.sin(eps) * Math.sin(lam)) / rad];
};
const unit = ([lon, lat]: LL) => {
  const a = (lon * Math.PI) / 180, b = (lat * Math.PI) / 180;
  return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)] as const;
};
const flagOf = (iso?: string) => (iso && /^[A-Z]{2}$/.test(iso) ? String.fromCodePoint(...[...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
// 언어와 상관없이 같은 값 (색 고르기·중복 판정 키)
const ko = (v: Text | undefined) => (v == null ? '' : typeof v === 'string' ? v : v.ko ?? Object.values(v)[0] ?? '');
// 검색용: 모든 언어 이름을 한 줄로
const allText = (v: Text | undefined) => (v == null ? '' : typeof v === 'string' ? v : Object.values(v).join(' '));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// 낮밤: 화면 중심의 현지 태양시(UTC + 경도/15) → 색조와 --night(창문·가로등 불빛)
type Phase = 'dawn' | 'morning' | 'day' | 'sunset' | 'dusk' | 'night';
type TimeMode = 'auto' | 'random' | Phase; // random: 일정 간격으로 시간대가 저절로 바뀜
type Weather = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog';
const WEATHERS: Record<Weather, { icon: string; label: string }> = {
  clear: { icon: '☀️', label: 'clear' },
  cloudy: { icon: '☁️', label: 'cloudy' },
  rain: { icon: '🌧️', label: 'rain' },
  storm: { icon: '⛈️', label: 'storm' },
  snow: { icon: '❄️', label: 'snow' },
  fog: { icon: '🌫️', label: 'fog' },
};
// 날씨 → 그림 안 변수 세기 (0~1). 이슬비면 일부만 우산, 폭풍이면 거의 모두 — 개체마다 --r 과 견준다
const WX_VARS: Record<Weather, { rain: number; snow: number; wind: number }> = {
  clear: { rain: 0, snow: 0, wind: 0.15 },
  cloudy: { rain: 0, snow: 0, wind: 0.35 },
  rain: { rain: 0.55, snow: 0, wind: 0.35 },
  storm: { rain: 0.95, snow: 0, wind: 0.95 },
  snow: { rain: 0, snow: 0.8, wind: 0.25 },
  fog: { rain: 0, snow: 0, wind: 0 },
};
const PHASES: Record<Phase, { tint: string; op: number; night: number; icon: string; label: string }> = {
  dawn: { tint: '#ffb38a', op: 0.2, night: 0.4, icon: '🌅', label: 'dawn' },
  morning: { tint: '#ffe6b0', op: 0.1, night: 0, icon: '🌤️', label: 'morning' },
  day: { tint: '#ffffff', op: 0, night: 0, icon: '☀️', label: 'day' },
  sunset: { tint: '#ff9257', op: 0.24, night: 0.25, icon: '🌇', label: 'sunset' },
  dusk: { tint: '#5d4fb0', op: 0.4, night: 0.85, icon: '🌆', label: 'dusk' },
  night: { tint: '#1c2a78', op: 0.55, night: 1, icon: '🌙', label: 'night' },
};
type WeatherMode = Weather | 'random' | 'live'; // live: 화면 중심의 지금 실제 날씨 (Open-Meteo)
const ENV_KEY = 'world.env';
const LANG_KEY = 'world.lang';
const SEED_KEY = 'world.seed'; // 가상 이름 seed (처음 온 사람은 무작위로 정해 저장)
const ENV_SHUFFLE_MS = 30000; // 랜덤 시간·날씨가 바뀌는 간격
// 지역 나라(sector.country) → 가상 이름 언어 (FakerAPI). 맞는 언어가 없는 나라(케냐·캄보디아·모로코)는 이름을 붙이지 않는다
const FAKE_LOCALE: Record<string, string> = {
  KR: 'ko_KR', KP: 'ko_KR', JP: 'ja_JP', CN: 'zh_CN', TW: 'zh_TW', US: 'en_US', CA: 'en_CA', GB: 'en_GB', AU: 'en_AU', NZ: 'en_NZ', ZA: 'en_ZA', IN: 'en_IN', AQ: 'en_US',
  FR: 'fr_FR', DE: 'de_DE', CH: 'de_CH', IT: 'it_IT', ES: 'es_ES', MX: 'es_PE', PE: 'es_PE', BR: 'pt_BR', NL: 'nl_NL', GR: 'el_GR', IS: 'is_IS', NO: 'nb_NO', RU: 'ru_RU',
  TR: 'tr_TR', IR: 'fa_IR', SA: 'ar_SA', AE: 'ar_SA', EG: 'ar_EG', JO: 'ar_JO', TH: 'th_TH', VN: 'vi_VN',
};
// 지역에 내려앉을 때 사람 키 = 화면 폭 × 이 값 (화면 폭 1280 → 약 19px, 휴대폰 390 → 6px: 예전 '지역 전체가 꼭 차는' 줌의 보통 크기)
const PERSON_PX = 0.015;
// 책 속 링크로 장소에 갈 때 기본보다 더 가까이 / 만나러 간 인물을 따라갈 때 내려앉은 줌의 배수
const LINK_CLOSER = 1.3;
const MEET_CLOSER = 2.5;
const TOUR_STAY_MS = 25000; // 자동 여행: 한 지역에 머무는 시간
// 가만히 둘 때 지구본이 도는 빠르기 = world.json 의 spin × 배율. 슬라이더 0~100 → 배율 0~3 (제곱: 느린 쪽을 섬세하게)
const spinX = (v: number) => 3 * (v / 100) ** 2;
const spinLabel = (v: number) => (v <= 0 ? `⏸️ ${t('stop')}` : `${spinX(v) < 0.35 ? '🐌' : spinX(v) < 1.3 ? '🐢' : '🐇'} ×${spinX(v).toFixed(2)}`);
const isTime = (t: unknown): t is TimeMode => t === 'auto' || t === 'random' || (typeof t === 'string' && t in PHASES);
const isWeather = (x: unknown): x is WeatherMode => x === 'random' || x === 'live' || (typeof x === 'string' && x in WEATHERS);
const pickOther = <T>(a: T[], cur: T) => pick(a.filter((x) => x !== cur)) ?? cur;
const solarHour = (lon: number, now = new Date()) => (((now.getUTCHours() + now.getUTCMinutes() / 60 + lon / 15) % 24) + 24) % 24;
const phaseOf = (h: number): Phase => (h < 5 ? 'night' : h < 6.5 ? 'dawn' : h < 9 ? 'morning' : h < 17 ? 'day' : h < 18.5 ? 'sunset' : h < 20 ? 'dusk' : 'night');

export default (win: Window) => {
  const w = win as Win;
  // SSR(dom-parser 의 가짜 window)에는 performance 가 없다 → 빌드 때 페이지를 미리 그리다 죽지 않게 Date 로 대신
  const now = () => (w.performance ? w.performance.now() : Date.now());
  const existing = w.customElements.get(tagName);
  if (existing) return tagName;

  @elementDefine(tagName, { window: w })
  class WorldPage extends w.HTMLElement {
    @onConnectedBefore
    @innerHtml((c, helper) => helper.$w.document.querySelector('title'), { valueKey: 'titleBody' })
    @attribute((c, helper) => helper.$w.document.querySelector('meta[property="og:title"]'), 'content', { valueKey: 'ogTitle' })
    @attribute((c, helper) => helper.$w.document.querySelector('meta[name="description"]'), 'content', { valueKey: 'desc' })
    @attribute((c, helper) => helper.$w.document.querySelector('meta[property="og:description"]'), 'content', { valueKey: 'ogDesc' })
    setPageMeta() {
      return {
        titleBody: '작은 지구 | @dooboostore',
        ogTitle: '작은 지구 | @dooboostore',
        desc: '지구·달·화성을 천천히 돌리며 각 나라의 일상을 구경하고, 그곳의 라디오를 들어보세요.',
        ogDesc: '지구·달·화성을 천천히 돌리며 각 나라의 일상을 구경하고, 그곳의 라디오를 들어보세요.',
      };
    }

    private router?: Router;
    // 카메라: 화면 중심의 경위도 + 줌(k=1 이면 천체 전체가 화면에)
    private lon = 127.5;
    private lat = 28;
    private k = 1;
    private target: View | null = null;
    private W = 800;
    private H = 600;
    private R0 = 300;
    private last = 0;
    private lastInteract = 0;
    private dirty = true;
    private pointers = new Map<number, { x: number; y: number; moved: number; t: number }>();
    private lastTap?: { x: number; y: number; t: number };
    private lastPointerType = 'mouse';

    private worlds: WorldMeta[] = [];
    private systems: Record<string, SystemMeta> = {};
    private worldId = 'earth';
    private world?: WorldJson;
    private loadToken = 0;
    private sectors: Sector[] = [];
    private countries: Country[] = [];
    private countryEls: SVGPathElement[] = [];
    private feats: Feat[] = [];
    private markerEls = new Map<string, SVGGElement>();
    private registry?: EntityRegistry;
    private traffic?: Traffic;
    private scenes = new Map<string, Promise<Scene>>();
    private mounted = new Map<string, Mounted>();
    // 불러오는 중인 장면: 경계선을 먼저 그려 두고(boundary.json 은 작다) 장면이 붙으면 그 선을 넘겨준다
    private pending = new Map<string, { line: SVGPathElement; boundary?: any }>();
    // 날아가는 목적지 장면: 아직 작게 보여도 비행 시작부터 미리 불러온다 (손으로 움직이면 해제)
    private wantId?: string;
    private me?: LonLat;
    private toastTimer = 0;
    private storyTime = false; // 지금 시간대가 이야기 속 그 당시 값이다 (📖)
    private storyWx = false; // 지금 날씨가 이야기 속 그 당시 값이다 (지구 밖 실시간)
    private timeMode: TimeMode = 'auto';
    private weather: WeatherMode = 'live';
    private liveWx?: { key: string; at: number; wx: Weather }; // 실시간 날씨 (1° 칸 · 15분 캐시)
    private rndPhase: Phase = 'day'; // random 일 때 지금 고른 값
    private rndWeather: Weather = 'clear';
    private proj = geoOrthographic().clipAngle(90).precision(0.6);
    private path = geoPath(this.proj);
    private lastUrl = '';

    private here?: Country;
    private hereFeat?: FeatureJson;
    private placeTimer = 0;

    // 라디오
    // 라디오: "재생 중인 방송"(playing)과 "보고 있는 나라의 목록"(stations)은 따로 — 섞이면 목록에 없는 방송이 나오는 버그가 생긴다
    private radioOn = false;
    private pinned = false; // 📌 고정: 나라를 옮겨도 자동으로 바꾸지 않는다
    private playing?: { s: Station; iso: string; country: string; list: Station[] };
    private stations: Station[] = [];
    private listIso = '';
    private listCountry = '';
    private listToken = 0; // 늦게 도착한 이전 요청 결과는 버린다
    private radioTimer = 0;
    private radioWant?: string; // 맞추려고 기다리는 나라 코드
    private failCount = 0;

    // 요소는 SWC @query 로 (shadow root 에서 찾는 getter)
    @query('#audio') private audioEl!: HTMLAudioElement;
    @query('#boundaries') private boundariesEl!: SVGGElement;
    @query('#btn-env') private btnEnvEl!: HTMLElement;
    @query('#btn-tour') private btnTourEl!: HTMLElement;
    @query('#btn-chase') private btnChaseEl!: HTMLElement;
    @query('#env-globe') private envGlobeEl!: HTMLElement;
    @query('.langs') private langsEl!: HTMLElement;
    @query('#btn-lang') private btnLangEl!: HTMLElement;
    @query('#spin') private spinEl!: HTMLInputElement;
    @query('#spin-label') private spinLabelEl!: HTMLElement;
    @query('#btn-fab') private btnFabEl!: HTMLElement;
    @query('#btn-pin') private btnPinEl!: HTMLElement;
    @query('#btn-radio') private btnRadioEl!: HTMLElement;
    @query('#btn-world') private btnWorldEl!: HTMLElement;
    @query('#countries') private countriesEl!: SVGGElement;
    @query('#entity-defs') private entityDefsEl!: SVGDefsElement;
    @query('#env') private envEl!: HTMLElement;
    @query('#env-cycle') private envCycleEl!: HTMLElement;
    @query('#env-time') private envTimeEl!: HTMLElement;
    @query('#env-weather') private envWeatherEl!: HTMLElement;
    @query('#features') private featuresEl!: SVGGElement;
    @query('#disk-clip-c') private diskClipEl!: SVGCircleElement;
    @query('#rings-back') private ringsBackEl!: SVGGElement;
    @query('#rings-front') private ringsFrontEl!: SVGGElement;
    private drifting = false;
    @query('#glow') private glowEl!: SVGCircleElement;
    @query('#glow-a') private glowAEl!: SVGStopElement;
    @query('#glow-b') private glowBEl!: SVGStopElement;
    @query('#graticule') private graticuleEl!: SVGPathElement;
    @query('#markers') private markersEl!: SVGGElement;
    @query('#me') private meEl!: SVGGElement;
    @query('#place') private placeEl!: HTMLElement;
    @query('#radio-name') private radioNameEl!: HTMLElement;
    @query('#scene-defs') private sceneDefsEl!: SVGDefsElement;
    @query('#scenes') private scenesEl!: SVGGElement;
    @query('#soon') private soonEl!: HTMLElement;
    @query('#loading') private loadingEl!: HTMLElement;
    @query('#info') private infoEl!: HTMLElement;
    @query('#info-title') private infoTitleEl!: HTMLElement;
    @query('#info-kind') private infoKindEl!: HTMLElement;
    @query('#info-art') private infoArtEl!: HTMLElement;
    @query('#info-desc') private infoDescEl!: HTMLElement;
    @query('#info-looks') private infoLooksEl!: HTMLElement;
    @query('#btn-follow') private btnFollowEl!: HTMLElement;
    @query('#btn-metro-go') private btnMetroGoEl!: HTMLElement;
    @query('#btn-world-go') private btnWorldGoEl!: HTMLElement;
    @query('#btn-enter') private btnEnterEl!: HTMLElement;
    @query('#btn-meet') private btnMeetEl!: HTMLElement;
    @query('#inside') private insideEl!: HTMLElement;
    @query('#inside-title') private insideTitleEl!: HTMLElement;
    @query('#inside-body') private insideBodyEl!: HTMLElement;
    @query('#inside-svg') private insideSvgEl!: SVGSVGElement;
    @query('#btn-metro') private btnMetroEl!: HTMLElement;
    @query('#metro') private metroEl!: HTMLElement;
    @query('#metro-title') private metroTitleEl!: HTMLElement;
    @query('#metro-tabs') private metroTabsEl!: HTMLElement;
    @query('#metro-status') private metroStatusEl!: HTMLElement;
    @query('#metro-body') private metroBodyEl!: HTMLElement;
    @query('#metro-svg') private metroSvgEl!: SVGSVGElement;
    @query('#metro-info') private metroInfoEl!: HTMLElement;
    @query('#soon-text') private soonTextEl!: HTMLElement;
    @query('#stage') private stageEl!: SVGSVGElement;
    @query('#stars') private starsEl!: SVGGElement;
    @query('#sky-fx') private skyFxEl!: SVGGElement;
    @query('#stations') private stationsEl!: HTMLElement;
    @query('#stations-list') private stationsListEl!: HTMLElement;
    @query('#stations-title') private stationsTitleEl!: HTMLElement;
    @query('#surface') private surfaceEl!: SVGCircleElement;
    @query('#sun-gran') private sunGranEl!: SVGCircleElement;
    @query('#corona') private coronaEl!: SVGGElement;
    @query('#surface-a') private surfaceAEl!: SVGStopElement;
    @query('#surface-b') private surfaceBEl!: SVGStopElement;
    @query('#tint') private tintEl!: SVGRectElement;
    @query('#toast') private toastEl!: HTMLElement;
    @query('#traffic') private trafficEl!: SVGGElement;
    @query('#night') private nightEl!: SVGGElement;
    @query('.night-shade', { pick: 'all' }) private nightShadeEls!: SVGPathElement[];
    @query('.lights', { pick: 'all' }) private lightEls!: SVGPathElement[];
    @query('#aurora') private auroraLayer!: SVGGElement;
    @query('.aurora-h', { pick: 'all' }) private auroraEls!: SVGGElement[];
    @query('#weather') private weatherEl!: HTMLElement;
    @query('#world-list') private worldListEl!: HTMLElement;
    @query('#shelf-q') private shelfQueryEl!: HTMLInputElement;
    @query('#shelf-tabs') private shelfTabsEl!: HTMLElement;
    @query('#worlds') private worldsEl!: HTMLElement;
    @query('#system') private systemEl!: HTMLElement;
    @query('#system-title') private systemTitleEl!: HTMLElement;
    @query('#system-body') private systemBodyEl!: HTMLElement;
    @query('#btn-book-pin') private btnBookPinEl!: HTMLElement;
    @query('#search') private searchEl!: HTMLElement;
    @query('#search-input') private searchInputEl!: HTMLInputElement;
    @query('#search-list') private searchListEl!: HTMLElement;
    @query('.title') private titleEl!: HTMLElement;
    @query('.wrap') private wrapEl!: HTMLElement;
    @query('#pointer') private pointerEl!: HTMLElement;
    @query('#pointer-ring') private pointerRingEl!: HTMLElement;
    @query('.sheet', { pick: 'all' }) private sheetEls!: HTMLElement[];

    @onConnectedAfter
    async onInit(router: Router) {
      this.router = router;
      if (typeof w.requestAnimationFrame !== 'function' || typeof w.DOMParser !== 'function') return; // SSR
      // 휴대폰 브라우저는 위·아래 막대를 문서 바탕색으로 칠한다 (흰 띠로 보였다) → 월드에 있는 동안만 우주색
      w.document.documentElement.style.background = w.document.body.style.background = '#1d2444';
      let theme = w.document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!theme) w.document.head.append((theme = Object.assign(w.document.createElement('meta'), { name: 'theme-color' })));
      theme.content = '#1d2444';
      this.registry = new EntityRegistry(w, this.entityDefsEl, DATA + 'entities/');
      this.traffic = new Traffic(w, this.registry, this.trafficEl, this.auroraLayer);
      this.resize();

      // 저장된 시간·날씨 → URL 파라미터가 있으면 그게 우선 (공유 링크로 들어온 경우)
      try {
        const saved = JSON.parse(w.localStorage.getItem(ENV_KEY) ?? 'null');
        if (isTime(saved?.time)) this.timeMode = saved.time;
        if (isWeather(saved?.weather)) this.weather = saved.weather;
        if (typeof saved?.globe === 'boolean') this.globeWx = saved.globe;
        if (typeof saved?.quake === 'boolean') this.quake = saved.quake;
        if (typeof saved?.night === 'boolean') this.nightOn = saved.night;
        if (typeof saved?.aurora === 'boolean') this.auroraOn = saved.aurora;
        if (typeof saved?.spin === 'number') this.spin = clamp(saved.spin, 0, 100);
      } catch {
        /* 기본값 */
      }
      try {
        const r = JSON.parse(w.localStorage.getItem('world.radio') ?? 'null');
        if (r?.pinned && r.s?.url) {
          this.pinned = true;
          this.playing = { s: r.s, iso: r.iso, country: r.country, list: [r.s] }; // 재생은 사용자가 ▶ 를 눌러야 (자동재생 정책)
        }
      } catch {
        /* 기억 없음 */
      }
      const q = new URLSearchParams(w.location.search);
      // 언어: 주소(lang=) → 저장한 것 → 브라우저 언어 → 한국어
      {
        let saved: string | null = null;
        try {
          saved = w.localStorage.getItem(LANG_KEY);
        } catch {
          /* 없음 */
        }
        const nav = (w.navigator?.language ?? '').slice(0, 2);
        const pickL = [q.get('lang'), saved, nav].find(isLang);
        setLang(pickL ?? 'ko');
      }
      const num = (k: string) => (q.get(k) != null && q.get(k) !== '' && isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
      const tq = q.get('t');
      if (isTime(tq)) this.timeMode = tq;
      const wx = q.get('wx');
      if (isWeather(wx)) this.weather = wx;
      this.onEnvShuffle();
      // 가상 이름 seed: 주소(seed=) → 저장한 것 → 처음이면 무작위로 정해 저장. 주소에는 늘 박아 둔다 (공유하면 같은 이름)
      {
        const ok = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined);
        let saved: number | undefined;
        try {
          saved = ok(Number(w.localStorage.getItem(SEED_KEY)));
        } catch {
          /* 없음 */
        }
        this.fakeSeed = ok(num('seed')) ?? saved ?? 1 + Math.floor(Math.random() * 99999);
        try {
          w.localStorage.setItem(SEED_KEY, String(this.fakeSeed));
        } catch {
          /* 저장 안 됨 — 이번만 */
        }
      }
      const lat = num('lat'), lon = num('lon'), z = num('z');
      const view = lat != null && lon != null ? { lat: clamp(lat, -85, 85), lon: wrap(lon), k: clamp(z ?? 1, K_MIN, K_MAX) } : undefined;

      try {
        const index: { systems: Record<string, SystemMeta>; worlds: WorldMeta[] } = await (await w.fetch(DATA + 'worlds.json')).json();
        this.worlds = index.worlds;
        this.systems = index.systems;
        this.renderWorldMenu();
        this.applyLang();
        const id = this.worlds.some((it) => it.id === q.get('w')) ? q.get('w')! : 'earth';
        await this.loadWorld(id, view);
        if (view) this.lastInteract = now(); // 공유 링크로 들어왔으면 5초(손 뗀 뒤와 같은 대기) 그 자리를 보여 주고 자전
        const ms = this.sectors.find((s) => s.id === q.get('metro') && s.metro);
        if (ms) this.openMetro(ms, q.get('line') ?? undefined); // 지하철 화면을 공유받은 링크
        const inq = q.get('in');
        if (inq) this.openInsideLink(inq.split('|').filter(Boolean)); // 실내를 공유받은 링크
        // 비추던 것을 공유받은 링크: 인물이면 찾아가 따라가고, 장소면 그 장소를 가리킨다
        const fq = q.get('focus') ?? '';
        if (fq.startsWith('person:')) {
          const use = fq.slice(7);
          void this.findHome(use).then((home) => home && this.meet(use, home));
        } else if (fq.startsWith('place:')) {
          const v = fq.slice(6), j = v.indexOf('/');
          if (j > 0) w.setTimeout(() => this.pointPlace(v.slice(0, j), v.slice(j + 1)), 800);
        }
        // 도감을 공유받은 링크: 그 도감을 연다 (책·장소를 먼저 열고 나서 그 위에)
        const dq = q.get('dex');
        if (dq) w.setTimeout(() => void this.loadDex().then((m) => m.has(dq) && this.showInfo({ use: dq, moving: false })), 1200);
        // 펼친 책을 공유받은 링크: 같은 책·칸·고정·읽던 위치
        const bk = q.get('book');
        if (bk && this.systems[bk]) {
          const [rt, bt] = (q.get('bt') ?? '').split('.');
          if (rt === 'summary' || rt === 'story') this.readTab = rt;
          if (bt === 'guide' || bt === 'places' || bt === 'people') this.bookTab = bt;
          this.bookOpen = bk; // openSystem 이 칸을 처음 상태로 되돌리지 않게
          if (q.get('pin') === '1') this.setBookPin(true);
          const bs = num('bs');
          await this.openSystem(bk);
          if (bs != null) {
            const b = this.systemBodyEl;
            b.scrollTop = clamp(bs, 0, 1) * (b.scrollHeight - b.clientHeight);
          }
        }
      } catch (e) {
        console.error('[world] 데이터 로드 실패', e);
        this.setPlace(t('loadFail'));
      }
    }

    // 🌠 하늘에 지나가는 것: 별똥별(자주·빠르게)과 혜성(드물게·천천히). 우주가 화면에 보일 때만 (지구본이 화면을 다 덮으면 쉰다)
    private cometUntil = 0;
    @setInterval(1000)
    onSkyTick() {
      if (!this.W || w.document.hidden || w.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      if (this.R0 * this.k > Math.hypot(this.W, this.H) / 2) return; // 지구본이 화면을 다 덮었다
      if (Math.random() < 0.22) this.shoot(false);
      if (now() > this.cometUntil && Math.random() < 1 / 40) this.shoot(true);
    }
    private shoot(comet: boolean) {
      const ns = (tag: string) => w.document.createElementNS(SVGNS, tag);
      const { W, H } = this;
      // 화면 가장자리 근처에서 시작해 비스듬히 가로지른다
      const fromLeft = Math.random() < 0.5;
      const x = fromLeft ? Math.random() * W * 0.5 : W * (0.5 + Math.random() * 0.5);
      const y = Math.random() * H * (comet ? 0.8 : 0.5);
      const rad = ((comet ? 8 + Math.random() * 20 : 20 + Math.random() * 30) * Math.PI) / 180; // 아래로 기운 각도
      const len = comet ? Math.max(W, H) * (0.5 + Math.random() * 0.3) : 140 + Math.random() * 160; // 움직이는 거리
      const dx = Math.cos(rad) * len * (fromLeft ? 1 : -1), dy = Math.sin(rad) * len;
      const tail = comet ? 90 + Math.random() * 60 : 50 + Math.random() * 40;
      const g = ns('g');
      g.setAttribute('class', comet ? 'comet' : 'meteor');
      // 꼬리는 진행 반대쪽으로 가늘어지는 삼각형, 머리는 밝은 점 (혜성은 빛무리까지)
      const rot = (Math.atan2(dy, dx) * 180) / Math.PI;
      const body = ns('g');
      body.setAttribute('transform', `rotate(${rot.toFixed(1)})`);
      const tl = ns('path');
      const wid = comet ? 3.2 : 1.1;
      tl.setAttribute('d', `M0 ${-wid}L${-tail} 0L0 ${wid}Z`);
      tl.setAttribute('fill', comet ? 'url(#comet-tail)' : 'url(#meteor-tail)');
      body.appendChild(tl);
      if (comet) {
        const halo = ns('circle');
        halo.setAttribute('r', '7');
        halo.setAttribute('fill', 'url(#comet-halo)');
        body.appendChild(halo);
      }
      const head = ns('circle');
      head.setAttribute('r', comet ? '2.2' : '1.2');
      head.setAttribute('fill', comet ? '#eaf6ff' : '#fff');
      body.appendChild(head);
      g.appendChild(body);
      this.skyFxEl.appendChild(g);
      const dur = comet ? 16000 + Math.random() * 8000 : 700 + Math.random() * 600;
      if (comet) this.cometUntil = now() + dur + 20000;
      const a = g.animate(
        [
          { transform: `translate(${x}px, ${y}px)`, opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { opacity: comet ? 1 : 0.9, offset: comet ? 0.85 : 0.7 },
          { transform: `translate(${x + dx}px, ${y + dy}px)`, opacity: 0 },
        ],
        { duration: dur, easing: comet ? 'linear' : 'ease-in' },
      );
      a.onfinish = () => g.remove();
    }

    @onDisconnected
    onGone() {
      w.document.documentElement.style.background = w.document.body.style.background = '';
      w.document.querySelector('meta[name="theme-color"]')?.remove();
      w.clearTimeout(this.placeTimer);
      w.clearTimeout(this.radioTimer);
      w.clearTimeout(this.toastTimer);
      w.clearTimeout(this.metroTimer);
      [...this.mounted.keys()].forEach((id) => this.unmount(id));
      this.audioEl?.pause();
    }

    // 화면 크기 — SWC @resizeObserver
    @resizeObserver('#stage')
    onStageResize() {
      this.resize();
    }

    private resize() {
      const r = this.stageEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.W = r.width;
      this.H = r.height;
      this.R0 = Math.min(this.W, this.H) * 0.42;
      // 별: 절반은 저마다 다른 빠르기로 깜빡이고, 몇 개는 십자로 반짝인다 (빛깔도 살짝 푸르거나 노랗게)
      let html = '';
      const tint = () => pick(['#ffffff', '#ffffff', '#ffffff', '#cfe0ff', '#fff1c9']);
      for (let i = 0; i < 160; i++) {
        const tw = Math.random() < 0.5 ? ` class="tw" style="animation-duration:${(3 + Math.random() * 5).toFixed(1)}s;animation-delay:${(-Math.random() * 8).toFixed(2)}s"` : '';
        html += `<circle cx="${(Math.random() * this.W).toFixed(1)}" cy="${(Math.random() * this.H).toFixed(1)}" r="${(Math.random() * 1.1 + 0.3).toFixed(2)}" opacity="${(Math.random() * 0.6 + 0.3).toFixed(2)}" fill="${tint()}"${tw}/>`;
      }
      for (let i = 0; i < 9; i++) {
        const r = 2.5 + Math.random() * 2.5;
        html += `<g transform="translate(${(Math.random() * this.W).toFixed(1)} ${(Math.random() * this.H).toFixed(1)})"><path class="spark" d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z" fill="${tint()}" style="animation-duration:${(4 + Math.random() * 4).toFixed(1)}s;animation-delay:${(-Math.random() * 8).toFixed(2)}s"/></g>`;
      }
      this.starsEl.innerHTML = html;
      this.dirty = true;
    }

    // ---------------- 세계 (지구 · 달 · 화성) ----------------
    private get meta() {
      return this.worlds.find((it) => it.id === this.worldId)!;
    }

    // 고리: 축 n 에 수직인 원(반지름 s·R)을 정사영 → 타원. 깊이(화면 쪽 +)로 앞·뒤 반을 나눠 뒤 반은 행성 뒤, 앞 반은 행성 앞에 그린다
    private renderRings(R: number, k: number) {
      const rings = this.world?.rings;
      const show = !!rings && k < 12;
      this.ringsBackEl.style.display = this.ringsFrontEl.style.display = show ? '' : 'none';
      if (!show) return;
      const [plon, plat] = rings!.pole ?? [0, 90];
      const [l, f] = geoRotation(this.proj.rotate() as [number, number, number])([plon, plat]).map((d) => (d * Math.PI) / 180);
      const n = [Math.cos(f) * Math.sin(l), Math.sin(f), Math.cos(f) * Math.cos(l)]; // x 오른쪽, y 위, z 화면 쪽
      const h = Math.hypot(n[0], n[1]);
      const u = h > 1e-6 ? [n[1] / h, -n[0] / h, 0] : [1, 0, 0];
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const [cx, cy] = this.camCenter;
      const pt = (s: number, t: number) => `${(cx + R * s * (u[0] * Math.cos(t) + v[0] * Math.sin(t))).toFixed(1)} ${(cy - R * s * (u[1] * Math.cos(t) + v[1] * Math.sin(t))).toFixed(1)}`;
      const half = (r1: number, r2: number, a: number) => {
        const out: string[] = [], inn: string[] = [];
        for (let i = 0; i <= 48; i++) {
          const t = a + (Math.PI * i) / 48;
          out.push(pt(r2, t));
          inn.unshift(pt(r1, t));
        }
        return `M${out.join('L')}L${inn.join('L')}Z`;
      };
      // sin t · v_z > 0 인 반이 앞
      const front = v[2] >= 0 ? 0 : Math.PI;
      const draw = (g: SVGGElement, a: number) => {
        const bands = rings!.bands;
        while (g.children.length < bands.length) g.appendChild(w.document.createElementNS(SVGNS, 'path'));
        while (g.children.length > bands.length) g.lastElementChild!.remove(); // 세계를 바꿨을 때 남은 띠
        bands.forEach(([r1, r2, fill, op], i) => {
          const p = g.children[i] as SVGPathElement;
          p.setAttribute('d', half(r1, r2, a));
          p.setAttribute('fill', fill);
          p.setAttribute('opacity', String(op));
        });
      };
      draw(this.ringsBackEl, front + Math.PI);
      draw(this.ringsFrontEl, front);
    }

    private makeFeat(f: FeatureJson): Feat {
      const st = this.world!.styles?.[f.kind] ?? {};
      const el = w.document.createElementNS(SVGNS, 'path') as SVGPathElement;
      el.setAttribute('class', 'feat' + (f.line ? ' line' : ''));
      if (f.line) {
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', st.stroke ?? '#000');
      } else {
        el.setAttribute('fill', st.fill ?? 'none');
        if (st.stroke) el.setAttribute('stroke', st.stroke);
      }
      if (st.opacity != null) el.setAttribute('opacity', String(st.opacity));
      this.featuresEl.appendChild(el);
      const geo = f.circle ? geoCircle().center([f.circle[0], f.circle[1]]).radius(f.circle[2]).precision(3)() : { type: 'LineString', coordinates: f.line };
      return { f, geo, el };
    }

    private async loadWorld(id: string, view?: View) {
      const token = ++this.loadToken;
      const meta = this.worlds.find((it) => it.id === id)!;
      const world: WorldJson = await (await w.fetch(`${DATA}worlds/${id}/world.json`)).json();
      const countries: Country[] = world.countries ? (await (await w.fetch(`${DATA}worlds/${id}/${world.countries}`)).json()).features : [];
      const features: FeatureJson[] = world.features ? (await (await w.fetch(`${DATA}worlds/${id}/${world.features}`)).json()).features : [];
      if (token !== this.loadToken) return; // 그 사이 다른 세계를 골랐다

      [...this.mounted.keys()].forEach((it) => this.unmount(it));
      this.scenes.clear();
      this.worldId = id;
      this.world = world;
      this.sectors = meta.sectors;
      this.countries = countries;
      this.here = undefined;
      this.hereFeat = undefined;

      this.surfaceAEl.setAttribute('stop-color', world.surface[0]);
      this.surfaceBEl.setAttribute('stop-color', world.surface[1]);
      this.glowAEl.setAttribute('stop-color', world.glow);
      this.glowBEl.setAttribute('stop-color', world.glow);
      this.wrapEl.dataset.world = id;
      this.btnWorldEl.textContent = meta.icon;
      this.titleEl.textContent = t('littleWorld', tr(meta.name));

      const ns = (tag: string) => w.document.createElementNS(SVGNS, tag);
      const cg = this.countriesEl;
      cg.replaceChildren();
      this.countryEls = countries.map((c) => {
        const p = ns('path') as SVGPathElement;
        p.setAttribute('class', 'country');
        p.setAttribute('fill', world.land![Math.abs(hash(c.properties.iso + ko(c.properties.name))) % world.land!.length]);
        p.setAttribute('stroke', world.border!);
        cg.appendChild(p);
        return p;
      });

      this.featuresEl.replaceChildren();
      this.feats = features.map((f) => this.makeFeat(f));
      this.drifting = features.some((f) => f.drift);
      // 태양: 실시간 흑점(NOAA)이 오면 그림용 흑점을 갈아끼운다 (실패하면 features.json 그대로)
      if (id === 'sun')
        liveSunspots(w).then((rs) => {
          if (!rs?.length || token !== this.loadToken) return;
          this.feats.filter(({ f }) => f.kind === 'spot').forEach(({ el }) => el.remove());
          this.feats = [...this.feats.filter(({ f }) => f.kind !== 'spot'), ...rs.flatMap((r) => r.circles.map((c) => this.makeFeat({ kind: 'spot', name: r.name, desc: r.desc, circle: c })))];
          this.dirty = true;
        });

      const mg = this.markersEl;
      mg.replaceChildren();
      this.markerEls.clear();
      for (const s of this.sectors) {
        const top = id === 'earth' && !s.id.includes('/');
        // 국가 코드는 sector 의 country (섬·해안 도시는 110m 국가 폴리곤 밖이라 위치로는 못 찾는다)
        const ciso = id === 'earth' ? (s.country ?? countries.find((c) => geoContains(c, [s.geo.lon, s.geo.lat]))?.properties.iso) : undefined;
        if (ciso) this.isoOf.set(s.id, ciso);
        const iso = top ? ciso : undefined;
        const m = ns('g') as SVGGElement;
        m.setAttribute('class', 'marker' + (top ? ' top' : ''));
        m.setAttribute('data-id', s.id);
        m.innerHTML = this.markerHtml(s, top, iso);
        mg.appendChild(m);
        this.markerEls.set(s.id, m);
      }

      this.live = {};
      // 지구: 장식 구름·태풍은 그리지 않고, 실시간이 오면 그리고 실패해야 장식을 깐다 (처음부터 있으면 한국 근처 장식이 팍 튐)
      const weatherish = (r: Route) => r.use === 'globe/cloud.svg' || r.use === 'globe/typhoon' || r.use === 'globe/iss.svg';
      if (this.traffic) this.traffic.enter = await this.enterNames();
      this.traffic?.set(id === 'earth' ? (world.traffic ?? []).filter((r) => !weatherish(r)) : world.traffic ?? [], world.radiusKm);
      // 실시간이 캐시로 먼저 와 있으면 Traffic 보다 먼저 도착해 유실된다 → 여기서 한 번 깔아 둔다
      this.applyTraffic();
      if (id === 'earth') this.loadLive();
      const v = view ?? { lon: id === 'earth' ? 127.5 : this.lon, lat: id === 'earth' ? 28 : 15, k: 1 };
      Object.assign(this, { lon: v.lon, lat: v.lat, k: v.k, target: null });
      this.renderWorldMenu();
      // 세계를 바꾼 직후에는 자전 중이어도 HUD 가 이전 세계 이름을 들고 있지 않게 즉시 갱신한다
      this.updatePlace();
      this.dirty = true;
    }

    private markerHtml(s: Sector, top: boolean, iso?: string) {
      const soon = !top && !s.local ? `<tspan class="soon-tag" dx="5">${t('soonTag')}</tspan>` : '';
      return `<circle r="${top ? 3.5 : 3}"/><text y="-9">${flagOf(iso)} ${esc(tr(s.name))}${soon}</text>`;
    }

    // ---------------- 🌐 언어 ----------------
    // 바꾸면 화면 문구(data-t*) · 마커 · 장면 지명 · 열린 시트 · 지금 장소를 그 자리에서 다시 쓴다 (데이터는 이미 { ko, en, zh } 로 들고 있다)
    @event('#btn-lang', 'click')
    onLangToggle() {
      this.langsEl.classList.toggle('open');
    }

    @eventDelegate('.lang-menu button', 'click')
    onPickLang(e: MouseEvent) {
      const l = (e.target as Element).closest<HTMLElement>('[data-lang]')?.dataset.lang;
      this.langsEl.classList.remove('open');
      if (!isLang(l) || l === getLang()) return;
      setLang(l);
      try {
        w.localStorage.setItem(LANG_KEY, l);
      } catch {
        /* 이번 화면에만 */
      }
      this.applyLang();
      this.writeUrl();
    }

    private applyLang() {
      const root = this.shadowRoot ?? w.document;
      root.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t!)));
      root.querySelectorAll<HTMLElement>('[data-t-title]').forEach((el) => (el.title = t(el.dataset.tTitle!)));
      root.querySelectorAll<HTMLInputElement>('[data-t-placeholder]').forEach((el) => (el.placeholder = t(el.dataset.tPlaceholder!)));
      root.querySelectorAll<HTMLElement>('.lang-menu [data-lang]').forEach((el) => el.classList.toggle('on', el.dataset.lang === getLang()));
      this.btnLangEl.textContent = LANGS.find((l) => l.id === getLang())!.label;
      w.document.documentElement.lang = getLang() === 'zh' ? 'zh-CN' : getLang();
      if (!this.meta) return;
      this.titleEl.textContent = t('littleWorld', tr(this.meta.name));
      for (const s of this.sectors) {
        const m = this.markerEls.get(s.id);
        const top = this.worldId === 'earth' && !s.id.includes('/');
        if (m) m.innerHTML = this.markerHtml(s, top, top ? this.isoOf.get(s.id) : undefined);
      }
      this.mounted.forEach((m) => m.scene.relabel());
      this.renderWorldMenu();
      if (this.bookOpen && this.systemEl.classList.contains('show')) {
        // 펼친 책도 새 언어로 (요약·내용 탭, 줄거리) — 읽던 자리는 비율로 지킨다 (언어마다 글 길이가 달라서)
        const el = this.systemBodyEl, f = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
        void this.openSystem(this.bookOpen).then(() => (el.scrollTop = f * (el.scrollHeight - el.clientHeight)));
      }
      this.btnTourEl.title = this.touring ? t('tourOff') : t('tourOn');
      this.btnChaseEl.title = this.chasing ? t('chaseOff') : t('chaseOn');
      this.sheetKey = '';
      if (this.stationsEl.classList.contains('show')) this.renderStations();
      if (this.searchEl.classList.contains('show')) this.renderSearch();
      if (this.infoEl.classList.contains('show') && this.infoPick) this.showInfo(this.infoPick);
      this.updatePlace(); // 장소 이름 · 하늘과 날씨 시트(applyTime)
    }

    // 세계 메뉴: 묶음마다 카드 한 장. 지금 묶음은 세계들을 실제 순서대로 궤도처럼 펼치고, 다른 묶음은 대표 행성 + 요약 카드로 접는다 (누르면 그 묶음 시트)
    // 행성 그림은 각 세계 world.json(surface·glow·land·rings·띠 style)으로 그린다
    private worldJsons = new Map<string, WorldJson>();
    private svgSeq = 0;
    private async loadWorldJsons(ids: string[]) {
      await Promise.all(
        ids.filter((id) => !this.worldJsons.has(id)).map(async (id) => {
          try {
            this.worldJsons.set(id, await (await w.fetch(`${DATA}worlds/${id}/world.json`)).json());
          } catch {
            /* 그림 없이 */
          }
        }),
      );
    }
    // 크기: 반지름을 로그로 눌러 대충 느껴지게 (명왕성 18 ~ 목성 42px)
    private ballPx = (id: string) => clamp(Math.round(16 + 14 * Math.log10((this.worldJsons.get(id)?.radiusKm ?? 6000) / 1000)), 18, 46);
    // 행성 썸네일: 그 세계의 진짜 지형(features.json · 지구는 국경)을 작은 정사영 지구본에 그린다 — 띠·사구·크레이터·바다/땅이 그대로 보인다
    private worldFeats = new Map<string, { feats: FeatureJson[]; land?: Country[] }>();
    private thumbInner = new Map<string, string>();
    private async loadWorldFeats(ids: string[]) {
      await Promise.all(
        ids.filter((id) => !this.worldFeats.has(id)).map(async (id) => {
          const wj = this.worldJsons.get(id);
          const get = async (f?: string) => (f ? (await (await w.fetch(`${DATA}worlds/${id}/${f}`)).json()).features : []);
          try {
            this.worldFeats.set(id, { feats: await get(wj?.features), land: wj?.countries ? await get(wj.countries) : undefined });
          } catch {
            this.worldFeats.set(id, { feats: [] });
          }
        }),
      );
    }
    private planetInner(id: string) {
      const hit = this.thumbInner.get(id);
      if (hit != null) return hit;
      const wj = this.worldJsons.get(id);
      const fd = this.worldFeats.get(id);
      if (!wj || !fd) return '';
      // 북반구 쪽에서 비스듬히 본다 (극관·띠·방어벽 산맥이 보이게). 반지름 1, 가운데 0,0
      const proj = geoOrthographic().scale(1).translate([0, 0]).rotate([-15, -22]).clipAngle(90).precision(1);
      const path = geoPath(proj);
      const rad = Math.PI / 180;
      let o = '';
      if (fd.land?.length) o += `<path d="${path({ type: 'FeatureCollection', features: fd.land } as any) ?? ''}" fill="${wj.land?.[0] ?? '#cde8a8'}" stroke="${wj.border ?? '#9ab87a'}" stroke-width="0.02"/>`;
      // 작은 크레이터가 수백 개면 무거워서, 반지름 1.2° 넘는 원과 모든 선(띠·산맥·협곡)만
      for (const f of fd.feats) {
        const st = wj.styles?.[f.kind];
        if (!st) continue;
        if (f.circle && f.circle[2] < 1.2) continue;
        const d = path((f.circle ? geoCircle().center([f.circle[0], f.circle[1]]).radius(f.circle[2]).precision(4)() : { type: 'LineString', coordinates: f.line }) as any);
        if (!d) continue;
        const op = st.opacity != null ? ` opacity="${st.opacity}"` : '';
        o += f.line
          ? `<path d="${d}" fill="none" stroke="${st.stroke ?? '#000'}" stroke-width="${Math.max(0.025, (f.width ?? 1) * rad).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"${op}/>`
          : `<path d="${d}" fill="${st.fill ?? 'none'}"${st.stroke ? ` stroke="${st.stroke}" stroke-width="0.015"` : ''}${op}/>`;
      }
      this.thumbInner.set(id, o);
      return o;
    }
    private planetSvg(id: string, px: number) {
      const wj = this.worldJsons.get(id);
      const [a, b] = wj?.surface ?? ['#ddd', '#999'];
      const n = ++this.svgSeq; // 숨은 시트에 같은 id 가 먼저 있으면 그쪽 그라디언트를 참조해 하얗게 나온다 → 그릴 때마다 새 id
      const g = `pg-${id}-${n}`;
      const cl = `pc-${id}-${n}`;
      const sh = `ps-${id}-${n}`;
      // 고리: 극이 적도에 누우면(천왕성) 세로, 아니면 가로로 납작한 타원 — 뒤쪽 반은 행성 뒤, 앞쪽 반은 앞. 고리 띠마다 색·투명도 그대로
      const rg = wj?.rings;
      let back = '';
      let front = '';
      if (rg?.bands?.length) {
        const out = Math.max(...rg.bands.map((x) => x[1]));
        const k = Math.min(1, 1.75 / out); // 썸네일에선 고리를 줄여 옆 행성을 밀어내지 않게
        const tilt = Math.abs(rg.pole?.[1] ?? 90) < 30;
        const arc = (r: number, top: boolean) => {
          const [rx, ry] = tilt ? [r * k * 0.3, r * k] : [r * k, r * k * 0.3];
          return tilt ? `M0 ${-ry} A${rx} ${ry} 0 0 ${top ? 0 : 1} 0 ${ry}` : `M${-rx} 0 A${rx} ${ry} 0 0 ${top ? 1 : 0} ${rx} 0`;
        };
        for (const [r0, r1, col, op] of rg.bands) {
          const sw = Math.max(0.03, (r1 - r0) * k * (tilt ? 1 : 0.6));
          back += `<path d="${arc((r0 + r1) / 2, true)}" fill="none" stroke="${col}" stroke-width="${sw.toFixed(3)}" opacity="${(op * 0.9).toFixed(2)}"/>`;
          front += `<path d="${arc((r0 + r1) / 2, false)}" fill="none" stroke="${col}" stroke-width="${sw.toFixed(3)}" opacity="${op}"/>`;
        }
      }
      const span = rg?.bands?.length ? Math.min(Math.max(...rg.bands.map((x) => x[1])), 1.75) * 1.05 : 1.25;
      return `<svg width="${Math.round(px * span)}" height="${Math.round(px * span)}" viewBox="${-span} ${-span} ${span * 2} ${span * 2}" aria-hidden="true"><defs>` +
        `<radialGradient id="${g}" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>` +
        `<radialGradient id="${sh}" cx="0.3" cy="0.28" r="0.95"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1a1020" stop-opacity="0.35"/></radialGradient>` +
        `<clipPath id="${cl}"><circle r="1"/></clipPath></defs>` +
        `<circle r="1.18" fill="${wj?.glow ?? a}" opacity="0.28"/>${back}<circle r="1" fill="url(#${g})"/>` +
        `<g clip-path="url(#${cl})">${this.planetInner(id)}</g>` +
        `<circle r="1" fill="url(#${sh})"/><circle r="1" fill="none" stroke="#5b4636" stroke-opacity="0.3" stroke-width="0.05"/><ellipse cx="-0.38" cy="-0.42" rx="0.3" ry="0.17" fill="#fff" opacity="0.32"/>${front}</svg>`;
    }
    private srcBadge = (it: WorldMeta) => (it.source ? `<span class="orb-badge ${it.source}">${esc(t(it.source === 'book' ? 'srcBook' : 'srcFilm'))}</span>` : '');
    // 펼친 묶음 카드: 머리(이름·한 줄 설명) + 궤도 줄. 맨 앞 세계가 다른 것보다 훨씬 크면(태양) 왼쪽에 반쯤 걸친 큰 별로
    private systemCard(sysId: string, head = true) {
      const sys = this.systems[sysId];
      const ws = this.worlds.filter((it) => it.system === sysId);
      const r = (id: string) => this.worldJsons.get(id)?.radiusKm ?? 0;
      const star = ws.length > 1 && r(ws[0].id) > 5 * Math.max(...ws.slice(1).map((it) => r(it.id))) ? ws[0] : undefined;
      const H = Math.max(...ws.filter((it) => it !== star && !it.around).map((it) => this.ballPx(it.id)), 30);
      const orb = (it: WorldMeta) => {
        const px = it.around ? 14 : this.ballPx(it.id);
        return `<button class="orb${it.around ? ' sat' : ''}${it.id === this.worldId ? ' on' : ''}" data-world="${it.id}" title="${esc(tr(it.name))}"><span class="orb-ball" style="height:${H + 8}px">${this.planetSvg(it.id, px)}</span><span class="orb-name">${esc(tr(it.name))}</span>${this.srcBadge(it)}</button>`;
      };
      return `<div class="sys-card">${head ? `<div class="sys-head"><span class="sys-name">${sys.icon} ${esc(tr(sys.name))}</span>${sys.desc ? `<span class="sys-line">${esc(tr(sys.desc))}</span>` : ''}</div>` : ''}` +
        `<div class="sys-orbit" style="--orbit-y:${(H + 8) / 2 + 6}px">` +
        (star ? `<button class="orb star${star.id === this.worldId ? ' on' : ''}" data-world="${star.id}" title="${esc(tr(star.name))}"><span class="orb-ball" style="height:${H + 8}px">${this.planetSvg(star.id, 92)}</span><span class="orb-name">${esc(tr(star.name))}</span></button>` : '') +
        ws.filter((it) => it !== star).map(orb).join('') + `</div></div>`;
    }
    // 접은 묶음 카드: 대표(첫) 세계 + "듄 · 세계 N개 · 영화/원작" + 한 줄 설명
    private systemMini(sysId: string) {
      const sys = this.systems[sysId];
      const ws = this.worlds.filter((it) => it.system === sysId);
      const srcs = [...new Set(ws.map((it) => it.source).filter(Boolean))].map((x) => t(x === 'book' ? 'srcBook' : 'srcFilm')).join('·');
      return `<button class="sys-card sys-mini" data-system="${sysId}">${ws[0] ? this.planetSvg(ws[0].id, 44) : ''}<span class="sys-mini-txt"><span class="sys-name">${sys.icon} ${esc(tr(sys.name))}</span><span class="sys-meta">${esc(t('worldsN', ws.length))}${srcs ? ` · ${esc(srcs)}` : ''}</span>${sys.desc ? `<span class="sys-line">${esc(tr(sys.desc))}</span>` : ''}</span><span class="sys-go">›</span></button>`;
    }
    // ---------------- 📚 책장: 묶음 하나 = 책 한 권 ----------------
    //   칸(전체·우리 태양계·영화·원작 소설·내가 쓴 이야기) + 찾기(이름·소개·세계·장소·인물), 선반마다 표지.
    //   표지 → 펼친 책(openSystem): 왼쪽 쪽은 궤도 카드·소개·세계, 오른쪽 쪽은 장소 / 인물 / 이야기(줄거리·장·작품 안내) 칸
    private shelfTab = 'all';
    private bookTab = 'guide';
    private readTab = 'story';
    private bookOpen = '';
    private sysKinds(id: string): string[] {
      if (this.systems[id]?.mine) return ['mine'];
      if (id === 'solar') return ['solar'];
      return [...new Set(this.worlds.filter((it) => it.system === id).map((it) => it.source).filter((x): x is NonNullable<typeof x> => !!x))];
    }
    private sysCounts(id: string) {
      const ws = this.worlds.filter((it) => it.system === id);
      return {
        worlds: ws.length,
        places: ws.reduce((n, it) => n + it.sectors.filter((s) => s.local).length, 0),
        people: (this.systems[id]?.people ?? []).reduce((n, b) => n + b.list.length, 0),
      };
    }
    private kindBadge = (k: string) => `<span class="book-badge ${k}">${esc(t(k === 'solar' ? 'shelfSolarBadge' : k === 'book' ? 'srcBook' : k === 'film' ? 'srcFilm' : 'shelfMine'))}</span>`;
    // 표지: 대표 세계 셋을 겹친 그림(바탕은 첫 세계 색을 옅게) · 이름 · 크기 · 한 줄 · 배지
    private bookCover(id: string) {
      const sys = this.systems[id];
      const ws = this.worlds.filter((it) => it.system === id);
      const c = this.sysCounts(id);
      const tint = this.worldJsons.get(ws[0]?.id ?? '')?.surface?.[0] ?? '#e8dcc4';
      const art = ws.slice(0, 3).map((it, i) => `<span class="book-p p${i}">${this.planetSvg(it.id, [50, 32, 22][i])}</span>`).join('');
      const here = ws.some((it) => it.id === this.worldId);
      return `<button class="cover${here ? ' here' : ''}" data-system="${id}"><span class="book-art" style="--tint:${tint}">${art}${here ? `<span class="book-here">${esc(t('hereNow'))}</span>` : ''}</span>` +
        `<span class="book-txt"><b class="book-name">${sys.icon} ${esc(tr(sys.name))}</b><span class="book-meta">${esc(t(c.people ? 'bookMeta' : 'bookMetaNoPeople', c.worlds, c.places, c.people))}</span>${sys.desc ? `<span class="book-line">${esc(tr(sys.desc))}</span>` : ''}<span class="book-badges">${this.sysKinds(id).map(this.kindBadge).join('')}</span></span></button>`;
    }
    private async renderWorldMenu() {
      await this.loadWorldJsons(this.worlds.map((it) => it.id));
      await this.loadWorldFeats(this.worlds.map((it) => it.id));
      const dex = await this.loadDex();
      const q = this.shelfQueryEl.value.trim().toLowerCase();
      const ids = Object.keys(this.systems);
      const inTab = (id: string) => this.shelfTab === 'all' || this.sysKinds(id).includes(this.shelfTab);
      // 찾기: 책 이름·소개 + 그 책의 세계·장소 이름 + 인물 이름 (세 언어 모두)
      const hay = (id: string) => {
        const sys = this.systems[id];
        const ws = this.worlds.filter((it) => it.system === id);
        const ppl = (sys.people ?? []).flatMap((b) => b.list.map((p) => allText(dex.get(p.use)?.name ?? '')));
        return [allText(sys.name), allText(sys.desc ?? ''), ...ws.flatMap((w) => [allText(w.name), ...w.sectors.map((s) => allText(s.name))]), ...ppl].join(' ').toLowerCase();
      };
      const shown = ids.filter((id) => inTab(id) && (!q || hay(id).includes(q)));
      this.shelfTabsEl.querySelectorAll<HTMLElement>('[data-shelf-tab]').forEach((b) => {
        const k = b.dataset.shelfTab!;
        b.classList.toggle('on', k === this.shelfTab);
        b.querySelector('.n')!.textContent = String(k === 'all' ? ids.length : ids.filter((id) => this.sysKinds(id).includes(k)).length);
      });
      const fresh = (this.shelfTab === 'all' || this.shelfTab === 'mine') && !q ? `<button class="cover cover-new" data-new-story><span class="book-plus" aria-hidden="true">＋</span><b class="book-name">${esc(t('newStory'))}</b><span class="book-line">${esc(t('newStoryLine'))}</span></button>` : '';
      this.worldListEl.innerHTML = shown.length || fresh ? `<div class="shelf">${shown.map((id) => this.bookCover(id)).join('')}${fresh}</div>` : `<div class="st-empty">${esc(t('shelfEmpty'))}</div>`;
    }

    @eventDelegate('[data-shelf-tab]', 'click')
    onShelfTab(e: MouseEvent) {
      this.shelfTab = (e.target as Element).closest<HTMLElement>('[data-shelf-tab]')!.dataset.shelfTab!;
      void this.renderWorldMenu();
    }
    @event('#shelf-q', 'input')
    onShelfFind() {
      void this.renderWorldMenu();
    }
    @eventDelegate('[data-new-story]', 'click')
    onNewStory() {
      this.toast(t('newStorySoon'), 4000);
    }

    // 책 내용 (books/<묶음>.json): 줄거리 summary(링크 포함) · 장 chapters(내가 쓴 이야기). 없으면 빈 책
    private books = new Map<string, Promise<BookJson>>();
    private loadBook(id: string) {
      let p = this.books.get(id);
      if (!p) this.books.set(id, (p = w.fetch(`${DATA}books/${id}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))));
      return p;
    }
    // 글 → html: 문단(빈 줄) · 링크 [글자](world:세계 | place:세계/장소 | person:인물)
    private storyHtml(text: string) {
      return esc(text)
        .split(/\n{2,}/)
        .map((para) => {
          // 문단 맨 앞 {{night snow}} = 이 문단이 그리는 때의 시간·날씨 (글에는 안 보이고, 고정한 책을 읽을 때 장면에 적용)
          const air = /^\{\{([a-z\s]+)\}\}\s*/.exec(para);
          const body = air ? para.slice(air[0].length) : para;
          return `<p${air ? ` data-air="${air[1].trim()}"` : ''}>${body.replace(/\[([^\]]+)\]\((world|place|person):([^)\s]+)\)/g, (_m, label: string, kind: string, target: string) => `<button class="lnk ${kind}" data-link="${kind}:${target}">${label}</button>`).replace(/\n/g, '<br>')}</p>`;
        })
        .join('');
    }

    // 펼친 책: 왼쪽 쪽(궤도·소개·세계·떠나기) + 오른쪽 쪽(장소 / 인물 / 이야기)
    private async openSystem(id: string) {
      const sys = this.systems[id];
      if (!sys) return;
      await this.loadWorldJsons(this.worlds.map((it) => it.id));
      await this.loadWorldFeats(this.worlds.map((it) => it.id));
      if (this.bookOpen !== id) {
        this.bookTab = 'guide';
        this.readTab = 'story';
      }
      this.bookOpen = id;
      const ws = this.worlds.filter((it) => it.system === id);
      const c = this.sysCounts(id);
      const first = ws.find((it) => it.sectors.some((s) => s.local)) ?? ws[0];
      this.systemTitleEl.textContent = `${sys.icon} ${tr(sys.name)}`;
      this.systemBodyEl.innerHTML =
        `<div class="book-open"><div class="page left">` +
        this.systemCard(id, false) + // 이름·소개는 아래에 크게 (궤도 카드에선 뺀다)
        `<div class="book-badges">${this.sysKinds(id).map(this.kindBadge).join('')}<span class="book-meta">${esc(t(c.people ? 'bookMeta' : 'bookMetaNoPeople', c.worlds, c.places, c.people))}</span></div>` +
        // 요약(한 줄 소개) | 내용(줄거리 — 세계·장소·인물 링크, 내가 쓴 이야기는 장)
        `<div class="book-tabs">` + ['summary', 'story'].map((k) => `<button class="chip${k === this.readTab ? ' on' : ''}" data-read-tab="${k}">${esc(t(k === 'summary' ? 'tabSummary' : 'tabStory'))}</button>`).join('') + `</div>` +
        `<div class="book-read">${await this.readPane(id)}</div>` +
        `<h4 class="sys-h">${esc(t('bookWorlds', ws.length))}</h4><div class="book-worlds">` +
        ws.map((it) => `<button class="book-world${it.id === this.worldId ? ' on' : ''}" data-world="${it.id}">${this.planetSvg(it.id, 18)}<span>${esc(tr(it.name))}</span></button>`).join('') +
        `</div>` +
        (first ? `<button class="book-go" data-world="${first.id}">${esc(t('bookGo', tr(first.name)))} ›</button>` : '') +
        `</div><div class="page right"><div class="book-tabs">` +
        ['guide', 'places', 'people'].map((k) => `<button class="chip${k === this.bookTab ? ' on' : ''}" data-book-tab="${k}">${esc(t(k === 'guide' ? 'tabGuide' : k === 'places' ? 'tabPlaces' : 'tabPeople'))}</button>`).join('') +
        `</div><div class="book-pane">${await this.bookPane(id)}</div></div></div>`;
      if (!this.systemEl.classList.contains('show')) this.slideSheet(this.systemEl, 'in-right');
      this.systemBodyEl.scrollTop = 0; // 책을 펼치거나 칸을 바꾸면 맨 위부터 (보이고 난 뒤에 — 숨은 동안엔 먹지 않는다)
      this.readAir();
      this.writeUrl();
    }
    private async bookPane(id: string) {
      const sys = this.systems[id];
      const ws = this.worlds.filter((it) => it.system === id);
      if (this.bookTab === 'places') {
        return ws.filter((it) => it.sectors.some((s) => s.local)).map((it) =>
          `<div class="book-place"><button class="book-place-w" data-world="${it.id}">${this.planetSvg(it.id, 30)}<b>${it.icon} ${esc(tr(it.name))}</b></button><span class="book-place-s">` +
          it.sectors.filter((s) => s.local).map((s) => `<button class="chip" data-go="${it.id}|${esc(s.id)}">${esc(tr(s.name))}</button>`).join('') + `</span></div>`).join('') || `<div class="st-empty">${esc(t('storyNone'))}</div>`;
      }
      if (this.bookTab === 'people') {
        const dex = await this.loadDex();
        const img = (use: string) => `${DATA}entities/${use}${use.endsWith('.svg') ? '' : '/front.svg'}`;
        const wname = (wid?: string) => {
          const m = this.worlds.find((it) => it.id === wid);
          return m ? `${m.icon} ${tr(m.name)}` : '';
        };
        const seen = new Set<string>(); // 같은 사람(characters.json)의 여러 모습은 한 번만 — 다른 모습은 카드에서
        const { of } = await this.loadChars();
        return (sys.people ?? []).filter((b) => b.list.length).map((b) => `<h4 class="sys-h">👤 ${esc(tr(b.book))}</h4><div class="sys-people">` + b.list.filter((p) => {
          const c = of.get(p.use);
          if (!c) return true;
          if (seen.has(c)) return false;
          seen.add(c);
          return true;
        }).map((p) => {
          const e = dex.get(p.use);
          return `<button class="sys-person" data-person="${esc(p.use)}"><img src="${img(p.use)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span><b>${esc(tr(e?.name ?? p.use))}</b><small>${esc(wname(p.world))}</small></span></button>`;
        }).join('') + `</div>`).join('') || `<div class="st-empty">${esc(t('storyNone'))}</div>`;
      }
      // 이야기 안내: 작품 안내(칸마다 항목) → 출처 한 줄
      return ((sys.guide ?? []).map((g) => `<h4 class="sys-h">${esc(tr(g.title))}</h4>` + g.items.map((x) => `<div class="sys-item"><span class="sys-ic">${x.icon}</span><span><b>${esc(tr(x.name))}</b><small>${esc(tr(x.desc))}</small></span></div>`).join('')).join('') +
        (sys.notice ? `<p class="sys-notice">${esc(tr(sys.notice))}</p>` : '')) || `<div class="st-empty">${esc(t('storyNone'))}</div>`;
    }
    // 왼쪽 쪽 읽기 칸: 요약 = 한 줄 소개, 내용 = 줄거리(링크) → 장(내가 쓴 이야기)
    private async readPane(id: string) {
      const sys = this.systems[id];
      if (this.readTab === 'summary') return sys.desc ? `<p class="book-desc">${esc(tr(sys.desc))}</p>` : `<div class="st-empty">${esc(t('storyNone'))}</div>`;
      const book = await this.loadBook(id);
      return (book.summary ? `<div class="book-story">${this.storyHtml(tr(book.summary))}</div>` : '') +
        (book.chapters ?? []).map((ch, i) => `<details class="book-ch"${i === 0 ? ' open' : ''}><summary>${esc(tr(ch.title))}</summary><div class="book-story">${this.storyHtml(tr(ch.text))}</div></details>`).join('') ||
        `<div class="st-empty">${esc(t('storyNone'))}</div>`;
    }
    @eventDelegate('[data-read-tab]', 'click')
    onReadTab(e: MouseEvent) {
      this.readTab = (e.target as Element).closest<HTMLElement>('[data-read-tab]')!.dataset.readTab!;
      void this.openSystem(this.bookOpen);
    }

    // 📌 책 고정: 줄거리를 읽으며 링크로 옮겨 다녀도 책이 닫히지 않는다. PC 는 오른쪽에 붙은 좁은 판, 휴대폰은 아래쪽 판 (이야기 쪽만)
    private bookPinned = false;
    private setBookPin(on: boolean) {
      this.bookPinned = on;
      this.systemEl.classList.toggle('pinned', on);
      this.btnBookPinEl.classList.toggle('on', on);
      this.btnBookPinEl.setAttribute('aria-pressed', String(on));
      this.btnBookPinEl.title = t(on ? 'bookPinOff' : 'bookPinOn');
      this.btnBookPinEl.querySelector('.pin-txt')!.textContent = t(on ? 'bookPinnedShort' : 'bookPin');
      this.writeUrl();
    }
    @event('#btn-book-pin', 'click')
    onBookPin() {
      this.setBookPin(!this.bookPinned);
      this.readAir();
      if (this.bookPinned) this.readTab = 'story'; // 고정하면 읽는 쪽(줄거리·장)으로
      void this.openSystem(this.bookOpen);
      this.toast(t(this.bookPinned ? 'bookPinned' : 'bookUnpinned'));
    }

    // 읽던 위치를 주소에 (스크롤이 멈추면 한 번)
    private bookScrollT = 0;
    // 고정한 책을 읽는 중: 지금 맨 위에 보이는 문단의 {{시간 날씨}} 를 장면에 (문단이 없는 곳에선 장면 자신의 story)
    private bookAir?: StoryAir;
    private readAir() {
      let a: StoryAir | undefined;
      if (this.bookPinned && this.systemEl.classList.contains('show') && this.readTab === 'story') {
        const top = this.systemBodyEl.getBoundingClientRect().top;
        const ps = [...this.systemBodyEl.querySelectorAll<HTMLElement>('.book-read p')];
        const cur = ps.find((p) => p.getBoundingClientRect().bottom > top + 24) ?? ps[ps.length - 1];
        const air = cur?.closest('.book-read') && cur.dataset.air;
        if (air) for (const k of air.split(/\s+/)) if (k in PHASES) (a ??= {}).time = k as Phase; else if (k in WEATHERS) (a ??= {}).weather = k as Weather;
      }
      if (JSON.stringify(a) !== JSON.stringify(this.bookAir)) {
        this.bookAir = a;
        if (this.weatherEl) this.applyTime();
      }
    }
    @event('#system-body', 'scroll')
    onBookScroll() {
      this.readAir();
      w.clearTimeout(this.bookScrollT);
      this.bookScrollT = w.setTimeout(() => this.writeUrl(), 300);
    }

    @eventDelegate('[data-book-tab]', 'click')
    onBookTab(e: MouseEvent) {
      this.bookTab = (e.target as Element).closest<HTMLElement>('[data-book-tab]')!.dataset.bookTab!;
      void this.openSystem(this.bookOpen);
    }
    // 펼친 책의 장소 → 그 지역으로
    @eventDelegate('#system [data-go]', 'click')
    onBookGo(e: MouseEvent) {
      const [wid, sid] = (e.target as Element).closest<HTMLElement>('[data-go]')!.dataset.go!.split('|');
      this.onSheetClose();
      void this.goRegion(wid, sid, false, undefined, LINK_CLOSER).then(() => this.pointPlace(wid, sid));
    }
    // 줄거리·장 속 링크: 세계 → 그 세계, 장소 → 그 지역, 인물 → 도감
    @eventDelegate('#system [data-link]', 'click')
    onStoryLink(e: MouseEvent) {
      const v = (e.target as Element).closest<HTMLElement>('[data-link]')!.dataset.link!;
      const i = v.indexOf(':');
      const kind = v.slice(0, i), target = v.slice(i + 1);
      // 인물: 그 인물이 있는 장면으로 바로 날아가 따라간다 (못 찾으면 도감).
      //   person:<개체>@<세계>/<지역> 또는 @interiors/<실내> 로 '그 장면의 그 인물' 을 콕 집을 수 있다 (글 속 맥락: "아키달리아 기지의 와트니")
      if (kind === 'person') {
        const [use, at] = target.split('@');
        this.goPerson(use, at);
        return;
      }
      this.onSheetClose();
      if (kind === 'world') return void this.goWorld(target);
      const j = target.indexOf('/');
      const [wid, sid] = [target.slice(0, j), target.slice(j + 1)];
      void this.goRegion(wid, sid, false, undefined, LINK_CLOSER).then(() => this.pointPlace(wid, sid));
    }

    // 같은 자리 시트를 바꿔 끼우며 미끄러지게 (앞으로 = 오른쪽에서 들어옴, 뒤로 = 왼쪽에서)
    private slideSheet(el: HTMLElement, dir: 'in-right' | 'in-left') {
      this.onSheetClose();
      el.classList.remove('in-right', 'in-left');
      void el.offsetWidth; // 애니메이션 다시 시작
      el.classList.add('show', dir);
    }

    // 묶음 시트 → 대메뉴(모든 세계)
    @event('#system-back', 'click')
    onSystemBack() {
      this.setBookPin(false);
      this.renderWorldMenu(); // 책장으로 돌아올 땐 보던 자리 그대로
      this.slideSheet(this.worldsEl, 'in-left');
    }

    // ESC: 묶음 시트면 대메뉴로, 아니면 열린 시트를 닫는다
    @event('$document', 'keydown')
    onEsc(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (this.insideEl.classList.contains('show')) return this.exitInside();
      if (this.systemEl.classList.contains('show') && this.bookPinned) return void (this.systemEl.classList.remove('show'), this.writeUrl()); // 고정한 책은 접어 두기만
      if (this.systemEl.classList.contains('show')) return this.onSystemBack();
      this.onSheetClose();
    }

    // 묶음 시트의 인물 → 그 인물 도감 (entities.json 항목 그대로)
    @eventDelegate('#system [data-person]', 'click')
    onPickPerson(e: MouseEvent) {
      const use = (e.target as Element).closest<HTMLElement>('[data-person]')?.dataset.person;
      if (use) this.showInfo({ use, moving: false });
    }

    @eventDelegate('#world-list [data-system]', 'click')
    onPickSystem(e: MouseEvent) {
      const id = (e.target as Element).closest<HTMLElement>('[data-system]')?.dataset.system;
      if (id) this.openSystem(id);
    }

    @eventDelegate('#system [data-world]', 'click')
    onPickSystemWorld(e: MouseEvent) {
      return this.onPickWorld(e);
    }

    // ---------------- 프레임 ----------------
    // 매 프레임 — SWC @requestAnimationFrame (connect 시 시작, disconnect 시 정리, 값을 반환해야 다음 프레임이 이어진다)
    @requestAnimationFrame
    frame(t: number) {
      const dt = Math.min(0.05, (t - (this.last || t)) / 1000);
      this.last = t;
      this.camStep(dt);
      this.pointerStep();
      if (this.follow) this.followStep(dt);
      if (this.insideFollow) this.insideFollowStep(dt);
      // 자동 여행: 다음 지역까지 남은 시간을 버튼 테두리 링으로 (1 → 0)
      if ((this.timeMode === 'random' || this.weather === 'random') && this.envEl.classList.contains('show')) {
        const p = String(clamp(1 - (now() - this.shuffleAt) / ENV_SHUFFLE_MS, 0, 1));
        this.envEl.querySelectorAll<HTMLElement>('[data-time="random"].on, [data-weather="random"].on, [data-cycle].on').forEach((el) => el.style.setProperty('--p', p));
      }
      const left = String(clamp(1 - (now() - this.lastInteract) / TOUR_STAY_MS, 0, 1));
      if (this.touring) this.btnTourEl.style.setProperty('--p', left);
      if (this.chasing) this.btnChaseEl.style.setProperty('--p', left);
      if (this.flight) {
        this.flightStep();
      } else if (this.target) {
        const f = 1 - Math.exp(-dt * 3.2);
        this.lon += wrap(this.target.lon - this.lon) * f;
        this.lat += (this.target.lat - this.lat) * f;
        this.k = Math.exp(Math.log(this.k) + (Math.log(this.target.k) - Math.log(this.k)) * f);
        if (Math.abs(wrap(this.target.lon - this.lon)) < 0.01 / this.k && Math.abs(this.target.lat - this.lat) < 0.01 / this.k && Math.abs(this.target.k / this.k - 1) < 0.003) {
          Object.assign(this, { lon: this.target.lon, lat: this.target.lat, k: this.target.k });
          this.target = null;
        }
        this.dirty = true;
      } else if (this.world && !this.pointers.size && this.k < 2.2 && t - this.lastInteract > 5000) {
        this.lon = wrap(this.lon + this.world.spin * (spinX(this.spin)) * dt); // 아무것도 안 하면 천천히 자전
        this.dirty = true;
      }
      if (this.drifting && this.k < 12) this.dirty = true; // 흐르는 지형(목성 띠·금성 구름)이 있으면 매 프레임
      if (this.dirty) {
        this.dirty = false;
        this.render();
        // 스로틀: 지구본이 계속 돌면(자전·비행) 디바운스는 영영 안 불린다 → 250ms 마다 한 번은 갱신
        if (!this.placeTimer)
          this.placeTimer = w.setTimeout(() => {
            this.placeTimer = 0;
            this.updatePlace();
          }, 250);
      } else if (this.world?.traffic) {
        this.syncProj(); // 교통은 카메라가 멈춰 있어도 움직인다
      }
      if (this.world?.traffic) this.traffic?.update(this.proj, [this.lon, this.lat], this.k, t / 1000, this.camAltKm, this.W, this.H, this.covered);
      return true;
    }

    // 카메라 높이(km): 화면 짧은 변에 보이는 지표 거리의 절반 (시야각 90°) = 반지름 / (0.84 k)
    private get camAltKm() {
      return (this.world?.radiusKm ?? 6371) / (0.84 * this.k);
    }

    // 📷 카메라 중심(화면 px): 보통은 화면 가운데. 📌 고정한 책이 화면 일부를 덮으면 남은 곳의 가운데 —
    //   휴대폰은 아래 판 위쪽(위로), PC 는 오른쪽 판 왼쪽(왼쪽으로). 덮는 판의 실제 크기를 재서 정하고, 바뀔 때 부드럽게 옮긴다
    private camOff: [number, number] = [0, 0];
    private camOffWant(): [number, number] {
      if (!this.bookPinned || !this.systemEl?.classList.contains('show')) return [0, 0];
      const st = this.stageEl.getBoundingClientRect(), r = this.systemEl.getBoundingClientRect();
      if (r.top > st.top + st.height * 0.3) return [0, -(st.bottom - r.top) / 2]; // 아래 판 → 위로
      return [-(st.right - r.left) / 2, 0]; // 오른쪽 판 → 왼쪽으로
    }
    private camStep(dt: number) {
      const [tx, ty] = this.camOffWant();
      const [x, y] = this.camOff;
      if (Math.abs(tx - x) < 0.5 && Math.abs(ty - y) < 0.5) return;
      const a = 1 - Math.exp(-dt * 6);
      this.camOff = [x + (tx - x) * a, y + (ty - y) * a];
      this.dirty = true;
    }
    private get camCenter(): [number, number] {
      return [this.W / 2 + this.camOff[0], this.H / 2 + this.camOff[1]];
    }

    private syncProj() {
      const { R0, k, W, H } = this;
      this.proj.rotate([-this.lon, -this.lat]).scale(R0 * k).translate(this.camCenter);
      this.proj.clipExtent(k > 2 ? [[-20, -20], [W + 20, H + 20]] : null);
    }

    private render() {
      const { W, H, R0, k } = this;
      const R = R0 * k;
      this.syncProj();
      const bg = k > 3 && this.world ? ([...this.mounted.keys()].some((id) => this.sceneOpacity(id) > 0.3) ? '#cfe8b8' : this.world.surface[1]) : '';
      if (this.stageEl.style.backgroundColor !== bg) this.stageEl.style.backgroundColor = bg;
      const surface = this.surfaceEl;
      const r = String(Math.min(R, 4 * Math.hypot(W, H)));
      const [ccx, ccy] = this.camCenter;
      surface.setAttribute('cx', String(ccx));
      surface.setAttribute('cy', String(ccy));
      surface.setAttribute('r', r);
      const glow = this.glowEl;
      glow.setAttribute('cx', String(ccx));
      glow.setAttribute('cy', String(ccy));
      glow.setAttribute('r', String(R * 1.12));
      glow.style.display = k > 3 ? 'none' : '';
      // 태양: 코로나·림라이트 (지구의 구름·경위선 대신)
      const isSun = this.worldId === 'sun';
      // 쌀알무늬(그림 한 장)를 원판에 덮는다 — 태양에서만
      const gran = this.sunGranEl;
      gran.style.display = isSun ? '' : 'none';
      if (isSun) {
        gran.setAttribute('cx', String(ccx));
        gran.setAttribute('cy', String(ccy));
        gran.setAttribute('r', r);
      }
      this.coronaEl.style.display = isSun ? '' : 'none';
      if (isSun) this.coronaEl.setAttribute('transform', `translate(${ccx} ${ccy}) scale(${R})`);
      this.graticuleEl.setAttribute('d', k < 12 && this.world?.graticule !== false ? this.path(geoGraticule10()) ?? '' : '');
      this.countryEls.forEach((el, i) => el.setAttribute('d', this.path(this.countries[i]) ?? ''));
      this.countriesEl.style.strokeWidth = String(clamp(0.6 + Math.log(k) * 0.25, 0.6, 1.6));
      const pxPerDeg = (R * Math.PI) / 180;
      const tSec = now() / 1000;
      for (const { f, geo, el } of this.feats) {
        let g = geo;
        if (f.drift) {
          // 흐르는 지형: 경도만 시간만큼 민다 (띠마다 빠르기·방향이 달라 서로 엇갈려 흐른다)
          const d = (f.drift * tSec) % 360;
          g = f.circle ? geoCircle().center([f.circle[0] + d, f.circle[1]]).radius(f.circle[2]).precision(3)() : { type: 'LineString', coordinates: f.line!.map(([lo, la]) => [lo + d, la]) };
        }
        el.setAttribute('d', this.path(g) ?? '');
        if (f.line) el.style.strokeWidth = String(Math.max(1, (f.width ?? 1) * pxPerDeg));
      }
      // 지형은 원판 안으로만 (굵은 띠 선이 가장자리 밖으로 삐져나오지 않게)
      this.diskClipEl.setAttribute('cx', String(ccx));
      this.diskClipEl.setAttribute('cy', String(ccy));
      this.diskClipEl.setAttribute('r', r);
      this.renderRings(R, k);

      const loading = this.loadingShown;
      if (this.loadingEl.classList.contains('show') !== loading) {
        if (loading) this.loadingEl.querySelector('span')!.textContent = t('loading', tr(this.sectors.find((x) => x.id === this.wantId)?.name));
        this.loadingEl.classList.toggle('show', loading);
      }
      const center: LL = [this.lon, this.lat];
      for (const s of this.sectors) {
        const m = this.markerEls.get(s.id)!;
        const ll: LL = [s.geo.lon, s.geo.lat];
        const front = geoDistance(ll, center) < 1.45;
        const show = front && k >= s.zoom[0] && k <= s.zoom[1] && this.sceneOpacity(s.id) <= 0.5;
        m.style.display = show ? '' : 'none';
        if (show) {
          const [x, y] = this.proj(ll)!;
          m.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        }
        if (s.local && s.bounds) this.placeScene(s, s.bounds, front);
      }

      // 라벨 겹침 정리: 만들어진 지역(도시)을 먼저, 그다음 나라 — 자리가 겹치면 이름은 숨기고 점만 남긴다
      const placed: [number, number][] = [];
      for (const s of [...this.sectors].sort((a, b) => Number(!!b.local) - Number(!!a.local))) {
        const m = this.markerEls.get(s.id)!;
        if (m.style.display === 'none') continue;
        const [x, y] = this.proj([s.geo.lon, s.geo.lat])!;
        const clash = placed.some(([px, py]) => Math.abs(px - x) < 78 && Math.abs(py - y) < 16);
        if (clash !== m.classList.contains('nolabel')) m.classList.toggle('nolabel', clash);
        if (!clash) placed.push([x, y]);
      }

      this.renderNight();

      const me = this.meEl;
      const meFront = this.worldId === 'earth' && this.me && geoDistance([this.me.lon, this.me.lat], center) < 1.5;
      me.style.display = meFront ? '' : 'none';
      if (meFront) {
        const [x, y] = this.proj([this.me!.lon, this.me!.lat])!;
        me.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      }
    }

    // 목적지 장면을 아직 불러오는 중이고 거의 다 왔으면 "불러오는 중" 표시
    private get loadingShown() {
      const id = this.wantId;
      return !!id && !this.mounted.has(id) && (!this.target || this.k > this.target.k * 0.1);
    }

    // 지역 장면이 보이는 곳인가 (bounds 안 + 장면이 반 이상 나타남)
    private covered = ([lon, lat]: LL) => {
      for (const id of this.mounted.keys()) {
        const b = this.sectors.find((x) => x.id === id)?.bounds;
        if (b && lon >= b[0][0] && lon <= b[1][0] && lat >= b[0][1] && lat <= b[1][1] && this.sceneOpacity(id) > 0.3) return true;
      }
      return false;
    };

    private sceneOpacity(id: string) {
      return parseFloat(this.mounted.get(id)?.wrap.style.opacity || '0');
    }

    // LOD: 장면(bounds) 폭이 화면에서 80px 를 넘으면 붙이고, 40px 아래로 작아지거나 뒤로 넘어가면 뗀다
    // 장면은 bounds 의 북서·남동 모서리를 투영한 사각형에 맞추고, 실제 행정 경계(boundary)로 잘라낸다
    private placeScene(s: Sector, [[w0, s0], [e0, n0]]: Bounds, front: boolean) {
      const nw = this.proj([w0, n0])!;
      const se = this.proj([e0, s0])!;
      const px = se[0] - nw[0];
      // 화면 밖으로 반 화면 이상 벗어난 장면도 뗀다 (붙어 있으면 안 보여도 애니메이션·경로 계산이 계속 돈다)
      const off = se[0] < -this.W * 0.5 || nw[0] > this.W * 1.5 || se[1] < -this.H * 0.5 || nw[1] > this.H * 1.5;
      const want = s.id === this.wantId;
      if ((!front || px < 40 || off) && !want) return this.unmount(s.id);
      const m = this.mounted.get(s.id);
      if (!m) {
        if (px > 80 || want) this.ensureScene(s);
        const pend = this.pending.get(s.id);
        if (pend?.boundary) {
          pend.line.setAttribute('d', front ? this.path(pend.boundary) ?? '' : '');
          pend.line.style.opacity = String(clamp((px - 30) / 100, 0, 1));
        }
        return;
      }
      const [sw, sh] = m.scene.size;
      const sx = px / sw, sy = (se[1] - nw[1]) / sh;
      m.scene.el.setAttribute('transform', `translate(${nw[0].toFixed(2)} ${nw[1].toFixed(2)}) scale(${sx.toFixed(5)} ${sy.toFixed(5)})`);
      // 지금 화면이 장면 로컬 좌표로 어디인지 → 화면 밖·너무 작은 개체는 장면이 숨긴다
      m.scene.setView([-nw[0] / sx, -nw[1] / sy, (this.W - nw[0]) / sx, (this.H - nw[1]) / sy], sx);
      const d = m.scene.boundary ? this.path(m.scene.boundary) ?? '' : '';
      m.clip.firstElementChild!.setAttribute('d', d);
      m.line.setAttribute('d', d);
      // 붙은 직후에는 0.6초 동안 서서히 나타난다 (뚝 하고 생기지 않게)
      const age = clamp((now() - m.at) / 600, 0, 1);
      if (age < 1) this.dirty = true;
      const op = String(Math.min(clamp((px - 80) / 220, 0, 1), age));
      // 카메라 높이를 장면 로컬 단위로: bounds 실제 폭(km) / 로컬 폭
      const kmPerUnit = ((e0 - w0) * Math.PI * this.world!.radiusKm * Math.cos((((s0 + n0) / 2) * Math.PI) / 180)) / 180 / sw;
      m.scene.setCamera(this.camAltKm / kmPerUnit);
      m.wrap.style.opacity = op;
      m.line.style.opacity = String(Math.max(+op, clamp((px - 30) / 100, 0, 1)));
    }

    private ensureScene(s: Sector) {
      let p = this.scenes.get(s.id);
      if (!p) {
        const slug = 's-' + s.id.replace(/[^a-z0-9]/gi, '-');
        const ns = (tag: string) => w.document.createElementNS(SVGNS, tag);
        // wrap 을 먼저 문서에 붙인다 (장면의 지형 구역 판정 isPointInFill 은 붙어 있는 요소에서만 동작)
        const wrapEl = ns('g') as SVGGElement;
        wrapEl.style.opacity = '0';
        this.scenesEl.appendChild(wrapEl);
        const dir = `${DATA}worlds/${this.worldId}/${s.id}/`;
        const line = ns('path') as SVGPathElement;
        // 불러오는 동안: 색인에 들어 있는 실루엣(outline)을 바로 그려 숨 쉬듯 깜빡인다 → 받는 대로 정확한 경계로, 장면이 붙으면 평소 선으로
        line.setAttribute('class', 'boundary ghost');
        this.boundariesEl.appendChild(line);
        const pend: { line: SVGPathElement; boundary?: any } = { line, boundary: s.outline ? { type: 'Polygon', coordinates: [s.outline] } : undefined };
        this.pending.set(s.id, pend);
        w.fetch(dir + 'boundary.json').then((r) => (r.ok ? r.json() : undefined)).then((b) => {
          pend.boundary = b;
          this.dirty = true;
        }).catch(() => undefined);
        // 이 나라 가상 이름도 미리 받아 둔다 (누르자마자 이름이 뜨게)
        const fl = FAKE_LOCALE[s.country ?? ''];
        if (fl) for (const g of [undefined, 'female', 'male'] as const) this.fakePool(fl, g);
        p = this.enterNames().then((en) => mountScene(w, this.registry!, dir, slug, wrapEl, s.bounds, en, String(this.fakeSeed))).then((scene) => {
          if (this.scenes.get(s.id) !== p) {
            scene.stop(); // 로딩 중에 멀어짐
            wrapEl.remove();
            line.remove();
            return scene;
          }
          const clip = ns('clipPath') as SVGClipPathElement;
          clip.id = slug + '-clip';
          clip.appendChild(ns('path'));
          this.sceneDefsEl.appendChild(clip);
          if (scene.boundary) wrapEl.setAttribute('clip-path', `url(#${clip.id})`);
          this.pending.delete(s.id);
          line.classList.remove('ghost');
          this.mounted.set(s.id, { scene, wrap: wrapEl, clip, line, at: now() });
          this.dirty = true;
          return scene;
        });
        p.catch((e) => {
          console.error('[world] 장면 로드 실패', s.id, e); // 실패한 promise 는 남겨 둬서 매 프레임 재시도하지 않는다 (멀어졌다 다시 오면 재시도)
          wrapEl.remove();
          line.remove();
          this.pending.delete(s.id);
        });
        this.scenes.set(s.id, p);
      }
      return p;
    }

    private unmount(id: string) {
      const m = this.mounted.get(id);
      this.scenes.delete(id);
      this.pending.get(id)?.line.remove();
      this.pending.delete(id);
      if (!m) return;
      m.scene.stop();
      m.wrap.remove();
      m.clip.remove();
      m.line.remove();
      this.mounted.delete(id);
    }

    // bounds 의 화면 폭·높이 (k=1)
    private boundsPx([[w0, s0], [e0, n0]]: Bounds): [number, number] {
      const rad = Math.PI / 180;
      return [(e0 - w0) * rad * this.R0 * Math.cos(((s0 + n0) / 2) * rad), (n0 - s0) * rad * this.R0];
    }
    // bounds 전체가 화면에 들어오는 줌
    private fitK(b: Bounds) {
      const [wpx, hpx] = this.boundsPx(b);
      return Math.min(this.W / wpx, this.H / hpx) * 0.92;
    }

    // k: 줌을 정해서 갈 때 (없으면 지역 전체가 꼭 차게)
    private flyTo(s: Sector, k?: number) {
      this.wantId = s.local ? s.id : undefined;
      const b = s.focus ?? s.bounds;
      if (b) {
        const [[w0, s0], [e0, n0]] = b;
        this.target = { lon: (w0 + e0) / 2, lat: (s0 + n0) / 2, k: clamp(k ?? this.fitK(b), K_MIN, K_MAX) };
      } else {
        this.target = { lon: s.geo.lon, lat: s.geo.lat, k: clamp(s.zoom[0] * 3, K_MIN, K_MAX) };
      }
      this.startFlight();
      this.touch();
    }

    // ✈️ 비행: van Wijk & Nuij 의 '부드러운 줌·이동' (d3.interpolateZoom 과 같은 식).
    //   떠오르는 동안에도 목적지 쪽으로 계속 움직이고, 내려앉는 동안에도 계속 다가간다 — 줌과 이동이 한 곡선.
    //   w = 화면 폭에 보이는 지표 각도(라디안), u = 대권 위 진행 거리(라디안). 멀수록 더 높이 오른다(지구 전체보다 높이는 안 감)
    private flight?: { interp: (t: number) => [number, number]; d: number; w0: number; S: number; r0: number; rho: number; t0: number; dur: number; zoomOnly: boolean; k1: number; done?: () => void };
    private startFlight(onDone?: () => void) {
      const tg = this.target;
      if (!tg) return onDone?.();
      const from: LL = [this.lon, this.lat], to: LL = [tg.lon, tg.lat];
      const d = geoDistance(from, to);
      const span = this.W / this.R0; // k=1 일 때 화면 폭이 담는 각도
      const w0 = span / this.k, w1 = span / tg.k, rho = 1.4;
      let S: number, r0 = 0;
      const zoomOnly = d * d < 1e-12;
      if (zoomOnly) {
        S = Math.log(w1 / w0) / rho;
        if (Math.abs(S) < 1e-4) {
          this.target = null;
          return onDone?.();
        }
      } else {
        const b0 = (w1 * w1 - w0 * w0 + rho ** 4 * d * d) / (2 * w0 * rho * rho * d);
        const b1 = (w1 * w1 - w0 * w0 - rho ** 4 * d * d) / (2 * w1 * rho * rho * d);
        r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
        const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
        S = (r1 - r0) / rho;
      }
      const dur = clamp((Math.abs(S) * 1000 * rho) / Math.SQRT2 * 0.9, 700, 5200);
      this.flight = { interp: geoInterpolate(from, to) as (t: number) => [number, number], d, w0, S, r0, rho, t0: now(), dur, zoomOnly, k1: tg.k, done: onDone };
    }
    private flightStep() {
      const f = this.flight!;
      const u = clamp((now() - f.t0) / f.dur, 0, 1);
      const s = u * f.S;
      let frac: number, wv: number;
      if (f.zoomOnly) {
        frac = 0;
        wv = f.w0 * Math.exp(f.rho * s);
      } else {
        const c0 = Math.cosh(f.r0);
        frac = (f.w0 / (f.rho * f.rho * f.d)) * (c0 * Math.tanh(f.rho * s + f.r0) - Math.sinh(f.r0)); // 이미 0~1 진행률 (d3 와 같은 식)
        wv = (f.w0 * c0) / Math.cosh(f.rho * s + f.r0);
      }
      const [lon, lat] = f.interp(u >= 1 ? 1 : clamp(frac, 0, 1));
      this.lon = lon;
      this.lat = lat;
      this.k = u >= 1 ? f.k1 : clamp(this.W / this.R0 / wv, K_MIN, K_MAX);
      this.dirty = true;
      if (u >= 1) {
        this.flight = undefined;
        this.target = null;
        f.done?.();
      }
    }

    // ---------------- 현재 위치 · URL ----------------
    private updatePlace() {
      this.applyTime();
      const center: LL = [this.lon, this.lat];
      const sceneShown = [...this.mounted.keys()].some((id) => this.sceneOpacity(id) > 0.3);
      const sub = this.sectors.find((s) => this.sceneOpacity(s.id) > 0.5);
      let place: string;
      let soon: boolean;
      if (this.worldId === 'earth') {
        // 장면 안이면 sector 의 국가 코드가 우선 (섬·해안 도시는 110m 국가 폴리곤 밖으로 판정된다)
        const iso = sub && this.isoOf.get(sub.id);
        const here = (iso && this.countries.find((c) => c.properties.iso === iso)) || this.countries.find((c) => geoContains(c, center));
        if (here !== this.here) {
          this.countryEls.forEach((el, i) => el.classList.toggle('here', this.countries[i] === here));
          this.here = here;
        }
        place = here ? `${flagOf(here.properties.iso)} ${tr(here.properties.name)}${sub ? ' · ' + tr(sub.name) : ''}` : t('sea');
        soon = !!here && this.k >= 6 && !sceneShown;
        if (this.weather === 'live' && this.worldId === 'earth') this.fetchLiveWeather();
        if (this.weather === 'live' && sceneShown) this.fetchLiveSea();
        // 1.2초 머문 나라로 라디오를 맞춘다. 같은 나라를 이미 기다리는 중이면 타이머를 다시 걸지 않는다 (계속 갱신돼도 맞춰지게)
        const want = this.radioOn && !this.pinned && here && here.properties.iso !== this.playing?.iso && /^[A-Z]{2}$/.test(here.properties.iso) ? here : undefined;
        if (want?.properties.iso !== this.radioWant) {
          w.clearTimeout(this.radioTimer);
          this.radioWant = want?.properties.iso;
          if (want)
            this.radioTimer = w.setTimeout(() => {
              this.radioWant = undefined;
              this.autoTune(want.properties.iso, tr(want.properties.name));
            }, 1200);
        }
      } else {
        // 이름 있는 지형 중 화면 중심을 품은 가장 작은 것
        const hit = this.feats
          .filter(({ f, geo }) => f.name && f.circle && geoContains(geo, center))
          .sort((a, b) => a.f.circle![2] - b.f.circle![2])[0];
        this.hereFeat = hit?.f;
        place = `${this.meta.icon} ${tr(this.meta.name)}${sub ? ' · ' + tr(sub.name) : hit ? ' · ' + tr(hit.f.name) : ''}`;
        soon = this.k >= 4 && !sceneShown;
      }
      this.soonTextEl.textContent = this.worldId === 'earth' ? t('soon') : t('soonSpace');
      this.soonEl.classList.toggle('show', soon && !this.loadingShown);
      this.hereSub = sub;
      this.metroHere = sub?.metro ? sub : undefined;
      this.btnMetroEl.style.display = this.metroHere ? '' : 'none';
      this.setPlace(place);
      this.syncOpenSheets(); // 하늘과 날씨 시트는 위의 applyTime 이 매번 다시 그린다
      this.writeUrl();
    }

    private writeUrl() {
      const q = new URLSearchParams(w.location.search);
      q.set('w', this.worldId);
      q.set('lat', this.lat.toFixed(4));
      q.set('lon', this.lon.toFixed(4));
      q.set('z', this.k < 10 ? this.k.toFixed(2) : this.k.toFixed(0));
      if (this.timeMode !== 'auto') q.set('t', this.timeMode);
      else q.delete('t');
      if (getLang() !== 'ko') q.set('lang', getLang());
      else q.delete('lang');
      if (this.weather !== 'live') q.set('wx', this.weather);
      else q.delete('wx');
      q.set('seed', String(this.fakeSeed));
      // 펼친 책: book=묶음, bt=왼쪽칸.오른쪽칸, pin=1(고정), bs=읽던 위치(스크롤 비율) — 링크를 받은 사람도 같은 책 같은 자리
      const bookOn = !!this.bookOpen && !!this.systemEl?.classList.contains('show');
      if (bookOn) {
        q.set('book', this.bookOpen);
        q.set('bt', `${this.readTab}.${this.bookTab}`);
        if (this.bookPinned) q.set('pin', '1');
        else q.delete('pin');
        const b = this.systemBodyEl;
        const max = b.scrollHeight - b.clientHeight;
        if (max > 0 && b.scrollTop > 2) q.set('bs', (b.scrollTop / max).toFixed(3));
        else q.delete('bs');
      } else ['book', 'bt', 'pin', 'bs'].forEach((k) => q.delete(k));
      // 열어 둔 도감: dex=<개체> — 링크를 받으면 같은 도감이 열린다
      const dexOn = !!this.infoEl?.classList.contains('show') && !!this.infoPick?.use;
      if (dexOn) q.set('dex', this.infoPick!.use!);
      else q.delete('dex');
      // 지금 비추는 것: focus=person:<개체>(따라가는 인물) | place:<세계>/<지역>(링크로 간 장소) — 링크를 받으면 같은 인물을 찾아 따라간다
      const fu = this.follow?.dex.sectorId ? this.follow.dex.use : this.insideFollow?.use;
      if (fu) q.set('focus', `person:${fu}`);
      else if (this.pointer?.place) q.set('focus', `place:${this.pointer.place}`);
      else q.delete('focus');
      const url = `${w.location.pathname}?${q.toString()}`;
      if (url === this.lastUrl) return;
      this.lastUrl = url;
      w.history.replaceState(w.history.state, '', url);
    }

    private setPlace(text: string) {
      const el = this.placeEl;
      if (el) el.textContent = text;
    }

    // ---------------- 라디오 ----------------
    // 보고 있는 나라의 방송국 목록을 불러온다 (재생과 무관). 더 늦게 시작한 요청이 있으면 결과를 버린다
    private async loadList(iso: string, country: string): Promise<Station[] | undefined> {
      const token = ++this.listToken;
      this.listIso = iso;
      this.listCountry = country;
      this.stations = [];
      this.renderStations(t('tuning'));
      try {
        const canHls = this.audioEl.canPlayType('application/vnd.apple.mpegurl') !== '';
        const list = await stationsNear(w, iso, this.lat, this.lon, canHls);
        if (token !== this.listToken) return undefined;
        this.stations = list;
        this.renderStations();
        return list;
      } catch {
        if (token === this.listToken) this.renderStations(t('radioDown'));
        return undefined;
      }
    }

    // 고정하지 않았으면 나라가 바뀔 때 그 나라 가장 가까운 방송으로. 방송이 없으면 지금 방송을 계속 튼다
    private async autoTune(iso: string, country: string) {
      const list = await this.loadList(iso, country);
      if (!list || this.pinned || !this.radioOn) return;
      if (list.length) this.playFrom(list, 0, iso, country);
      else if (this.playing) this.toast(t('keepPlaying', country, this.playing.s.name), 5000);
    }

    private playFrom(list: Station[], i: number, iso: string, country: string) {
      const s = list[i];
      if (!s) return;
      this.playing = { s, iso, country, list };
      this.failCount = 0;
      this.setRadioOn(true);
      const audio = this.audioEl;
      audio.src = s.url;
      audio.play().catch(() => {});
      this.saveRadio();
      this.renderStations();
    }

    private setRadioOn(on: boolean) {
      this.radioOn = on;
      this.btnFabEl.classList.toggle('on', on);
      this.btnRadioEl.textContent = on ? '⏸' : '▶';
    }

    private saveRadio() {
      try {
        w.localStorage.setItem('world.radio', JSON.stringify(this.pinned && this.playing ? { pinned: true, s: this.playing.s, iso: this.playing.iso, country: this.playing.country } : { pinned: false }));
      } catch {
        /* 기억 못 해도 재생은 된다 */
      }
    }

    // 같은 나라 안에서 화면을 옮겼으면 지금 화면 중심 기준으로 다시 가까운 순
    private resortStations() {
      this.stations.forEach((s) => {
        if (s.lat != null && s.lon != null) s.km = distanceKm(this.lat, this.lon, s.lat, s.lon);
      });
      this.stations.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    }

    private renderStations(status?: string) {
      const p = this.playing;
      const km = p?.s.lat != null ? ` · ${Math.round(distanceKm(this.lat, this.lon, p.s.lat, p.s.lon!))}km` : '';
      this.radioNameEl.textContent = p ? `${flagOf(p.iso)} ${p.s.name}${km}${this.radioOn ? '' : t('paused')}` : t('pickStation');
      this.btnPinEl.classList.toggle('on', this.pinned);
      this.btnPinEl.title = this.pinned ? t('pinOff') : t('pinOn');
      this.stationsTitleEl.textContent = this.listIso ? t('stations', flagOf(this.listIso), this.listCountry, this.stations.length) : t('stationsTitle');
      const empty = status ?? (this.worldId !== 'earth' ? t('noRadioSpace') : this.listIso ? t('noStations') : t('landForRadio'));
      this.stationsListEl.innerHTML =
        !status && this.stations.length
          ? this.stations
              .map((s, i) => {
                const on = s.url === p?.s.url;
                return `<button class="st${on ? ' on' : ''}" data-i="${i}"><span class="st-name">${on ? '🔊 ' : ''}${esc(s.name)}</span><span class="st-km">${s.km != null ? Math.round(s.km) + 'km' : ''}</span></button>`;
              })
              .join('')
          : `<div class="st-empty">${esc(empty)}</div>`;
    }

    @event('#audio', 'error')
    onAudioError() {
      const p = this.playing;
      if (!this.radioOn || !p) return;
      if (++this.failCount >= Math.min(8, p.list.length)) {
        this.setRadioOn(false);
        return this.renderStations();
      }
      this.toast(t('noAnswer', p.s.name));
      const fails = this.failCount;
      this.playFrom(p.list, (p.list.indexOf(p.s) + 1) % p.list.length, p.iso, p.country);
      this.failCount = fails; // playFrom 이 0 으로 되돌리므로 연속 실패 횟수 유지
    }

    @event('#audio', 'playing')
    onAudioPlaying() {
      this.failCount = 0;
    }

    @event('#btn-radio', 'click')
    onRadio() {
      const audio = this.audioEl;
      if (this.radioOn) {
        audio.pause();
        this.setRadioOn(false);
        return this.renderStations();
      }
      if (this.playing) {
        if (!audio.src) audio.src = this.playing.s.url;
        audio.play().catch(() => {});
        this.setRadioOn(true);
        return this.renderStations();
      }
      if (this.stations.length) this.playFrom(this.stations, 0, this.listIso, this.listCountry);
    }

    @event('#btn-next', 'click')
    onNext() {
      const p = this.playing;
      if (p) this.playFrom(p.list, (p.list.indexOf(p.s) + 1) % p.list.length, p.iso, p.country);
    }

    @event('#btn-pin', 'click')
    onPin() {
      if (!this.playing) return this.toast(t('pinFirst'));
      this.pinned = !this.pinned;
      this.saveRadio();
      this.renderStations();
      this.toast(this.pinned ? t('pinned', this.playing.s.name) : t('unpinned'));
    }

    @event('#btn-fab', 'click')
    onList() {
      this.syncStations();
      this.openSheet(this.stationsEl);
    }

    // 방송 목록을 지금 있는 곳에 맞춘다: 나라가 바뀌었으면 그 나라 목록을 받고, 아니면 거리순만 다시
    private syncStations() {
      const here = this.here;
      const iso = here?.properties.iso;
      if (this.worldId === 'earth' && iso && /^[A-Z]{2}$/.test(iso) && iso !== this.listIso) this.loadList(iso, tr(here!.properties.name));
      else {
        this.resortStations();
        this.renderStations();
      }
    }

    // 열려 있는 시트를 지금 위치에 맞춰 다시 그린다 (자동 여행·비행·자전으로 장소가 바뀌어도 따라가게).
    // 같은 곳이면 다시 그리지 않는다 — 목록 스크롤이 튀지 않게
    private sheetKey = '';
    private syncOpenSheets() {
      const key = `${this.worldId}|${this.here?.properties.iso ?? ''}|${[...this.mounted.keys()].filter((id) => this.sceneOpacity(id) > 0.5).join(',')}`;
      if (key === this.sheetKey) return;
      this.sheetKey = key;
      if (this.stationsEl.classList.contains('show')) this.syncStations();
      if (this.searchEl.classList.contains('show')) this.renderSearch();
    }

    @eventDelegate('#stations-list .st', 'click')
    onPickStation(e: MouseEvent) {
      const b = (e.target as Element).closest<HTMLElement>('.st');
      if (b) this.playFrom(this.stations, Number(b.dataset.i), this.listIso, this.listCountry);
    }

    // ---------------- 시트 (시간·날씨 / 방송국 / 세계) — 한 번에 하나만 ----------------
    private openSheet(el: HTMLElement) {
      const willOpen = !el.classList.contains('show');
      this.onSheetClose();
      if (willOpen) el.classList.add('show');
    }

    private onSheetClose() {
      stopVoice(); // 도감을 닫으면 소리도
      this.sheetEls.forEach((it) => it !== this.systemEl || !this.bookPinned ? it.classList.remove('show') : undefined); // 📌 고정한 책은 남는다
      this.readAir();
      this.writeUrl(); // 닫은 책·도감은 주소에서도 뺀다
    }

    // 닫기 버튼이 시트마다 있다
    @eventDelegate('.sheet-close', 'click')
    onSheetCloseClick(e?: MouseEvent) {
      // 고정한 책의 ✕ 는 잠깐 접어 두기: 고정은 그대로라 🌏 을 누르면 그 책이 그 자리로 다시 펼쳐진다 (고정 풀기는 📌)
      if (this.bookPinned && (e?.target as Element | undefined)?.closest('#system')) {
        this.systemEl.classList.remove('show');
        this.readAir();
        this.writeUrl();
        return;
      }
      this.onSheetClose();
    }

    @event('#btn-world', 'click')
    onWorldMenu() {
      // 책을 고정해 두었으면 🌏 은 그 책을 접었다 폈다 하는 토글 (책장은 책의 '‹ 책장' 으로)
      if (this.bookPinned && this.bookOpen) {
        this.systemEl.classList.toggle('show');
        return this.writeUrl();
      }
      this.openSheet(this.worldsEl);
      this.worldListEl.parentElement!.scrollTop = 0; // 다시 열면 책장 맨 위부터
    }

    @eventDelegate('#world-list [data-world]', 'click')
    async onPickWorld(e: MouseEvent) {
      const id = (e.target as Element).closest<HTMLElement>('[data-world]')?.dataset.world;
      if (id) await this.goWorld(id);
    }
    // 그 세계로 (지금 세계면 전체 보기로 줌 아웃)
    private async goWorld(id: string) {
      this.onSheetClose();
      this.closeInsideAll(); // 실내에 있었으면 나와서 간다
      // 지금 세계를 다시 누르면 전체 보기로 (줌 아웃)
      if (id === this.worldId) {
        this.target = { lon: this.lon, lat: clamp(this.lat, -30, 30), k: 1 };
        this.touch();
        return;
      }
      await this.travelToWorld(id);
      this.target = { lon: this.lon, lat: 15, k: 1 }; // 새 세계 전체가 화면에 차게 다가간다
      this.startFlight();
      this.toast(`${this.meta.icon} ${t('arrived', tr(this.meta.name))}`);
    }

    // ---------------- 입력 ----------------
    private touch() {
      this.lastInteract = now();
    }

    // 가로로 끌 때 경도 배율: 위도 φ 에서는 경도 1° 가 cos φ 만큼 짧아서, 그대로 두면 극지(다산기지 79°N)에서 손가락보다 5배 덜 움직였다.
    // 가까이 볼 때(지역 지도)는 1/cos φ 로 손가락 아래 땅이 그대로 따라오게, 지구본 전체를 볼 때는 원래대로(공 굴리듯) — k 2→6 사이에서 섞는다
    private get lonStretch() {
      const t = clamp((this.k - 2) / 4, 0, 1);
      return 1 + t * (1 / Math.max(0.08, Math.cos((this.lat * Math.PI) / 180)) - 1);
    }

    // 화면 점 (px, py) 아래의 땅이 그대로 그 자리에 있도록 줌 (핀치·휠)
    private zoomAround(px: number, py: number, factor: number) {
      const r = this.stageEl.getBoundingClientRect();
      const pt: LL = [px - r.left, py - r.top];
      this.syncProj();
      const ll = this.proj.invert?.(pt);
      this.k = clamp(this.k * factor, K_MIN, K_MAX);
      this.syncProj();
      const p2 = ll && !isNaN(ll[0]) ? this.proj(ll as LL) : null;
      if (p2 && geoDistance(ll as LL, [this.lon, this.lat]) < 1.4) {
        const deg = 180 / Math.PI / (this.R0 * this.k);
        this.lon = wrap(this.lon + (p2[0] - pt[0]) * deg * this.lonStretch);
        this.lat = clamp(this.lat - (p2[1] - pt[1]) * deg, -85, 85);
      }
      this.target = null;
      this.dirty = true;
    }

    private zoomInAt(px: number, py: number) {
      const r = this.stageEl.getBoundingClientRect();
      const ll = this.proj.invert?.([px - r.left, py - r.top]);
      if (!ll || isNaN(ll[0])) return;
      this.target = { lon: ll[0], lat: ll[1], k: clamp(this.k * 2.5, K_MIN, K_MAX) };
      this.touch();
    }

    @event('#stage', 'pointerdown')
    onDown(e: PointerEvent) {
      this.lastPointerType = e.pointerType;
      // 마커 위에서 시작해도 드래그·핀치로 받는다 (마커 누르기는 onUp 의 탭에서 처리 — 예전엔 여기서 빠져서 모바일 핀치가 마커 click 에 먹혔다)
      this.onSheetClose();
      this.langsEl.classList.remove('open');
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0, t: now() });
      try {
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      } catch {
        /* 이미 끝난 포인터 등 — 캡처 없이도 stage 에서 이벤트를 받는다 */
      }
      this.target = null;
      this.flight = undefined;
      this.wantId = undefined;
      this.stopFollow();
      this.touch();
    }

    @event('#stage', 'pointermove')
    onMove(e: PointerEvent) {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const moved = prev.moved + Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const before = Math.hypot(a.x - b.x, a.y - b.y);
        this.pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY, moved });
        const [c, d] = [...this.pointers.values()];
        const after = Math.hypot(c.x - d.x, c.y - d.y);
        if (before > 0) this.zoomAround((c.x + d.x) / 2, (c.y + d.y) / 2, after / before);
      } else {
        const deg = 180 / Math.PI / (this.R0 * this.k);
        this.lon = wrap(this.lon - (e.clientX - prev.x) * deg * this.lonStretch);
        this.lat = clamp(this.lat + (e.clientY - prev.y) * deg, -85, 85);
        this.pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY, moved });
      }
      this.dirty = true;
      this.touch();
    }

    @event('#stage', ['pointerup', 'pointercancel'])
    onUp(e: PointerEvent) {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      this.touch();
      if (p && e.type === 'pointerup' && p.moved < 8 && now() - p.t < 450 && !this.pointers.size) this.tapPick(e.clientX, e.clientY);
      // 터치 더블탭 → 그 자리로 확대 (모바일은 dblclick 이 안정적으로 오지 않는다)
      if (!p || e.type !== 'pointerup' || e.pointerType !== 'touch' || p.moved > 10 || now() - p.t > 300) return;
      const t = now();
      if (this.lastTap && t - this.lastTap.t < 330 && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 30) {
        this.lastTap = undefined;
        this.zoomInAt(e.clientX, e.clientY);
      } else this.lastTap = { x: e.clientX, y: e.clientY, t };
    }

    @event('#stage', 'wheel', { passive: false })
    onWheel(e: WheelEvent) {
      e.preventDefault();
      this.flight = undefined;
      this.wantId = undefined;
      this.stopFollow();
      this.zoomAround(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0018));
      this.touch();
    }

    @event('#stage', 'dblclick')
    onDbl(e: MouseEvent) {
      if (this.lastPointerType === 'touch') return; // 터치는 onUp 의 더블탭이 처리
      this.zoomInAt(e.clientX, e.clientY);
    }

    // ---------------- 📖 도감: 개체·지명·지구본 교통을 누르면 정보 팝업, 🎥 따라가기 ----------------
    // Dex: 누른 것 하나. geo = 지금 위치(경위도) — 따라가기는 이것만 본다 (장면 개체든 지구본 교통이든 같다)
    private follow?: { dex: Dex; k: number };
    private dex?: Promise<Map<string, DexEntry>>;
    private infoPick?: Dex;

    // 손가락 끝은 크다: 누른 점과 주변 몇 점을 훑어 처음 걸리는 것 (장면 개체·지명, 지구본 교통)
    private tapPick(x: number, y: number) {
      this.tapAt = [x, y]; // 지하철로 들어가는 원이 여기서 퍼진다
      const root = this.shadowRoot ?? w.document;
      // 마커(나라·지역 이름)가 먼저
      const marker = root.elementFromPoint(x, y)?.closest('.marker');
      const ms = marker && this.sectors.find((it) => it.id === marker.getAttribute('data-id'));
      if (ms) return void this.goRegion(this.worldId, ms.id);
      for (const [dx, dy] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [10, 10], [-10, 10], [10, -10], [-10, -10]]) {
        // WebKit(iOS) 의 elementsFromPoint 는 <use> 를 빼고 돌려준다 → 맨 위 하나(elementFromPoint)를 먼저 본다
        const top = root.elementFromPoint(x + dx, y + dy);
        for (const el of [...(top ? [top] : []), ...root.elementsFromPoint(x + dx, y + dy)]) {
          for (const [id, m] of this.mounted) {
            if (!m.wrap.contains(el) || this.sceneOpacity(id) < 0.5) continue;
            const picked = m.scene.pick(el);
            if (picked) return void this.showInfo(this.sceneDex(id, picked));
          }
          const tr = this.trafficEl.contains(el) ? this.traffic?.locate(el) : undefined;
          if (tr) return void this.showInfo({ use: tr.route.use, place: tr.route.name, moving: true, geo: tr.geo });
        }
      }
      // 설명이 붙은 지형(실시간 흑점): 누르면 출처·관측일을 지명 도감 모양으로
      for (const el of root.elementsFromPoint(x, y)) {
        const ft = this.feats.find((it) => it.el === el && it.f.desc);
        if (ft) return void this.showInfo({ label: { text: ft.f.name ?? '', at: [0, 0], info: { emoji: this.worldId === 'sun' ? '🌞' : this.meta?.icon ?? '🪐', kind: this.worldId === 'sun' ? '흑점' : '지형', title: ft.f.name, desc: ft.f.desc } }, moving: false });
      }
      // 밤 지구 층(오로라·도시 불빛): 위의 개체·교통이 하나도 안 걸렸을 때만 — 출처·관측 시각을 지명 도감 모양으로
      for (const [dx, dy] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]])
        for (const el of root.elementsFromPoint(x + dx, y + dy)) {
          if (!this.nightEl.contains(el) && !this.auroraLayer.contains(el)) continue;
          const aurora = !!el.closest('.aurora-h');
          if (!aurora && !el.classList.contains('lights')) continue;
          const max = Math.max(0, ...(this.aurora?.hemis.map((h) => h.max) ?? []));
          const title = aurora ? t('auroraTitle') : t('lightsTitle');
          const desc = aurora ? t('auroraDesc', max, this.aurora?.at.slice(0, 16).replace('T', ' ') + ' UTC') : t('lightsDesc');
          return void this.showInfo({ label: { text: title, at: [0, 0], info: { emoji: aurora ? '🌌' : '🌃', kind: '하늘', title, desc } }, moving: false });
        }
    }

    // 장면 개체·지명 → Dex (로컬 좌표 → 경위도)
    private sceneDex(id: string, picked: Picked): Dex {
      const sector = this.sectors.find((s) => s.id === id);
      const geo = (): LL | undefined => {
        const m = this.mounted.get(id);
        const b = sector?.bounds;
        if (!m || !b) return undefined;
        const [x, y] = picked.pos();
        const [sw, sh] = m.scene.size;
        return [b[0][0] + (x / sw) * (b[1][0] - b[0][0]), b[1][1] - (y / sh) * (b[1][1] - b[0][1])];
      };
      return { use: picked.use, label: picked.label, sectorId: id, place: sector?.name, moving: picked.moving, geo, key: picked.key };
    }

    private loadDex() {
      return (this.dex ??= w.fetch(DATA + 'entities.json').then((r) => r.json()).then((j: { entities: ({ id: string } & DexEntry)[] }) => new Map(j.entities.filter((it) => it.desc).map((it, i) => [it.id, { ...it, no: i + 1 }] as const))));
    }
    // 가상 이름: 나라·성별마다 seed 목록(200개)을 받아 두고, 사람마다 '세계/지역#배치번호.몇째' 해시로 하나를 고른다
    //   → 다시 눌러도·장면이 다시 붙어도·새로고침해도·다른 기기에서도 같은 사람은 같은 이름. 실패하면 이름 없이 (다음에 다시 받는다)
    //   seed 는 주소(seed=)로 — 바꾸면 모든 이름이 다른 목록으로, 링크를 공유하면 받는 쪽도 같은 이름
    private fakeSeed = 1; // 시작할 때 주소·저장값·무작위로 정한다
    private fakePools = new Map<string, Promise<string[]>>();
    private fakePool(locale: string, gender?: 'female' | 'male') {
      const key = `${locale}/${gender ?? ''}`;
      let p = this.fakePools.get(key);
      if (!p) this.fakePools.set(key, (p = fakeNames(w, locale, this.fakeSeed, gender).catch(() => [])));
      return { key, p };
    }
    private async fakeName(who: string, locale: string, gender?: 'female' | 'male') {
      const { key, p } = this.fakePool(locale, gender);
      const pool = await p;
      if (!pool.length && this.fakePools.get(key) === p) this.fakePools.delete(key);
      return pool.length ? pool[Math.abs(hash(who)) % pool.length] : undefined;
    }
    // 들어갈 수 있는 엔티티 id → 이름 (장면의 '점 + 이름' 표시용)
    private enterMap?: Promise<Map<string, Text>>;
    private enterNames() {
      return (this.enterMap ??= this.loadDex().then((m) => new Map([...m].filter(([, e]) => e.enter).map(([id, e]) => [id, e.name ?? e.title ?? id] as const))));
    }

    // 도감 그림: svg 하나짜리는 그 파일, 조립형(entity.json)은 front(없으면 첫) view 의 svg
    private async showInfo(d: Dex) {
      this.infoPick = d;
      let e: DexEntry | undefined;
      if (d.use) {
        e = (await this.loadDex()).get(d.use);
      } else if (d.label) {
        e = { ...d.label.info, title: d.label.info?.title ?? d.label.text }; // 지명 도감은 라벨에 함께 들어 있다
      }
      if (this.infoPick !== d) return; // 그 사이 다른 걸 눌렀다
      const title = tr(e?.title ?? e?.name) || d.use || '';
      this.infoTitleEl.textContent = d.use ? title : `${e?.emoji ?? (d.label ? '📍' : '🔎')} ${title}`;
      // 특징 없는 보행자(fake): 그 지역 나라 말로 된 가상 이름 — 받는 대로 제목 뒤에 붙인다. 같은 사람은 언제 봐도 같은 이름
      const locale = e?.fake && d.key ? FAKE_LOCALE[this.sectors.find((s) => s.id === d.sectorId)?.country ?? ''] : undefined;
      if (locale) void this.fakeName(`${this.worldId}/${d.sectorId}#${d.key}`, locale, e!.gender).then((n) => n && this.infoPick === d && (this.infoTitleEl.textContent = `${title} · ${n}`));
      // 도감 카드 그림 창: 개체면 실제 그림(움직임 그대로), 지명·지형이면 큰 이모지. 바탕색은 분류별
      const art = this.infoArtEl;
      art.style.setProperty('--art', ART_BG[e?.kind ?? (d.label ? '지명' : '')] ?? '#f3ead8');
      stopVoice();
      art.innerHTML = `${e?.no ? `<span class="art-no">No. ${String(e.no).padStart(3, '0')}</span>` : ''}<span class="art-ground"></span>${e?.voice ? `<canvas class="art-wave" width="240" height="40"></canvas><button class="art-play" title="${esc(t('listen'))}">▶</button>` : ''}`;
      this.infoVoice = e?.voice;
      // 지구본·장면과 같은 조립 결과(부품 포함)를 그대로 — 파일 하나만 <img> 로 띄우면 태풍 팔 같은 부품이 빠진다
      const ent = d.use ? await this.registry.load(d.use).catch(() => undefined) : undefined;
      if (this.infoPick !== d) return;
      if (ent) {
        art.insertAdjacentHTML('beforeend', `<svg class="art-pic" viewBox="0 0 ${ent.box.w} ${ent.box.h}" role="img" aria-label="${esc(title)}"><use href="#${ent.views.front ?? Object.values(ent.views)[0]}" width="${ent.box.w}" height="${ent.box.h}"/></svg>`);
      } else art.insertAdjacentHTML('beforeend', `<span class="art-emoji">${e?.emoji ?? (d.label ? '📍' : '🔎')}</span>`);
      this.infoKindEl.textContent = [e?.kind ? tKind(e.kind) : d.label ? t('placeName') : '', tr(d.place)].filter(Boolean).join(' · ');
      this.infoDescEl.textContent = tr(e?.desc) || t('noStory');
      this.btnFollowEl.style.display = d.moving ? '' : 'none';
      this.btnMetroGoEl.style.display = e?.metro && this.sectors.find((s) => s.id === d.sectorId)?.metro ? '' : 'none';
      const goW = e?.world ? this.worlds.find((it) => it.id === e.world) : undefined;
      this.btnWorldGoEl.style.display = goW && goW.id !== this.worldId ? '' : 'none';
      if (goW) {
        this.btnWorldGoEl.textContent = `${goW.icon} ${t('goWorld', tr(goW.name))}`;
        this.btnWorldGoEl.dataset.world = goW.id;
      }
      this.btnEnterEl.style.display = e?.enter && this.inside[this.inside.length - 1]?.path !== e.enter ? '' : 'none'; // 이미 그 안이면 '들어가기' 없음
      // 책·인물 목록에서 연 인물(장면 밖에서 연 도감): 그 인물이 사는 장면을 찾아 '만나러 가기'
      this.btnMeetEl.style.display = 'none';
      // 같은 사람의 다른 모습 (character 묶음): 작은 초상 줄 — 누르면 그 모습의 도감
      this.infoLooksEl.innerHTML = '';
      const chars = d.use ? await this.loadChars() : undefined;
      const me = d.use ? chars?.byId.get(chars.of.get(d.use) ?? '') : undefined;
      if (this.infoPick !== d) return;
      if (me && d.use) {
        const dexAll = await this.loadDex();
        const others = me.looks.filter((id) => id !== d.use).map((id) => [id, dexAll.get(id) ?? {}] as const);
        if (others.length) {
          const img = (use: string) => `${DATA}entities/${use}${use.endsWith('.svg') ? '' : '/front.svg'}`;
          this.infoLooksEl.innerHTML = `<span class="looks-h">${esc(t('otherLooks'))}</span>` + others.map(([id, x]) => `<button class="look" data-look="${esc(id)}"><img src="${img(id)}" alt="" loading="lazy"><span>${esc(tr(x.name ?? x.title ?? ''))}</span></button>`).join('');
        }
      }
      this.meetPick = undefined;
      if (d.use && !d.sectorId) {
        void this.findHome(d.use).then((home) => {
          if (!home || this.infoPick !== d) return;
          this.meetPick = { use: d.use!, home };
          this.btnMeetEl.textContent = `📍 ${t('meetGo', home.name)}`;
          this.btnMeetEl.style.display = '';
        });
      }
      this.enterPick = e?.enter ? { path: e.enter, name: e.name ?? e.title ?? title } : undefined;
      this.btnFollowEl.textContent = this.follow?.dex === d ? t('unfollow') : t('follow');
      this.onSheetClose();
      this.infoEl.classList.add('show');
      this.writeUrl();
    }

    // ---------------- 🚇 실시간 지하철 (metro.ts) — 입구를 누르거나 🚇 버튼으로 들어간다. 주소 metro=<sector>&line=<호선> ----------------
    private metroHere?: Sector; // 지금 보이는 지역 중 지하철이 있는 곳 (🚇 버튼)
    private metroOpen?: { sector: Sector; data: MetroData; line: string };
    private metroTrains: Train[] = [];
    private metroTimer = 0;
    private metroToken = 0;
    private tapAt?: LL;

    @event('#btn-world-go', 'click')
    onWorldGo(e: MouseEvent) {
      return this.onPickWorld(e);
    }

    @event('#btn-metro-go', 'click')
    onMetroGo() {
      const s = this.sectors.find((it) => it.id === this.infoPick?.sectorId);
      if (s?.metro) this.openMetro(s, undefined, this.tapAt);
    }

    @event('#btn-metro', 'click')
    onMetroButton(e: MouseEvent) {
      if (this.metroHere) this.openMetro(this.metroHere, undefined, [e.clientX, e.clientY]);
    }

    private async openMetro(sector: Sector, line?: string, from?: LL) {
      this.onSheetClose();
      const r = this.wrapEl.getBoundingClientRect();
      const [fx, fy] = from ?? [r.width / 2, r.height / 2];
      this.metroEl.style.setProperty('--mx', `${fx - r.left}px`);
      this.metroEl.style.setProperty('--my', `${fy - r.top}px`);
      this.metroEl.classList.add('show');
      this.metroTitleEl.textContent = t('metroTitle', tr(sector.name));
      try {
        const data: MetroData = this.metroOpen?.sector === sector ? this.metroOpen.data : await (await w.fetch(`${DATA}worlds/${this.worldId}/${sector.id}/${sector.metro}`)).json();
        const pick = data.lines.find((l) => l.id === line) ?? data.lines.find((l) => l.id === this.metroOpen?.line) ?? data.lines[1] ?? data.lines[0];
        this.metroOpen = { sector, data, line: pick.id };
        this.metroTabsEl.innerHTML = data.lines.map((l) => `<button class="m-tab" data-line="${l.id}" style="--c:${l.color}">${l.id}</button>`).join('');
        this.setMetroLine(pick.id);
      } catch {
        this.metroStatusEl.textContent = t('metroFail');
      }
    }

    private setMetroLine(id: string) {
      const m = this.metroOpen;
      const line = m?.data.lines.find((l) => l.id === id);
      if (!m || !line) return;
      m.line = id;
      this.metroTabsEl.querySelectorAll<HTMLElement>('.m-tab').forEach((b) => b.classList.toggle('on', b.dataset.line === id));
      this.metroBox = drawLine(this.metroSvgEl, line, w.innerWidth < 640 ? 0 : 0.72, this.metroBodyEl.clientWidth - 8); // 모바일은 처음에 노선 전체 → 핀치로 들어간다
      this.metroZ = 1;
      // 처음엔 노선 한가운데가 보이게 (스크롤되는 긴 노선)
      this.metroBodyEl.scrollLeft = (this.metroBodyEl.scrollWidth - this.metroBodyEl.clientWidth) / 2;
      this.metroBodyEl.scrollTop = (this.metroBodyEl.scrollHeight - this.metroBodyEl.clientHeight) / 2;
      this.metroTrains = [];
      this.metroInfoEl.textContent = t('metroHint');
      this.metroStatusEl.textContent = t('metroLoading');
      this.writeMetroUrl();
      w.clearTimeout(this.metroTimer);
      this.pollMetro();
    }

    // 열린 노선만 20초마다. 늦게 온 이전 노선 응답은 버린다
    private async pollMetro() {
      const m = this.metroOpen;
      if (!m || !this.metroEl.classList.contains('show')) return;
      const token = ++this.metroToken;
      const line = m.data.lines.find((l) => l.id === m.line)!;
      try {
        const trains = await fetchTrains(w, m.data, line);
        if (token !== this.metroToken) return;
        this.metroTrains = trains;
        drawTrains(w, this.metroSvgEl, trains);
        const time = new Date().toLocaleTimeString(getLang() === 'ko' ? 'ko-KR' : getLang() === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        this.metroStatusEl.textContent = t('metroCount', trains.length, time);
      } catch {
        if (token === this.metroToken) this.metroStatusEl.textContent = t('metroFail');
      }
      if (token === this.metroToken) this.metroTimer = w.setTimeout(() => this.pollMetro(), 20000);
    }

    // 줌: 휠(트랙패드 핀치 포함) · 두 손가락 핀치 · ＋/－ 버튼. 누른 곳이 제자리에 있게 크기를 바꾸고 스크롤을 맞춘다.
    // 끌기는 손가락·마우스 모두 직접 옮긴다 (touch-action: none — 모바일 페이지 스크롤과 다투지 않게, 월드와 같은 손맛)
    private metroBox?: LineBox;
    private metroZ = 1;
    private metroPointers = new Map<number, { x: number; y: number }>();

    private metroZoomAt(cx: number, cy: number, f: number) {
      const b = this.metroBox;
      if (!b) return;
      const z = clamp(this.metroZ * f, 0.6, 5);
      if (z === this.metroZ) return;
      const before = this.metroSvgEl.getBoundingClientRect();
      const ux = (cx - before.left) / before.width, uy = (cy - before.top) / before.height;
      this.metroZ = z;
      sizeLine(this.metroSvgEl, b, z);
      const after = this.metroSvgEl.getBoundingClientRect();
      this.metroBodyEl.scrollLeft += after.left + ux * after.width - cx;
      this.metroBodyEl.scrollTop += after.top + uy * after.height - cy;
    }

    @event('#metro-body', 'wheel', { passive: false })
    onMetroWheel(e: WheelEvent) {
      e.preventDefault();
      this.metroZoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    }

    @eventDelegate('.m-zoom', 'click')
    onMetroZoomBtn(e: MouseEvent) {
      const r = this.metroBodyEl.getBoundingClientRect();
      this.metroZoomAt(r.left + r.width / 2, r.top + r.height / 2, (e.target as Element).closest<HTMLElement>('.m-zoom')?.dataset.z === 'in' ? 1.5 : 1 / 1.5);
    }

    @event('#metro-body', 'pointerdown')
    onMetroDown(e: PointerEvent) {
      this.metroPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    @event('#metro-body', 'pointermove')
    onMetroMove(e: PointerEvent) {
      const prev = this.metroPointers.get(e.pointerId);
      if (!prev) return;
      if (this.metroPointers.size === 2) {
        const [a, b] = [...this.metroPointers.values()];
        const before = Math.hypot(a.x - b.x, a.y - b.y);
        this.metroPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [c, d] = [...this.metroPointers.values()];
        if (before > 0) this.metroZoomAt((c.x + d.x) / 2, (c.y + d.y) / 2, Math.hypot(c.x - d.x, c.y - d.y) / before);
        return;
      }
      if (e.pointerType !== 'mouse' || e.buttons) {
        this.metroBodyEl.scrollLeft -= e.clientX - prev.x;
        this.metroBodyEl.scrollTop -= e.clientY - prev.y;
      }
      this.metroPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    @event('#metro-body', ['pointerup', 'pointercancel', 'pointerleave'])
    onMetroUp(e: PointerEvent) {
      this.metroPointers.delete(e.pointerId);
    }

    @eventDelegate('#metro-tabs .m-tab', 'click')
    onMetroTab(e: MouseEvent) {
      const id = (e.target as Element).closest<HTMLElement>('.m-tab')?.dataset.line;
      if (id) this.setMetroLine(id);
    }

    @eventDelegate('#metro-svg', 'click')
    onMetroPick(e: MouseEvent) {
      const el = e.target as Element;
      const tr = el.closest<SVGGElement>('.m-tr');
      if (tr) return void (this.metroInfoEl.textContent = `🚇 ${(tr.dataset.title ?? '').replace(/^(\S+?)열차 /, '$1열차 · ').replace(/ (도착|출발|접근|이동|진입|정차) /, ' $1 · ')}`);
      const st = el.closest<SVGGElement>('.m-st');
      const line = this.metroOpen?.data.lines.find((l) => l.id === this.metroOpen?.line);
      if (!st || !line) return;
      const name = line.stations[Number(st.dataset.i)][1];
      const base = name.replace(/\(.*\)$/, '');
      const here = this.metroTrains.filter((it) => it.station === name || it.station === base || name.startsWith(it.station));
      this.metroInfoEl.textContent = here.length ? `🚉 ${t('metroAt', name)} — ${here.map((it) => `${it.no}열차 ${it.state} · ${it.dest}`).join(' / ')}` : `🚉 ${name} — ${t('metroNone')}`;
    }

    @event('#btn-metro-close', 'click')
    closeMetro() {
      this.metroEl.classList.remove('show');
      w.clearTimeout(this.metroTimer);
      this.metroToken++;
      this.writeMetroUrl();
    }

    // 지하철 화면 상태를 주소에 (공유 링크로 그대로 들어오게). 닫으면 뺀다. 나머지 파라미터는 writeUrl 이 그대로 둔다
    private writeMetroUrl() {
      const q = new URLSearchParams(w.location.search);
      const open = this.metroEl.classList.contains('show') && this.metroOpen;
      if (open) {
        q.set('metro', open.sector.id);
        q.set('line', open.line);
      } else {
        q.delete('metro');
        q.delete('line');
      }
      w.history.replaceState(w.history.state, '', `${w.location.pathname}?${q.toString()}`);
    }

    // ---------------- 🚪 들어가기: entities.json 의 enter = 안쪽 장면 폴더 (datas/world 기준, sector 와 같은 형식: sector.json + ground) ----------------
    // 어떤 엔티티든 enter 한 줄이면 도감에 '들어가기'. 실내는 지하철 화면처럼 전체 화면 위에 기존 mountScene 으로 그린다.
    // 실내 안에서 또 enter 가 있는 것을 누르면 한 겹 더 (나가기는 한 겹씩). 주소 in=<경로|경로…>
    private enterPick?: { path: string; name: Text };
    private inside: { path: string; name: Text; scene?: Scene }[] = [];
    private insideZ = 1;
    private insidePointers = new Map<number, { x: number; y: number }>();
    private insideDown?: LL;

    // 🎲·▶️ 후보에 넣을 실내: enter 가 있는 엔티티 + 그 엔티티가 지구본 교통으로 도는 세계 (world.json traffic)
    private interiorsP?: Promise<{ key: string; path: string; name: Text; world?: string }[]>;
    private interiors() {
      return (this.interiorsP ??= (async () => {
        const ent = [...(await this.loadDex())].filter(([, e]) => e.enter);
        if (!ent.length) return [];
        await this.loadWorldJsons(this.worlds.map((it) => it.id));
        const host = (id: string) => this.worlds.find((wm) => ((this.worldJsons.get(wm.id) as { traffic?: { use: string }[] } | undefined)?.traffic ?? []).some((r) => r.use === id))?.id;
        // 같은 실내를 가리키는 엔티티가 여럿이면(블립-A · 에어록) 하늘을 도는 쪽 하나만
        const out = new Map<string, { key: string; path: string; name: Text; world?: string }>();
        for (const [id, e] of ent) {
          const it = { key: 'in:' + e.enter!, path: e.enter!, name: e.name ?? e.title ?? id, world: host(id) };
          if (!out.get(it.path)?.world) out.set(it.path, it);
        }
        return [...out.values()];
      })());
    }

    // 실내로: 그 세계로 넘어간 뒤 원이 퍼지며 들어간다
    private async goInterior(it: { path: string; name: Text; world?: string }) {
      if (it.world && it.world !== this.worldId) await this.loadWorld(it.world);
      this.inside.forEach((x) => x.scene?.stop());
      this.inside = [{ path: it.path, name: it.name }];
      w.setTimeout(() => this.showInside(), 900);
    }

    // 🚪 바깥에서부터 실내로: ① 그 사람이 속한 책의 지역 장면 중 이 실내로 들어가는 개체(enter)가 놓인 곳을 찾아 날아가 가리키고 그 자리에서 원이 퍼지며 들어간다
    //   ② 그런 장면이 없으면(하늘을 도는 우주선 등) 그 세계로 날아가 잠깐 둘러본 뒤 들어간다
    private async enterVia(it: { path: string; name: Text; world?: string }, who: string) {
      const dex = await this.loadDex();
      const hosts = new Set([...dex].filter(([, e]) => e.enter === it.path).map(([id]) => id));
      const ms = await this.members(who);
      const sysId = Object.keys(this.systems).find((id) => this.systems[id].people?.some((b) => b.list.some((x) => ms.has(x.use))));
      const worlds = this.worlds.filter((wm) => (sysId ? wm.system === sysId : wm.id === (it.world ?? this.worldId)));
      let at: { world: string; sector: string } | undefined;
      for (const wm of worlds) {
        for (const sc of wm.sectors.filter((x) => x.local)) {
          const j: SectorJson | undefined = await w.fetch(`${DATA}worlds/${wm.id}/${sc.id}/sector.json`).then((r) => (r.ok ? r.json() : undefined)).catch(() => undefined);
          if (j?.placements.some((p) => hosts.has(p.use))) {
            at = { world: wm.id, sector: sc.id };
            break;
          }
        }
        if (at) break;
      }
      this.closeInsideAll();
      let from: LL | undefined;
      if (at) {
        await this.goRegion(at.world, at.sector, false, undefined, LINK_CLOSER);
        // 내려앉을 때까지 기다렸다가 그 건물을 찾아 가리킨다
        for (let i = 0; i < 40 && (this.flight || this.sceneOpacity(at.sector) < 0.5 || !this.mounted.get(at.sector)); i++) await new Promise((r) => w.setTimeout(r, 150));
        const m = this.mounted.get(at.sector);
        const el = m && [...m.scene.el.querySelectorAll('.inst')].find((x) => hosts.has(m.scene.pick(x)?.use ?? ''));
        if (el) {
          this.pointAt({ el, name: tr(it.name) }, 2500);
          const r = el.getBoundingClientRect();
          from = [r.left + r.width / 2, r.top + r.height / 2];
          await new Promise((r) => w.setTimeout(r, 1300));
        }
      } else {
        const wid = it.world ?? this.worldId;
        if (wid !== this.worldId) await this.travelToWorld(wid);
        this.target = { lon: this.lon, lat: 15, k: 1.4 };
        this.startFlight();
        await new Promise((r) => w.setTimeout(r, 1400));
      }
      this.inside = [{ path: it.path, name: it.name }];
      this.showInside(from);
    }

    private closeInsideAll() {
      if (!this.inside.length) return;
      this.inside.forEach((x) => x.scene?.stop());
      this.inside = [];
      this.insideEl.classList.remove('show');
      this.insideSvgEl.replaceChildren();
      this.writeInsideUrl();
    }

    @event('#btn-enter', 'click')
    onEnter() {
      if (!this.enterPick) return;
      this.onSheetClose();
      this.inside[this.inside.length - 1]?.scene?.stop(); // 바깥 겹은 멈춰 둔다 (나올 때 다시 붙인다)
      this.inside.push({ ...this.enterPick });
      this.showInside(this.tapAt);
    }

    private async openInsideLink(paths: string[]) {
      const all = [...(await this.loadDex()).values()];
      this.inside = paths.map((path) => {
        const e = all.find((it) => it.enter === path);
        return { path, name: e?.name ?? e?.title ?? path };
      });
      this.showInside();
    }

    private showInside(from?: LL) {
      const r = this.wrapEl.getBoundingClientRect();
      const [fx, fy] = from ?? [r.width / 2, r.height / 2];
      // 원의 중심은 화면 안으로: 건물이 화면 밖 멀리 있으면 원(150%)이 화면까지 닿지 않아, 실내가 열리고도 안 보였다
      this.insideEl.style.setProperty('--mx', `${clamp(fx - r.left, 0, r.width)}px`);
      this.insideEl.style.setProperty('--my', `${clamp(fy - r.top, 0, r.height)}px`);
      this.insideEl.classList.add('show');
      this.mountInside();
      this.writeInsideUrl();
    }

    private async mountInside() {
      const top = this.inside[this.inside.length - 1];
      if (!top) return;
      this.insideTitleEl.textContent = `🚪 ${tr(top.name)}`;
      const svg = this.insideSvgEl;
      svg.replaceChildren();
      const ns = (tag: string) => w.document.createElementNS(SVGNS, tag);
      const clip = ns('clipPath');
      clip.id = 'inside-clip';
      const clipPath = ns('path');
      clip.appendChild(clipPath);
      const defs = ns('defs');
      defs.appendChild(clip);
      const g = ns('g') as SVGGElement;
      svg.append(defs, g);
      svg.style.setProperty('--night', this.scenesEl.style.getPropertyValue('--night') || '0'); // 밖과 같은 시간대 불빛
      // 날씨는 바깥 장면(worlds/…)으로 들어온 때만 — 실내는 비·눈·바람 0
      for (const k of ['--rain', '--snow', '--wind']) svg.style.setProperty(k, top.path.startsWith('worlds/') ? this.scenesEl.style.getPropertyValue(k) || '0' : '0');
      // 세계 지역 장면(worlds/<세계>/<지역>)이면 그 bounds 로 경계 안 판정·잘라내기, 실내(interiors/…)는 장면 전체
      const [, wid, ...rest] = top.path.split('/');
      const bounds = top.path.startsWith('worlds/') ? this.worlds.find((it) => it.id === wid)?.sectors.find((it) => it.id === rest.join('/'))?.bounds : undefined;
      const scene = await mountScene(w, this.registry!, `${DATA}${top.path}/`, 'in-' + top.path.replace(/[^a-z0-9]/gi, '-'), g, bounds, await this.enterNames(), String(this.fakeSeed));
      if (this.inside[this.inside.length - 1] !== top) return scene.stop(); // 그 사이 나갔다
      top.scene = scene;
      const [sw, sh] = scene.size;
      svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
      const geo = scene.boundary?.geometry ?? scene.boundary;
      if (geo && bounds) {
        const [[w0, s0], [e0, n0]] = bounds;
        const polys: number[][][][] = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
        clipPath.setAttribute('d', polys.flat().map((ring) => 'M' + ring.map(([lo, la]) => `${(((lo - w0) / (e0 - w0)) * sw).toFixed(1)} ${(((n0 - la) / (n0 - s0)) * sh).toFixed(1)}`).join('L') + 'Z').join(''));
        g.setAttribute('clip-path', 'url(#inside-clip)');
      }
      // 비율이 화면과 달라 남는 여백은 장면 바탕색으로 칠한다 (장면 맨 아래 깔린 첫 rect 의 색). 세로 화면(모바일)은 높이를 채워 시작
      const bg = [...g.querySelectorAll('rect')].find((r) => !r.closest('defs, pattern, symbol, clipPath, mask, .inst'));
      let fill = bg ? w.getComputedStyle(bg).fill : '';
      const ref = /url\(["']?#([^"')]+)/.exec(fill)?.[1]; // 그라데이션이면 첫 색
      if (ref) fill = (g.querySelector(`[id="${ref}"] stop`) as SVGStopElement | null)?.getAttribute('stop-color') ?? '';
      this.insideBodyEl.style.background = fill;
      const bw = this.insideBodyEl.clientWidth - 8, bh = this.insideBodyEl.clientHeight - 8;
      this.insideZ = clamp(bh / sh / Math.min(bw / sw, bh / sh), 1, 3);
      this.sizeInside();
      this.insideBodyEl.scrollLeft = (this.insideBodyEl.scrollWidth - this.insideBodyEl.clientWidth) / 2;
      this.insideBodyEl.scrollTop = (this.insideBodyEl.scrollHeight - this.insideBodyEl.clientHeight) / 2;
    }

    // 화면에 맞춘 크기 × 줌 (장면 좌표는 viewBox 가 맡는다)
    private sizeInside() {
      const s = this.inside[this.inside.length - 1]?.scene;
      if (!s) return;
      const [sw, sh] = s.size;
      const fit = Math.min((this.insideBodyEl.clientWidth - 8) / sw, (this.insideBodyEl.clientHeight - 8) / sh);
      this.insideSvgEl.setAttribute('width', String(Math.round(sw * fit * this.insideZ)));
      this.insideSvgEl.setAttribute('height', String(Math.round(sh * fit * this.insideZ)));
      // 둘레 여백 = 보이는 칸의 절반: 실내 가장자리에 있는 인물도 화면 가운데로 끌어올 수 있게 (여백은 실내 바탕색으로 이어진다)
      this.insideSvgEl.style.margin = `${Math.round(this.insideBodyEl.clientHeight / 2)}px ${Math.round(this.insideBodyEl.clientWidth / 2)}px`;
    }
    // 실내 칸에서 실제로 보이는 곳: 고정한 책이 덮은 쪽(휴대폰 아래·PC 오른쪽)은 뺀다 — 따라가기·링크 이동은 여기 가운데로
    private insideView() {
      const b = this.insideBodyEl.getBoundingClientRect();
      let { left, top, right, bottom } = b;
      if (this.bookPinned && this.systemEl.classList.contains('show')) {
        const r = this.systemEl.getBoundingClientRect();
        if (r.top > top + b.height * 0.3) bottom = Math.min(bottom, r.top);
        else if (r.left > left + b.width * 0.3) right = Math.min(right, r.left);
      }
      return { cx: (left + right) / 2, cy: (top + bottom) / 2 };
    }

    // 실내 제목 → 이 실내로 들어오는 개체(우주선·건물)의 도감
    @event('#inside-title', 'click')
    async onInsideTitle() {
      const top = this.inside[this.inside.length - 1];
      if (!top) return;
      const dex = await this.loadDex();
      const hosts = [...dex].filter(([, e]) => e.enter === top.path);
      const pick = hosts.find(([, e]) => tr(e.name ?? e.title ?? '') === tr(top.name)) ?? hosts[0];
      if (pick) void this.showInfo({ use: pick[0], place: top.name, moving: false });
    }

    @event('#btn-inside-exit', 'click')
    exitInside() {
      this.inside.pop()?.scene?.stop();
      if (this.inside.length) this.mountInside();
      else {
        this.insideEl.classList.remove('show');
        this.insideSvgEl.replaceChildren();
      }
      this.writeInsideUrl();
    }

    private writeInsideUrl() {
      const q = new URLSearchParams(w.location.search);
      if (this.inside.length) q.set('in', this.inside.map((it) => it.path).join('|'));
      else q.delete('in');
      w.history.replaceState(w.history.state, '', `${w.location.pathname}?${q.toString()}`);
    }

    // 🎥 실내에서 따라가기: 개체가 실내 화면 가운데 오도록 스크롤을 부드럽게 옮긴다 (실내를 만지거나 나가면 멈춤)
    private insideFollow?: Picked;
    private insideFollowStart(p: Picked) {
      this.insideFollow = p;
      const v = this.insideView();
      if (this.insideZ < 2) this.insideZoomAt(v.cx, v.cy, 3 / this.insideZ); // 막 들어왔으면 실내 맞춤의 3배로 다가가고, 이미 당겨 보고 있으면 그 줌 그대로
    }
    private insideFollowStep(dt: number) {
      const s = this.inside[this.inside.length - 1]?.scene;
      if (!s || !this.inside.length) return void (this.insideFollow = undefined);
      const [x, y] = this.insideFollow!.pos();
      const sv = this.insideSvgEl.getBoundingClientRect(), v = this.insideView();
      const a = 1 - Math.exp(-dt * 4);
      this.insideBodyEl.scrollLeft += (sv.left + (x / s.size[0]) * sv.width - v.cx) * a;
      this.insideBodyEl.scrollTop += (sv.top + (y / s.size[1]) * sv.height - v.cy) * a;
    }

    // 줌·끌기: 지하철 화면과 같은 방식 (휠·핀치·＋/－, 마우스 끌기)
    private insideZoomAt(cx: number, cy: number, f: number) {
      const z = clamp(this.insideZ * f, 1, 6);
      if (z === this.insideZ) return;
      const before = this.insideSvgEl.getBoundingClientRect();
      const ux = (cx - before.left) / before.width, uy = (cy - before.top) / before.height;
      this.insideZ = z;
      this.sizeInside();
      const after = this.insideSvgEl.getBoundingClientRect();
      this.insideBodyEl.scrollLeft += after.left + ux * after.width - cx;
      this.insideBodyEl.scrollTop += after.top + uy * after.height - cy;
    }

    @event('#inside-body', 'wheel', { passive: false })
    onInsideWheel(e: WheelEvent) {
      e.preventDefault();
      this.insideFollow = undefined;
      this.touch();
      this.insideZoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    }

    @eventDelegate('.i-zoom', 'click')
    onInsideZoomBtn(e: MouseEvent) {
      const r = this.insideBodyEl.getBoundingClientRect();
      this.insideZoomAt(r.left + r.width / 2, r.top + r.height / 2, (e.target as Element).closest<HTMLElement>('.i-zoom')?.dataset.z === 'in' ? 1.5 : 1 / 1.5);
    }

    @event('#inside-body', 'pointerdown')
    onInsideDown(e: PointerEvent) {
      this.insideFollow = undefined;
      this.touch();
      this.insidePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.insideDown = [e.clientX, e.clientY];
    }

    @event('#inside-body', 'pointermove')
    onInsideMove(e: PointerEvent) {
      const prev = this.insidePointers.get(e.pointerId);
      if (!prev) return;
      if (this.insidePointers.size === 2) {
        const [a, b] = [...this.insidePointers.values()];
        const before = Math.hypot(a.x - b.x, a.y - b.y);
        this.insidePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [c, d] = [...this.insidePointers.values()];
        if (before > 0) this.insideZoomAt((c.x + d.x) / 2, (c.y + d.y) / 2, Math.hypot(c.x - d.x, c.y - d.y) / before);
        return;
      }
      if (e.pointerType !== 'mouse' || e.buttons) {
        this.insideBodyEl.scrollLeft -= e.clientX - prev.x;
        this.insideBodyEl.scrollTop -= e.clientY - prev.y;
      }
      this.insidePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    @event('#inside-body', ['pointerup', 'pointercancel', 'pointerleave'])
    onInsideUp(e: PointerEvent) {
      this.insidePointers.delete(e.pointerId);
    }

    // 실내 개체·지명을 누르면 기존 도감 (끌기 끝의 클릭은 무시)
    @eventDelegate('#inside-svg', 'click')
    onInsidePick(e: MouseEvent) {
      if (this.insideDown && Math.hypot(e.clientX - this.insideDown[0], e.clientY - this.insideDown[1]) > 6) return;
      const top = this.inside[this.inside.length - 1];
      const picked = top?.scene?.pick(e.target as Element);
      if (!picked) return;
      this.tapAt = [e.clientX, e.clientY];
      this.showInfo({ use: picked.use, label: picked.label, place: top.name, moving: false });
    }

    // 🔊 도감 ▶: 개체 소리를 만들어 틀고, 나는 동안 그림 창 아래에 음파 막대를 그린다. 다시 누르면 멈춤
    private infoVoice?: Voice;
    @eventDelegate('.art-play', 'click')
    onArtPlay(e: MouseEvent) {
      const btn = (e.target as Element).closest<HTMLButtonElement>('.art-play')!;
      if (btn.classList.contains('on')) return stopVoice();
      const v = this.infoVoice;
      const p = v && playVoice(w, v);
      if (!p) return;
      const cv = this.infoArtEl.querySelector<HTMLCanvasElement>('.art-wave');
      const g = cv?.getContext('2d');
      const bins = new Uint8Array(p.analyser.frequencyBinCount);
      const end = now() + p.dur * 1000 + 250;
      btn.classList.add('on');
      btn.textContent = '■';
      cv?.classList.add('on');
      const draw = () => {
        if (!btn.isConnected || now() > end) {
          btn.classList.remove('on');
          btn.textContent = '▶';
          cv?.classList.remove('on');
          return;
        }
        if (g && cv) {
          p.analyser.getByteFrequencyData(bins);
          g.clearRect(0, 0, cv.width, cv.height);
          const n = 24, bw = cv.width / n;
          g.fillStyle = '#e0844f';
          for (let i = 0; i < n; i++) {
            const v = bins[Math.floor((i / n) * bins.length * 0.6)] / 255;
            const h = Math.max(2, v * cv.height);
            g.beginPath();
            g.roundRect(i * bw + 2, (cv.height - h) / 2, bw - 4, h, 3);
            g.fill();
          }
        }
        w.requestAnimationFrame(draw);
      };
      draw();
    }

    // 📍 인물이 사는 곳 찾기: 묶음 인물 목록의 '사는 세계' → 그 세계 장면들(sector.json) → 없으면 그 묶음의 다른 세계·실내.
    //   장면 파일은 장면을 붙일 때 어차피 받는 것이라 브라우저 캐시를 탄다. 따로 만든 색인이 없어 장면을 고쳐도 늘 맞다
    private homes = new Map<string, Promise<Home | undefined>>();
    private meetPick?: { use: string; home: Home };
    // 인물 목록: id → 인물, 개체 id → 그 개체가 모습인 인물 id
    private charsP?: Promise<{ byId: Map<string, CharJson>; of: Map<string, string> }>;
    private loadChars() {
      return (this.charsP ??= w.fetch(DATA + 'characters.json').then((r) => (r.ok ? r.json() : { characters: {} })).catch(() => ({ characters: {} })).then((j: { characters: Record<string, CharJson> }) => {
        const byId = new Map(Object.entries(j.characters ?? {}));
        const of = new Map<string, string>();
        byId.forEach((c, id) => c.looks.forEach((u) => of.set(u, id)));
        return { byId, of };
      }));
    }
    // 같은 사람의 모든 모습: 개체 id 또는 인물 id → 개체 id 들 (인물에 안 묶인 개체면 자기 하나)
    private async members(idOrChar: string): Promise<Set<string>> {
      const { byId, of } = await this.loadChars();
      const c = byId.get(idOrChar) ?? byId.get(of.get(idOrChar) ?? '');
      return new Set(c ? c.looks : [idOrChar]);
    }
    private findHome(use: string) {
      let p = this.homes.get(use);
      if (p) return p;
      p = (async (): Promise<Home | undefined> => {
        const ms = await this.members(use);
        // 이 모습이 있는 장면을 먼저, 없으면 같은 사람의 다른 모습이 있는 장면
        const has = async (url: string) => {
          const j: SectorJson | undefined = await w.fetch(url).then((r) => (r.ok ? r.json() : undefined)).catch(() => undefined);
          return j?.placements.some((it) => it.use === use) ? 2 : j?.placements.some((it) => ms.has(it.use)) ? 1 : 0;
        };
        const sysId = Object.keys(this.systems).find((id) => this.systems[id].people?.some((b) => b.list.some((it) => ms.has(it.use))));
        const lived = sysId ? this.systems[sysId].people!.flatMap((b) => b.list).find((it) => ms.has(it.use))?.world : undefined;
        const worlds = this.worlds.filter((it) => it.id === lived).concat(sysId ? this.worlds.filter((it) => it.system === sysId && it.id !== lived) : []);
        // 파일을 하나씩 받으면 휴대폰에선 버튼이 30초 뒤에야 떴다 — 한꺼번에 받고, 고르는 순서만 지킨다
        let other: Home | undefined;
        const places = worlds.flatMap((wm) => wm.sectors.filter((it) => it.local).map((s) => ({ wm, s })));
        const hits = await Promise.all(places.map(({ wm, s }) => has(`${DATA}worlds/${wm.id}/${s.id}/sector.json`)));
        for (const [i, { wm, s }] of places.entries()) {
          if (hits[i] === 2) return { world: wm.id, sector: s.id, name: tr(s.name) };
          if (hits[i] === 1) other ??= { world: wm.id, sector: s.id, name: tr(s.name) };
        }
        // 건물로 들어가는 실내는 world 가 없다(하늘을 도는 것만 있음) — 건너뛰지 않고, 그 사람이 사는 세계로 간다
        const rooms = (await this.interiors()).filter((it) => !sysId || !it.world || worlds.some((wm) => wm.id === it.world));
        const found = await Promise.all(rooms.map((it) => has(`${DATA}${it.path}/sector.json`)));
        for (const [i, it] of rooms.entries()) {
          const home = { world: it.world ?? lived ?? this.worldId, inside: it, name: tr(it.name) };
          if (found[i] === 2) return home;
          if (found[i] === 1) other ??= home;
        }
        return other;
      })();
      this.homes.set(use, p);
      return p;
    }
    // 👇 링크로 간 곳 표시: 인물이면 그 인물 머리 위, 장소면 그 장소 가운데 위에 통통 튀는 화살표 (몇 초 뒤·손으로 움직이면 사라짐)
    private pointer?: { el?: Element; ll?: LL; name: string; until: number; place?: string };
    private pointAt(p: { el?: Element; ll?: LL; name: string; place?: string }, ms = 7000) {
      this.pointer = { ...p, until: now() + ms };
      this.pointerEl.querySelector('.pointer-name')!.textContent = p.name;
      this.pointerEl.style.display = 'none'; // 다시 나타나며 톡 튀어 오르게 (애니메이션 다시)
    }
    private pointPlace(worldId: string, sectorId: string) {
      const s = this.worldId === worldId ? this.sectors.find((it) => it.id === sectorId) : undefined;
      const b = s?.focus ?? s?.bounds;
      if (b && s) this.pointAt({ ll: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], name: tr(s.name), place: `${worldId}/${sectorId}` }, 9000);
    }
    private pointerStep() {
      const p = this.pointer, dom = this.pointerEl, ring = this.pointerRingEl;
      let top: [number, number] | undefined, foot: [number, number] | undefined;
      if (p && now() < p.until) {
        if (p.el?.isConnected) {
          const r = p.el.getBoundingClientRect(), wr = this.wrapEl.getBoundingClientRect();
          if (r.width || r.height) {
            const x = r.left + r.width / 2 - wr.left;
            top = [x, r.top - wr.top];
            foot = [x, r.bottom - wr.top - r.height * 0.06];
          }
        } else if (p.ll) {
          const pt = (this.proj(p.ll) as [number, number] | null) ?? undefined;
          if (pt) [top, foot] = [[pt[0], pt[1] - 6], pt];
        }
      }
      if (!top || !foot) {
        if (p && (now() >= p.until || (p.el && !p.el.isConnected))) this.pointer = undefined;
        if (dom.style.display !== 'none') dom.style.display = ring.style.display = 'none';
        return;
      }
      dom.style.display = ring.style.display = '';
      dom.style.transform = `translate(${top[0].toFixed(1)}px, ${top[1].toFixed(1)}px)`;
      ring.style.transform = `translate(${foot[0].toFixed(1)}px, ${foot[1].toFixed(1)}px)`;
    }

    // 링크에 적힌 장소 → Home ('세계/지역' 또는 'interiors/…')
    private async homeAt(at: string): Promise<Home | undefined> {
      if (at.startsWith('interiors/')) {
        const it = (await this.interiors()).find((x) => x.path === at);
        return it && { world: it.world ?? this.worldId, inside: it, name: tr(it.name) };
      }
      const j = at.indexOf('/');
      const wm = this.worlds.find((x) => x.id === at.slice(0, j));
      const s = wm?.sectors.find((x) => x.id === at.slice(j + 1));
      return wm && s ? { world: wm.id, sector: s.id, name: tr(s.name) } : undefined;
    }

    // 그 장면(또는 실내)으로 바로 가서, 내려앉으면 그 인물을 찾아 따라간다
    private meetWant?: { use: string; home: Home; at: number; ready?: boolean; direct?: boolean; ms?: Set<string> };
    // 다른 모습 → 그 모습의 도감 (거기서 '만나러 가기' 로 그 모습이 있는 곳으로)
    @eventDelegate('[data-look]', 'click')
    onPickLook(e: MouseEvent) {
      const use = (e.target as Element).closest<HTMLElement>('[data-look]')!.dataset.look!;
      void this.showInfo({ use, moving: false });
    }

    @event('#btn-meet', 'click')
    onMeet() {
      if (this.meetPick) this.meet(this.meetPick.use, this.meetPick.home);
    }
    private meet(use: string, home: Home) {
      const m = { use, home };
      this.onSheetClose();
      const want: NonNullable<typeof this.meetWant> = { use: m.use, home: m.home, at: now() };
      void this.members(use).then((ms) => (want.ms = ms)); // 그 장면에 있는 '그 사람의 어떤 모습' 이든 찾는다
      this.meetWant = want;
      this.toast(`📍 ${t('goingTo', m.home.name)}`);
      const top = this.inside[this.inside.length - 1];
      // 다른 곳의 인물이면 지금 보던 실내는 닫는다 (실내 따라가기·화살표도 함께) — 같은 실내 안의 인물만 그대로 둔다
      const leaving = this.inside.length > 0 && !(m.home.inside && top?.path === m.home.inside.path);
      if (leaving) {
        this.insideFollow = undefined;
        this.pointer = undefined;
      }
      if (m.home.inside && top?.path === m.home.inside.path && top.scene) {
        want.ready = true; // 이미 그 실내 안: 다시 들어가지 않고 그 자리에서 옮겨 간다 (깜빡임·초기화 없이)
      } else if (m.home.inside) {
        // 실내라도 바깥부터: 그 세계로 날아가 실내가 달린 곳(지역 장면의 건물·우주선)을 비춘 뒤 거기서 들어간다
        void this.enterVia(m.home.inside, use).then(() => (want.ready = true));
      } else if (!leaving && this.worldId === m.home.world && this.sceneOpacity(m.home.sector!) > 0.5) {
        want.ready = true; // 이미 그 장면: 날지 않고 그 자리에서 찾아 다가간다 (줌 아웃 없이)
        want.direct = true;
      } else void this.goRegion(m.home.world, m.home.sector!, false, undefined, LINK_CLOSER * MEET_CLOSER).then(() => (want.ready = true)); // 처음부터 인물 크기로 내려앉는다
    }
    @setInterval(700)
    async onMeetTick() {
      const mw = this.meetWant;
      if (!mw?.ready || !mw.ms) return;
      const isHim = (u?: string) => !!u && mw.ms!.has(u);
      if (now() - mw.at > 60000) return void (this.meetWant = undefined); // 손으로 움직여 비행이 끊겼다
      // 이름은 찾은 그 모습 기준: 인물(characters.json)이면 사람 이름(장 발장), 아니면 그 개체 이름
      const dexAll = await this.loadDex();
      const chars = await this.loadChars();
      const label = (u?: string) => {
        const c = u ? chars.byId.get(chars.of.get(u) ?? '') : undefined;
        const e = u ? dexAll.get(u) : undefined;
        return { name: tr(c?.name ?? e?.name ?? e?.title ?? ''), emoji: e?.emoji ?? '' };
      };
      if (mw.home.inside) {
        const top = this.inside[this.inside.length - 1];
        if (top?.path !== mw.home.inside.path || !top.scene) return;
        const el = [...top.scene.el.querySelectorAll('.inst')].find((it) => isHim(top.scene!.pick(it)?.use));
        const p = el && top.scene.pick(el);
        if (!p) return; // 실내 그림이 아직 다 안 올라왔다 — 다음 틱에 다시 (안 나타나면 위의 시간 제한이 끝낸다)
        this.meetWant = undefined;
        const lb = label(p.use);
        this.insideFollowStart(p);
        this.pointAt({ el, name: lb.name });
        return this.toast(`🎥 ${lb.emoji} ${t('chaseNow', lb.name)}`);
      }
      const sid = mw.home.sector!;
      if (this.worldId !== mw.home.world || this.flight || this.sceneOpacity(sid) < 0.5) return;
      const m = this.mounted.get(sid);
      if (!m) return;
      this.meetWant = undefined;
      const el = [...m.scene.el.querySelectorAll('.inst')].find((it) => isHim(m.scene.pick(it)?.use));
      const p = el && m.scene.pick(el);
      if (!p) return;
      const lb = label(p.use);
      this.pointAt({ el, name: lb.name });
      this.target = null;
      this.wantId = sid;
      this.follow = { dex: this.sceneDex(sid, p), k: this.k }; // 보고 있던 줌 그대로 따라간다
      this.touch();
      this.toast(`🎥 ${lb.emoji} ${t('chaseNow', lb.name)}`);
    }

    @event('#btn-follow', 'click')
    onFollow() {
      const d = this.infoPick;
      if (!d) return;
      if (this.follow?.dex === d) return this.stopFollow();
      this.follow = { dex: d, k: this.k }; // 보고 있던 줌 그대로 따라간다 (줌은 사용자가 정한다)
      this.target = null;
      this.wantId = d.sectorId; // 따라가는 동안 장면이 떨어지지 않게
      this.btnFollowEl.textContent = t('unfollow');
      this.onSheetClose();
      this.toast(t('following'));
    }

    private stopFollow() {
      this.pointer = undefined; // 손으로 움직이면 화살표도 치운다
      if (!this.follow) return;
      this.follow = undefined;
      if (this.btnFollowEl) this.btnFollowEl.textContent = t('follow');
    }

    // 따라가는 것의 지금 경위도로 카메라 중심을 부드럽게 옮긴다
    private followStep(dt: number) {
      const f = this.follow!;
      const ll = f.dex.geo?.();
      if (!ll) return this.stopFollow();
      const a = 1 - Math.exp(-dt * 4);
      this.lon += wrap(ll[0] - this.lon) * a;
      this.lat += (clamp(ll[1], -85, 85) - this.lat) * a;
      this.k = Math.exp(Math.log(this.k) + (Math.log(f.k) - Math.log(this.k)) * a);
      this.dirty = true;
    }


    // ---------------- 🔍 지역 검색 · 목록 (만들어진 지역만, 모든 세계) ----------------
    private isoOf = new Map<string, string>(); // 지구 sector → 국가 코드 (국기 표시용, 지구를 불러올 때 채움)

    private regions(filter = '') {
      const q = filter.trim().toLowerCase();
      return this.worlds.flatMap((wm) =>
        wm.sectors
          .filter((s) => s.local)
          .map((s) => ({ wm, s, label: `${allText(wm.name)} ${allText(s.name)} ${s.id}`.toLowerCase() }))
          .filter((r) => !q || r.label.includes(q)),
      );
    }

    private searchKind: 'all' | 'place' | 'person' = 'all';
    private people?: { id: string; name: Text; label: string; worlds: Set<string>; famous: boolean }[];
    private peopleP?: Promise<void>;
    // 어느 세계에 누가 사는지: 지역·실내의 sector.json 을 한 번 훑는다. 실내의 세계는 그리로 들어가는 건물이 선 곳
    private loadPeople() {
      return (this.peopleP ??= (async () => {
        const dex = await this.loadDex();
        const sector = async (url: string): Promise<SectorJson | undefined> => w.fetch(url).then((r) => (r.ok ? r.json() : undefined)).catch(() => undefined);
        const lives = new Map<string, Set<string>>(), roomWorld = new Map<string, string>();
        const add = (j: SectorJson | undefined, wid: string, at?: string) => j?.placements.forEach((p) => {
          const set = (lives.get(p.use) ?? new Set<string>()).add(wid);
          lives.set(p.use, at ? set.add(at) : set);
          const enter = dex.get(p.use)?.enter;
          if (enter) roomWorld.set(enter, wid);
        });
        const places = this.worlds.flatMap((wm) => wm.sectors.filter((x) => x.local).map((x) => ({ wid: wm.id, at: `${wm.id}/${x.id}`, url: `${DATA}worlds/${wm.id}/${x.id}/sector.json` })));
        (await Promise.all(places.map((x) => sector(x.url)))).forEach((j, i) => add(j, places[i].wid, places[i].at));
        const rooms = await this.interiors();
        (await Promise.all(rooms.map((r) => sector(`${DATA}${r.path}/sector.json`)))).forEach((j, i) => {
          const wid = rooms[i].world ?? roomWorld.get(rooms[i].path);
          if (wid) add(j, wid);
        });
        const famous = new Set(Object.values(this.systems).flatMap((x) => x.people ?? []).flatMap((b) => b.list.map((p) => p.use)));
        this.people = [...lives].flatMap(([id, worlds]) => {
          const e = dex.get(id);
          return e?.kind === '사람' && e.name ? [{ id, name: e.name, label: allText(e.name).toLowerCase(), worlds, famous: famous.has(id) }] : [];
        }).sort((a, b) => +b.famous - +a.famous);
      })());
    }

    private renderSearch() {
      const value = this.searchInputEl.value, q = value.trim().toLowerCase(), kind = this.searchKind;
      this.searchEl.querySelectorAll<HTMLElement>('[data-search-kind]').forEach((b) => b.classList.toggle('on', b.dataset.searchKind === kind));
      if (kind !== 'place' && !this.people) void this.loadPeople().then(() => this.searchEl.classList.contains('show') && this.renderSearch());
      const places = kind === 'person' ? [] : this.regions(value);
      const people = kind === 'place' ? [] : (this.people ?? []).filter((p) => !q || p.label.includes(q));
      // 지금 보는 세계의 지역·인물 먼저, 그다음 나머지
      const placeRow = ({ wm, s }: (typeof places)[number]) => {
        // 섬·해안 지역은 국가 폴리곤 밖이라 위치로 못 찾는다 → sector.country 를 먼저 본다
        const flag = flagOf(s.country ?? this.isoOf.get(s.id));
        const here = wm.id === this.worldId && this.sceneOpacity(s.id) > 0.5;
        return `<button class="st region${here ? ' on' : ''}" data-world="${wm.id}" data-sector="${esc(s.id)}"><span class="st-name">${flag || wm.icon} ${esc(tr(s.name))}</span><span class="st-km">${wm.icon} ${esc(tr(wm.name))}</span></button>`;
      };
      const personRow = (p: NonNullable<typeof this.people>[number]) =>
        `<button class="st" data-find="${esc(p.id)}"><span class="st-name"><img src="${DATA}entities/${esc(p.id)}${p.id.endsWith('.svg') ? '' : '/front.svg'}" alt="" loading="lazy" width="20" height="30" style="vertical-align:middle;margin-right:6px">${esc(tr(p.name))}</span><span class="st-km">👤</span></button>`;
      const inHere = (p: { worlds: Set<string> }) => p.worlds.has(this.worldId);
      // shortcut: 인물은 1500명이 넘어 앞의 100명만 그린다 — 나머지는 이름으로 찾기
      const cap = kind === 'person' ? 100 : 30;
      // 화면에 보이는 지역에 사는 사람이 맨 앞
      const shown = [...this.mounted.keys()].filter((id) => this.sceneOpacity(id) > 0.5).map((id) => `${this.worldId}/${id}`);
      const onScreen = (p: { worlds: Set<string> }) => +shown.some((at) => p.worlds.has(at));
      const near = people.filter(inHere).sort((a, b) => onScreen(b) - onScreen(a)), far = q || !near.length ? people.filter((p) => !inHere(p)) : [];
      // 전체: 인물이 지역 수십 곳 아래에 묻히지 않게, 지금 세계의 인물 몇 명 → 지금 세계의 지역 → 나머지
      const html = near.slice(0, kind === 'person' ? cap : 8).map(personRow).join('') +
        places.filter((r) => r.wm.id === this.worldId).map(placeRow).join('') +
        (kind === 'person' ? '' : near.slice(8, cap).map(personRow).join('')) +
        places.filter((r) => r.wm.id !== this.worldId).map(placeRow).join('') +
        far.slice(0, cap).map(personRow).join('');
      this.searchListEl.innerHTML = html || `<div class="st-empty">${esc(kind !== 'place' && !this.people ? '…' : t('noRegion', value))}</div>`;
    }
    @eventDelegate('[data-search-kind]', 'click')
    onSearchKind(e: MouseEvent) {
      this.searchKind = (e.target as Element).closest<HTMLElement>('[data-search-kind]')!.dataset.searchKind as 'all' | 'place' | 'person';
      this.renderSearch();
    }
    @eventDelegate('[data-find]', 'click')
    onFindPerson(e: MouseEvent) {
      const use = (e.target as Element).closest<HTMLElement>('[data-find]')!.dataset.find!;
      this.onSheetClose();
      this.goPerson(use);
    }
    // 그 사람이 있는 장면으로 날아가 따라간다 (사는 곳이 없으면 도감)
    private goPerson(use: string, at?: string) {
      void (at ? this.homeAt(at) : this.findHome(use)).then(async (home) => (home ? this.meet(use, home) : this.showInfo({ use: [...(await this.members(use))][0], moving: false })));
    }

    // 지역으로 갈 때 줌의 기준은 '사람 키가 화면에서 몇 px' — 어느 지역이든 사람이 같은 크기로 보인다 (난쟁이 지역·거인 지역 없음).
    //   지역마다 실제 크기도(독도 ↔ 도쿄) 장면에 그린 사람 키도(8 ~ 48 단위) 달라서 지구본 줌 숫자로는 맞출 수 없다.
    //   keepZoom(자동·무작위 이동): 지금 보는 장면의 사람 크기를 이어 간다. 아니면(지역 누르기·검색) 기본 크기 PERSON_PX
    //   사람이 없는 장면이 끼면: 이어 갈 때는 장면 단위끼리, 처음 갈 때는 지역 전체가 꼭 차게
    private goToken = 0;
    // closer: 기본 사람 크기보다 이만큼 더 다가간다 (책 속 링크·장소로 갈 때 — 장소를 '보러' 가는 것이라 조금 가깝게)
    //   링크·만나기·따라가기(closer ≠ 1)는 지금 장면을 보고 있으면 그 줌(사람이 화면에 보이는 크기)을 무조건 그대로 지킨다. 지구본에서 출발할 때만 closer 배 크기로
    private async goRegion(worldId: string, sectorId: string, keepZoom = false, from = keepZoom ? this.viewing() : undefined, closer = 1) {
      const wasInside = this.inside.length > 0;
      this.closeInsideAll(); // 실내에 있었으면 나와서 간다 (🎲·검색·자동 여행 모두 여기로)
      // 사용자 줌 지키기: 단, 실내에서 나왔으면 바깥 줌은 들어가기 전 것이라 '지금 보던 줌'이 아니다 → 인물 크기로 내려앉는다
      const curPx = closer !== 1 && !wasInside ? await this.personPxNow() : undefined;
      const fromInfo = from && (await this.sceneScale(this.worldId, from.s.id));
      const moved = worldId !== this.worldId;
      const token = ++this.goToken;
      if (moved) await this.travelToWorld(worldId);
      const s = this.sectors.find((it) => it.id === sectorId);
      const to = s?.local && s.bounds ? await this.sceneScale(worldId, sectorId) : undefined;
      if (token !== this.goToken) return; // 가는 도중 다른 곳(🎲 등)을 골랐다
      let k: number | undefined;
      if (to && s?.bounds) {
        const toPx = (px: number) => (px * to.sw) / this.boundsPx(s.bounds!)[0]; // 장면 1 단위를 화면 px 로 → 줌
        const fromUnitPx = from && fromInfo ? (from.k * this.boundsPx(from.s.bounds!)[0]) / fromInfo.sw : undefined;
        if (to.personH) k = toPx((curPx ?? (fromUnitPx && fromInfo!.personH ? fromUnitPx * fromInfo!.personH : this.W * PERSON_PX) * closer) / to.personH);
        else if (fromUnitPx) k = toPx(fromUnitPx);
        // 사람을 크게 그린 장면은 사람 크기에 맞추면 장면이 점처럼 작아진다 → 장면이 화면 짧은 변의 80% 보다 작게는 내려앉지 않는다
        if (k !== undefined) k = Math.max(k, (Math.min(this.W, this.H) * 0.8) / this.boundsPx(s.bounds)[0]);
      }
      if (s) this.flyTo(s, k);
      if (moved && this.flight) this.flight.dur = Math.min(this.flight.dur, 1800); // 세계를 건너왔으면 내려앉기는 짧게
    }

    // 다른 세계(달·화성)로: 지금 세계를 끝까지 줌 아웃 → 화면이 스르륵 바뀜 → 새 세계 전체 모습에서 시작
    private async travelToWorld(worldId: string) {
      if (this.k > K_MIN * 1.05) {
        this.target = { lon: this.lon, lat: this.lat, k: K_MIN };
        await new Promise<void>((r) => {
          this.startFlight(r);
          if (this.flight) this.flight.dur = Math.min(this.flight.dur, 900); // 떠나는 줌 아웃은 짧게
        });
      }
      const st = this.stageEl;
      st.style.transition = 'opacity .25s ease';
      st.style.opacity = '0';
      await new Promise((r) => w.setTimeout(r, 250));
      await this.loadWorld(worldId, { lon: this.lon, lat: 15, k: K_MIN });
      st.style.opacity = '1';
      await new Promise((r) => w.setTimeout(r, 150));
    }

    // 지금 보고 있는 장면과 줌 (날아가는 중이면 도착할 줌). 장면 밖이면 undefined
    private viewing() {
      const fid = this.flight ? this.wantId : undefined;
      const id = fid ?? [...this.mounted.keys()].find((it) => this.sceneOpacity(it) > 0.5);
      const s = id ? this.sectors.find((it) => it.id === id) : undefined;
      return s?.bounds ? { s, k: fid ? this.flight!.k1 : this.k } : undefined;
    }
    // 지금 보이는 장면에서 사람 키가 화면에서 몇 px 인가 (장면 밖·사람 없는 장면이면 undefined)
    private async personPxNow() {
      const v = this.viewing();
      const sc = v && (await this.sceneScale(this.worldId, v.s.id));
      return v && sc?.personH ? ((v.k * this.boundsPx(v.s.bounds!)[0]) / sc.sw) * sc.personH : undefined;
    }
    // 장면의 로컬 폭과 그 장면 사람들의 키(중앙값, 로컬 단위). sector.json·개체는 장면을 붙일 때 어차피 받는 것들
    private scaleCache = new Map<string, Promise<{ sw: number; personH?: number } | undefined>>();
    private sceneScale(worldId: string, sectorId: string) {
      const key = `${worldId}/${sectorId}`;
      let p = this.scaleCache.get(key);
      if (!p) {
        p = (async () => {
          const j: SectorJson = await (await w.fetch(`${DATA}worlds/${key}/sector.json`)).json();
          const dex = await this.loadDex();
          const hs = await Promise.all(j.placements.filter((it) => dex.get(it.use)?.kind === '사람').map(async (it) => (await this.registry!.load(it.use)).box.h * (it.scale ?? 1)));
          hs.sort((a, b) => a - b);
          return { sw: j.local.size[0], personH: hs.length ? hs[hs.length >> 1] : undefined };
        })().catch(() => undefined);
        this.scaleCache.set(key, p);
      }
      return p;
    }

    @event('#btn-search', 'click')
    onSearchOpen() {
      this.renderSearch();
      this.openSheet(this.searchEl);
      if (this.searchEl.classList.contains('show') && w.matchMedia('(pointer: fine)').matches) this.searchInputEl.focus(); // 모바일은 키보드가 바로 올라오지 않게
    }

    @event('#search-input', 'input')
    onSearchInput() {
      this.renderSearch();
    }

    @eventDelegate('.region', 'click')
    onRegionPick(e: MouseEvent) {
      const b = (e.target as Element).closest<HTMLElement>('.region');
      if (!b) return;
      this.onSheetClose();
      this.goRegion(b.dataset.world!, b.dataset.sector!);
    }

    // 모든 무작위 이동의 공통 규칙: 지금 보고 있는 곳, 방금 가려던 곳은 빼고 고른다 (남는 게 없을 때만 그대로)
    private lastDest?: string;
    private pickNew<T>(list: T[], key: (x: T) => string): T | undefined {
      const here = new Set<string>([this.lastDest ?? '', ...[...this.mounted.keys()].filter((id) => this.sceneOpacity(id) > 0.5).map((id) => `${this.worldId}/${id}`)]);
      if (this.wantId) here.add(`${this.worldId}/${this.wantId}`);
      if (this.here) here.add(this.here.properties.iso);
      const place = this.placeEl.textContent ?? '';
      const fresh = list.filter((x) => !here.has(key(x)) && !place.includes(key(x)));
      const r = pick(fresh.length ? fresh : list);
      if (r) this.lastDest = key(r);
      return r;
    }
    private pickRegion(list = this.regions()) {
      return this.pickNew(list, (it) => `${it.wm.id}/${it.s.id}`);
    }

    // 검색 결과 안에서 랜덤 (검색어가 없으면 만들어진 지역 전체에서)
    @event('#btn-search-random', 'click')
    onSearchRandom() {
      const r = this.pickRegion(this.regions(this.searchInputEl.value));
      if (!r) return this.toast(t('noPick'));
      this.onSheetClose();
      this.toast(`🎲 ${r.wm.icon} ${t('goTo', tr(r.s.name))}`);
      this.goRegion(r.wm.id, r.s.id, true);
    }

    @event('#btn-random', 'click')
    async onRandom() {
      // 이동 중이어도 새로 고른 곳으로: 진행 중인 비행·세계 건너가기를 끊는다 (끊기 전에 지금 보는 줌은 기억)
      const from = this.viewing();
      this.goToken++;
      this.flight = undefined;
      // 현재 세계 안에서 만들어진 곳만: 장면이 있는 지역 · 들어갈 수 있는 실내
      type Dest = { key: string; name: string; go: () => void };
      const dests: Dest[] = this.sectors.filter((s) => s.local).map((s) => ({ key: `${this.worldId}/${s.id}`, name: tr(s.name), go: () => void this.goRegion(this.worldId, s.id, true, from) }));
      for (const it of await this.interiors()) if (it.world === this.worldId) dests.push({ key: it.key, name: `🚪 ${tr(it.name)}`, go: () => this.goInterior(it) });
      const d = this.pickNew(dests, (it) => it.key);
      if (!d) return;
      d.go();
      this.touch();
      this.toast(`🎲 ${t('goTo', d.name)}`);
    }

    // ▶️ 자동 여행: 켜 두면 만들어진 지역(모든 세계)을 무작위로 돌아다닌다. 손으로 움직이면 그만큼 더 머문다
    private touring = false;

    @event('#btn-tour', 'click')
    onTourToggle() {
      if (!this.touring && this.chasing) this.onChaseToggle(); // 둘 중 하나만
      this.touring = !this.touring;
      const b = this.btnTourEl;
      b.textContent = this.touring ? '⏸️' : '▶️';
      b.title = this.touring ? t('tourOff') : t('tourOn');
      b.classList.toggle('on', this.touring);
      if (!this.touring) return this.toast(t('tourStopped'));
      this.lastInteract = -Infinity;
      this.onTourTick();
    }

    @setInterval(1000)
    onTourTick() {
      if (!this.touring || now() - this.lastInteract < TOUR_STAY_MS) return;
      this.touch();
      this.closeInsideAll();
      void this.interiors().then((ins) => {
        const i = ins.length && Math.random() < 1 / 6 ? this.pickNew(ins, (it) => it.key) : undefined;
        if (i) {
          this.toast(`▶️ 🚪 ${t('goingTo', tr(i.name))}`);
          return void this.goInterior(i);
        }
        const r = this.pickRegion();
        if (!r) return;
        this.toast(`▶️ ${r.wm.icon} ${t('goingTo', tr(r.s.name))}`);
        this.goRegion(r.wm.id, r.s.id, true);
      });
    }
    // 🎥 무작위 따라가기: 켜 두면 아무 세계 아무 지역의 아무 개체(움직이는 것 먼저)를 골라 따라간다. 머무는 시간·손으로 움직이면 쉬는 건 자동 여행과 같다
    private chasing = false;
    private chaseWant?: { world: string; sector: string; at: number; ready?: boolean; inside?: string }; // 날아가는 중인 지역(또는 들어가는 실내 inside) — 내려앉아 장면이 붙으면 그 안에서 고른다. ready: 줌을 정하고 비행을 시작했음
    // 장면에서 따라갈 개체 하나: 도감에 있는 것 중 움직이는 것 먼저
    private async chasePick(scene: Scene) {
      const dex = await this.loadDex();
      const all = [...scene.el.querySelectorAll('.inst')].map((el) => scene.pick(el)).filter((p): p is Picked => !!p?.use && dex.has(p.use));
      const moving = all.filter((p) => p.moving);
      const p = pick(moving.length ? moving : all);
      return p && { p, e: dex.get(p.use!)! };
    }

    @event('#btn-chase', 'click')
    onChaseToggle() {
      if (!this.chasing && this.touring) this.onTourToggle();
      this.chasing = !this.chasing;
      const b = this.btnChaseEl;
      b.title = this.chasing ? t('chaseOff') : t('chaseOn');
      b.classList.toggle('on', this.chasing);
      this.chaseWant = undefined;
      if (!this.chasing) {
        this.stopFollow();
        this.insideFollow = undefined;
        return this.toast(t('chaseStopped'));
      }
      this.lastInteract = -Infinity;
      void this.onChaseTick();
    }

    @setInterval(1000)
    async onChaseTick() {
      if (!this.chasing) return;
      const cw = this.chaseWant;
      if (cw?.inside) {
        // 실내: 들어가서 장면이 붙으면 그 안에서 고른다
        const top = this.inside[this.inside.length - 1];
        if (top?.path !== cw.inside || !top.scene) {
          if (now() - cw.at > 15000) this.chaseWant = undefined;
          return;
        }
        this.chaseWant = undefined;
        const c = await this.chasePick(top.scene);
        if (!c) return void (this.lastInteract = -Infinity);
        this.insideFollowStart(c.p);
        this.touch();
        return this.toast(`🎥 ${c.e.emoji ?? ''} ${t('chaseNow', tr(c.e.name ?? c.e.title ?? ''))}`);
      }
      if (cw) {
        // 손으로 움직여 비행이 끊기면 한동안 기다렸다 다시 고른다
        if (!cw.ready || this.worldId !== cw.world || this.flight || this.sceneOpacity(cw.sector) < 0.5) {
          if (now() - cw.at > 15000) this.chaseWant = undefined;
          return;
        }
        this.chaseWant = undefined;
        const m = this.mounted.get(cw.sector);
        if (!m) return;
        const c = await this.chasePick(m.scene);
        if (!c) return void (this.lastInteract = -Infinity); // 도감에 있는 개체가 없는 장면 → 바로 다른 곳
        const { p, e } = c;
        const d = this.sceneDex(cw.sector, p);
        this.target = null;
        this.wantId = cw.sector; // 따라가는 동안 장면이 떨어지지 않게
        this.follow = { dex: d, k: this.k }; // 내려앉은 줌 그대로 (보던 줌을 이어 왔거나, 지구본에서 왔으면 인물 크기)
        this.touch();
        return this.toast(`🎥 ${e.emoji ?? ''} ${t('chaseNow', tr(e.name ?? e.title ?? ''))}`);
      }
      if (now() - this.lastInteract < TOUR_STAY_MS) return;
      this.touch();
      this.stopFollow();
      this.closeInsideAll();
      // 넷에 하나는 들어갈 수 있는 실내(노스트로모호·주교의 집…) 안의 누군가
      const ins = Math.random() < 1 / 4 ? await this.interiors() : [];
      const i = ins.length ? this.pickNew(ins, (it) => it.key) : undefined;
      if (i) {
        this.chaseWant = { world: i.world ?? this.worldId, sector: '', at: now(), inside: i.path };
        this.toast(`🎥 🚪 ${t('goingTo', tr(i.name))}`);
        return void this.goInterior(i);
      }
      const r = this.pickRegion();
      if (!r) return;
      const want: NonNullable<typeof this.chaseWant> = { world: r.wm.id, sector: r.s.id, at: now() };
      this.chaseWant = want;
      this.toast(`🎥 ${r.wm.icon} ${t('goingTo', tr(r.s.name))}`);
      // 사람 키 기본 크기로 내려앉는다 (따라가며 당긴 줌을 이어 가지 않게)
      void this.goRegion(r.wm.id, r.s.id, false, undefined, LINK_CLOSER * MEET_CLOSER).then(() => (want.ready = true)); // 보던 줌을 지키고, 지구본에서 왔으면 인물 크기
    }

    @event('#btn-share', 'click')
    async onShare() {
      this.writeUrl();
      const url = w.location.href;
      const text = `${this.placeEl.textContent} — ${t('title')}`;
      try {
        if (w.navigator.share) return await w.navigator.share({ title: t('title'), text, url });
        await w.navigator.clipboard.writeText(url);
        this.toast(t('linkCopied'));
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return; // 공유 시트를 닫음
        this.toast(`🔗 ${url}`, 8000);
      }
    }

    @event('#btn-me', 'click')
    onMe() {
      // geolocation 은 https 또는 localhost 에서만 동작 (http://192.168.. 로 접속하면 브라우저가 막는다)
      if (!w.isSecureContext || !w.navigator.geolocation) return this.toast(t('geoHttps'), 6000);
      this.toast(t('geoFinding'), 15000);
      w.navigator.geolocation.getCurrentPosition(
        async (pos) => {
          this.me = { lon: pos.coords.longitude, lat: pos.coords.latitude };
          if (this.worldId !== 'earth') await this.loadWorld('earth');
          const s = this.sectors.find(({ bounds: b }) => b && this.me!.lon >= b[0][0] && this.me!.lon <= b[1][0] && this.me!.lat >= b[0][1] && this.me!.lat <= b[1][1]);
          this.target = { ...this.me, k: clamp(s?.bounds ? this.fitK(s.bounds) * 2.5 : 40, K_MIN, K_MAX) };
          this.touch();
          this.toast(s ? t('geoIn', tr(s.name)) : t('geoHere'));
        },
        (err) => {
          const msg: Record<number, string> = {
            1: t('geoDenied'),
            2: t('geoUnknown'),
            3: t('geoTimeout'),
          };
          this.toast(msg[err.code] ?? t('geoFail'), 7000);
        },
        { enableHighAccuracy: false, maximumAge: 600000, timeout: 15000 },
      );
    }

    private toast(text: string, ms = 3500) {
      const el = this.toastEl;
      el.textContent = text;
      el.classList.add('show');
      w.clearTimeout(this.toastTimer);
      this.toastTimer = w.setTimeout(() => el.classList.remove('show'), ms);
    }

    // ---------------- 시간 · 날씨 ----------------
    // 1분마다 현지 시각 반영 — SWC @setInterval
    @setInterval(60000)
    onClock() {
      this.sunAt = 0; // 해 위치 다시 계산 (1분에 0.25°)
      this.dirty = true;
      this.applyTime();
    }

    // ---------------- 📡 실시간 지구 (live.ts: Open-Meteo 날씨·구름, GDACS 태풍) ----------------
    // 화면 중심의 지금 날씨. 1° 칸이 바뀌었거나 15분이 지났을 때만 묻는다
    private async fetchLiveWeather() {
      const key = `${Math.round(this.lat)},${Math.round(this.lon)}`;
      const t = now();
      if (this.liveWx && this.liveWx.key === key && t - this.liveWx.at < 15 * 60000) return;
      this.liveWx = { key, at: t, wx: this.liveWx?.wx ?? 'clear' }; // 묻는 동안 중복 요청 막기
      const wx = await liveWeather(w, this.lon, this.lat);
      if (!wx || this.liveWx.key !== key) return;
      this.liveWx.wx = wx;
      this.applyTime();
    }

    // 지구본 구름·태풍을 실제 것으로 — 오기 전엔 안 그리고, 실패한 쪽만 world.json 의 그림용 것을 깐다
    private globeWx = true; // ⛅ 시트의 "지구" 토글: 지구본 구름·태풍 보이기
    private spin = 58; // ⛅ 시트의 "자전" 슬라이더 (58 ≈ 배율 1)
    private live: { clouds?: Route[] | null; storms?: Route[] | null; iss?: Route | null; quakes?: Route[] | null } = {}; // undefined = 오는 중, null = 실패(장식)
    private quake = false; // ⛅ 시트의 "지진" 토글 (기본 꺼짐)
    private nightOn = true; // ⛅ 시트의 "밤" 토글: 낮밤 경계 + 도시 불빛
    private auroraOn = true; // ⛅ 시트의 "오로라" 토글: 지구본 오로라 + 장면 하늘 오로라
    private aurora?: Aurora;
    private lights?: Light[];

    // 구름·태풍은 각자 도착하는 대로 반영한다 (한쪽이 느리거나 멈춰도 다른 쪽은 바로 보이게)
    // 10초 안에 안 오면 실패로 치고 장식을 깐다 (그대로 두면 구름 없는 지구가 된다)
    private loadLive() {
      const timed = async <T>(p: Promise<T | undefined>, ms: number): Promise<T | undefined> => {
        let t: ReturnType<typeof setTimeout> | undefined;
        try {
          return await Promise.race([p, new Promise<undefined>((res) => { t = setTimeout(() => res(undefined), ms); })]);
        } finally {
          if (t !== undefined) clearTimeout(t);
        }
      };
      timed(liveClouds(w), 10000).then((clouds) => {
        if (this.worldId !== 'earth') return;
        this.live = { ...this.live, clouds: clouds === undefined ? null : clouds };
        this.applyTraffic();
      });
      timed(liveStorms(w), 10000).then((storms) => {
        if (this.worldId !== 'earth') return;
        this.live = { ...this.live, storms: storms === undefined ? null : storms };
        this.applyTraffic();
      });
      const fakeIss = this.world?.traffic?.find((r) => r.use === 'globe/iss.svg');
      if (fakeIss)
        timed(liveIss(w, fakeIss), 15000).then((iss) => {
          if (this.worldId !== 'earth') return;
          this.live = { ...this.live, iss: iss ?? null };
          this.applyTraffic();
        });
      if (this.quake) this.loadQuakes();
      liveAurora(w).then((a) => {
        if (!a) return;
        this.aurora = a;
        this.dirty = true;
        this.applyTime();
      });
      if (!this.lights)
        cityLights(w).then((l) => {
          this.lights = l;
          this.lightUnits = undefined;
          this.dirty = true;
        });
    }

    // ---------------- 🌙 밤 지구: 낮밤 경계·도시 불빛·오로라 (지구본에서만, k 2.5~5 에서 사라진다) ----------------
    private sunAt = 0; // 해 위치를 계산한 시각 (0 = 다시)
    private nightGeo?: { anti: LL; au: readonly number[]; shades: GeoJSON.Polygon[] };
    private lightUnits?: { ll: LL; u: readonly number[]; b: number }[];
    private auroraGeo?: { ring: GeoJSON.LineString; core: GeoJSON.MultiLineString; fringe: GeoJSON.MultiLineString; width: number; op: number }[];
    private auroraSrc?: Aurora;

    private renderNight() {
      const op = this.worldId === 'earth' && (this.nightOn || this.auroraOn) ? clamp((5 - this.k) / 2.5, 0, 1) : 0;
      this.nightEl.style.display = this.auroraLayer.style.display = op > 0 ? '' : 'none';
      if (!op) return;
      this.nightEl.style.opacity = this.auroraLayer.style.opacity = String(op);
      if (!this.sunAt || !this.nightGeo) {
        this.sunAt = now();
        const [sl, sb] = subsolar(Date.now());
        const anti: LL = [wrap(sl + 180), -sb];
        const circle = (r: number) => geoCircle().center(anti).radius(r)();
        // 경계를 부드럽게: 반지름을 2°씩 달리한 옅은 남색 8겹 (가운데로 갈수록 짙다)
        this.nightGeo = { anti, au: unit(anti), shades: [98, 96, 94, 92, 90, 88, 86, 84].map(circle) };
      }
      const g = this.nightGeo;
      // 밤을 끄면 남색 겹·도시 불빛을 비운다 (오로라는 따로 켜고 끈다)
      this.nightShadeEls.forEach((el, i) => el.setAttribute('d', this.nightOn ? (this.path(g.shades[i]) ?? '') : ''));
      const k = this.k;
      // 도시 불빛: 앞면이고 밤쪽(해에서 88° 넘게)인 점만 — 점은 둥근 끝 0 길이 선
      if (this.lights && !this.lightUnits) this.lightUnits = this.lights.map(([lon, lat, b]) => ({ ll: [lon, lat] as LL, u: unit([lon, lat]), b }));
      const c = unit([this.lon, this.lat]);
      const a = g.au;
      const d = ['', ''];
      for (const L of this.lightUnits ?? []) {
        const u = L.u;
        if (!this.nightOn || u[0] * c[0] + u[1] * c[1] + u[2] * c[2] < 0.03 || u[0] * a[0] + u[1] * a[1] + u[2] * a[2] < 0.035) continue;
        const p = this.proj(L.ll);
        if (p) d[L.b - 1] += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}h0`;
      }
      const dot = clamp(1.1 + k * 0.5, 1.5, 3.2);
      this.lightEls.forEach((el, i) => {
        el.setAttribute('d', d[i]);
        el.style.strokeWidth = String(dot * (i ? 1.5 : 1));
      });
      // 오로라: 반구마다 띠 가운데 선을 굵기 다른 세 겹으로 (넓은 초록 빛무리 · 보라 가장자리 · 흐르는 밝은 커튼)
      if (this.aurora && this.auroraSrc !== this.aurora) {
        this.auroraSrc = this.aurora;
        this.auroraGeo = this.aurora.hemis.map((h, i) => ({
          ring: { type: 'LineString', coordinates: h.ring },
          core: { type: 'MultiLineString', coordinates: h.lines },
          fringe: { type: 'MultiLineString', coordinates: h.lines.map((l) => l.map(([lo, la]) => [lo, la + (i ? -1 : 1) * h.width * 0.45])) },
          width: Math.max(3, h.width),
          op: h.max < 3 ? 0 : 0.35 + 0.65 * clamp(h.max / 30, 0, 1),
        }));
      }
      const pxPerDeg = (this.R0 * k * Math.PI) / 180;
      this.auroraEls.forEach((el, i) => {
        const h = this.auroraGeo?.[i];
        el.style.display = this.auroraOn && h && h.op ? '' : 'none';
        if (!this.auroraOn || !h || !h.op) return;
        el.setAttribute('opacity', h.op.toFixed(2));
        const [glow, fringe, core] = Array.from(el.children) as SVGPathElement[];
        const cd = this.path(h.core) ?? '';
        glow.setAttribute('d', this.path(h.ring) ?? ''); // 옅은 빛무리는 고리 전체, 밝은 커튼·가장자리는 실제로 센 구간만
        core.setAttribute('d', cd);
        fringe.setAttribute('d', this.path(h.fringe) ?? '');
        glow.style.strokeWidth = String(Math.max(4, h.width * pxPerDeg * 0.9));
        fringe.style.strokeWidth = String(Math.max(1.5, h.width * pxPerDeg * 0.3));
        core.style.strokeWidth = String(Math.max(2, h.width * pxPerDeg * 0.45));
      });
    }

    // 화면 중심의 파도·대기질 — 장면이 보일 때만, 1° 칸이 바뀌었거나 15분이 지났을 때만 묻는다
    private sea?: { key: string; at: number; wave?: number; pm25?: number };
    private async fetchLiveSea() {
      const key = `${Math.round(this.lat)},${Math.round(this.lon)}`;
      const t0 = now();
      if (this.sea && this.sea.key === key && t0 - this.sea.at < 15 * 60000) return;
      this.sea = { key, at: t0 };
      const r = await liveSea(w, this.lon, this.lat);
      if (this.sea.key !== key) return;
      Object.assign(this.sea, r);
      this.applyTime();
    }

    private loadQuakes() {
      liveQuakes(w).then((q) => {
        if (this.worldId !== 'earth') return;
        this.live = { ...this.live, quakes: q ?? null };
        this.applyTraffic();
      });
    }

    private applyTraffic() {
      if (this.worldId !== 'earth' || !this.world) return;
      const { clouds, storms } = this.live;
      // 오는 중(undefined)은 아무것도 안 깔고, 실패(null)는 장식을 깐다. 배·비행기는 loadWorld 때 깔아 그대로 둔다
      const { iss, quakes } = this.live;
      const wx = [...(clouds ?? []), ...(storms ?? [])];
      if (clouds === null) wx.push(...(this.world.traffic ?? []).filter((r) => r.use === 'globe/cloud.svg'));
      if (storms === null) wx.push(...(this.world.traffic ?? []).filter((r) => r.use === 'globe/typhoon'));
      // ISS 는 구름 토글과 상관없이 늘. 실패하면 그림용 궤도
      const sat = iss ? [iss] : iss === null ? (this.world.traffic ?? []).filter((r) => r.use === 'globe/iss.svg') : [];
      this.traffic?.setWeather([...(this.globeWx ? wx : []), ...sat, ...(this.quake ? quakes ?? [] : [])], this.world.radiusKm);
    }

    @setInterval(30 * 60000)
    onLiveRefresh() {
      if (this.worldId === 'earth') this.loadLive();
    }

    private shuffleAt = 0; // 돌아가며 바뀐 마지막 시각 (버튼 테두리 링 = 다음 바뀜까지 남은 시간)
    // 돌아가며 보기(시간·날씨): 고른 쪽만 일정 간격으로 다른 값으로 바뀐다
    // 1초마다 보고, 마지막으로 바뀐 지 ENV_SHUFFLE_MS 가 지나면 바꾼다 (칩을 눌러 바로 바꾸면 거기서부터 다시 센다 — 링과 맞게)
    @setInterval(1000)
    onEnvTick() {
      if ((this.timeMode === 'random' || this.weather === 'random') && now() - this.shuffleAt >= ENV_SHUFFLE_MS) this.onEnvShuffle();
    }

    onEnvShuffle() {
      this.shuffleAt = now();
      if (this.timeMode !== 'random' && this.weather !== 'random') return;
      if (this.timeMode === 'random') this.rndPhase = pickOther(Object.keys(PHASES) as Phase[], this.rndPhase);
      if (this.weather === 'random') this.rndWeather = pickOther(Object.keys(WEATHERS) as Weather[], this.rndWeather);
      if (this.weatherEl) this.applyTime();
    }

    // 화면 중심 경도의 현지 시각으로 화면 전체에 색조, 장면에는 --night (불빛). 멀리 볼 때·대기 없는 세계는 색조·날씨 없음
    private applyTime() {
      const h = solarHour(this.lon);
      // 이야기 속 그 당시: 지구가 아닌 세계(영화·소설)는 지금 보는 장면 → 없으면 세계의 story. '현지'·'실시간' 모드일 때만 (직접 고른 시간·날씨가 먼저)
      const vs = this.worldId !== 'earth' ? this.viewing() : undefined;
      const story: StoryAir | undefined = this.worldId === 'earth' ? undefined : { ...this.world?.story, ...(vs ? this.mounted.get(vs.s.id)?.scene.story : undefined), ...this.bookAir };
      this.storyTime = this.timeMode === 'auto' && !!story?.time;
      this.storyWx = this.weather === 'live' && this.worldId !== 'earth';
      const key = this.timeMode === 'auto' ? story?.time ?? phaseOf(h) : this.timeMode === 'random' ? this.rndPhase : this.timeMode;
      // 실시간 날씨는 지구만 — 다른 세계는 그 이야기의 날씨(없으면 맑음). 지구에서 보던 날씨가 따라오지 않게
      const weather = this.weather === 'random' ? this.rndWeather : this.weather === 'live' ? (this.worldId === 'earth' ? this.liveWx?.wx ?? 'clear' : story?.weather ?? 'clear') : this.weather;
      const ph = PHASES[key];
      const air = this.world?.atmosphere !== false;
      const near = air ? clamp((this.k - 4) / 6, 0, 1) : 0;
      const tint = this.tintEl;
      tint.setAttribute('fill', ph.tint);
      tint.style.opacity = String(ph.op * near);
      this.scenesEl.style.setProperty('--night', String(ph.night));
      // 날씨 세기를 그림 안으로 (--night 처럼 상속): 그림은 개체 주사위 --r 과 견줘 우산·쌓인 눈·흔들림을 고른다. 대기 없는 세계는 0
      const wv = air ? WX_VARS[weather] : WX_VARS.fog;
      this.scenesEl.style.setProperty('--rain', String(wv.rain));
      this.scenesEl.style.setProperty('--snow', String(wv.snow));
      this.scenesEl.style.setProperty('--wind', String(air ? wv.wind : 0));
      // 실시간(📡)일 때만: 연무 = PM2.5, 물 위 흔들림 = 파고, 장면 하늘 오로라 = 그 자리 오로라 세기
      const sea = this.weather === 'live' ? this.sea : undefined;
      this.weatherEl.style.setProperty('--haze', String(sea?.pm25 != null ? clamp((sea.pm25 - 15) / 80, 0, 0.45) : 0));
      const wave = sea?.wave;
      if (wave != null) this.scenesEl.setAttribute('data-sea', String(wave < 0.5 ? 0 : wave < 1.5 ? 1 : wave < 3 ? 2 : 3));
      else this.scenesEl.removeAttribute('data-sea');
      if (!this.auroraOn) this.scenesEl.style.setProperty('--aurora', '0');
      else if (this.aurora) this.scenesEl.style.setProperty('--aurora', clamp(0.15 + auroraAt(this.aurora, this.lon, this.lat) / 20, 0.15, 1).toFixed(2));
      const wx = this.weatherEl;
      wx.setAttribute('data-w', weather);
      wx.style.opacity = String(near);
      // 위쪽 버튼 = 지금 고른 시간대 아이콘 (+ 맑음이 아니면 날씨 배지)
      this.btnEnvEl.innerHTML = air ? `${ph.icon}${weather !== 'clear' ? `<span class="badge">${WEATHERS[weather].icon}</span>` : ''}` : '🌌';
      this.renderEnv(key, weather, h, air);
      return { h, ph };
    }

    private renderEnv(current: Phase, weather: Weather, h: number, air: boolean) {
      this.spinLabelEl.textContent = spinLabel(this.spin);
      if (+this.spinEl.value !== this.spin) this.spinEl.value = String(this.spin);
      const auto = this.timeMode === 'random' && this.weather === 'random';
      this.envCycleEl.innerHTML = air ? `<button class="chip${auto ? ' on' : ''}" data-cycle>${auto ? '⏸️' : '▶️'} ${t('autoLoop')}</button>` : '';
      this.envGlobeEl.innerHTML =
        this.worldId === 'earth'
          ? `<button class="chip${this.globeWx ? ' on' : ''}" data-globe>🌍 ${this.globeWx ? t('globeOn') : t('globeOff')}</button>` +
            `<button class="chip${this.quake ? ' on' : ''}" data-quake>〰️ ${this.quake ? t('quakeOn') : t('quakeOff')}</button>` +
            `<button class="chip${this.nightOn ? ' on' : ''}" data-night>🌗 ${this.nightOn ? t('nightOn') : t('nightOff')}</button>` +
            `<button class="chip${this.auroraOn ? ' on' : ''}" data-aurora>🌌 ${this.auroraOn ? t('auroraOn') : t('auroraOff')}</button>`
          : '';
      if (!air) {
        this.envTimeEl.innerHTML = `<div class="st-empty">${esc(t('noAir', tr(this.meta?.name)))}</div>`;
        this.envWeatherEl.innerHTML = '';
        return;
      }
      const hm = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
      const label = (m: TimeMode) => (m === 'auto' ? (this.storyTime ? `📖 ${t('storyAir')} (${PHASES[current].icon})` : `🕐 ${t('local')} ${hm} (${PHASES[current].icon})`) : m === 'random' ? (this.timeMode === 'random' ? `⏸️ ${t('cycle')} ${PHASES[current].icon}` : `▶️ ${t('cycle')}`) : `${PHASES[m].icon} ${t(PHASES[m].label)}`);
      this.envTimeEl.innerHTML = (['auto', 'random', 'dawn', 'morning', 'day', 'sunset', 'dusk', 'night'] as TimeMode[])
        .map((m) => `<button class="chip${this.timeMode === m ? ' on' : ''}" data-time="${m}">${label(m)}</button>`)
        .join('');
      const wl = (k: WeatherMode) =>
        k === 'live' ? `${this.worldId === 'earth' ? '📡' : '📖'} ${t(this.worldId === 'earth' ? 'live' : 'storyAir')}${this.weather === 'live' ? ` (${WEATHERS[weather].icon})` : ''}` : k === 'random' ? (this.weather === 'random' ? `⏸️ ${t('cycle')} ${WEATHERS[weather].icon}` : `▶️ ${t('cycle')}`) : `${WEATHERS[k].icon} ${t(WEATHERS[k].label)}`;
      this.envWeatherEl.innerHTML = (['live', 'random', ...Object.keys(WEATHERS)] as WeatherMode[])
        .map((k) => `<button class="chip${this.weather === k ? ' on' : ''}" data-weather="${k}">${wl(k)}</button>`)
        .join('');
    }

    @event('#btn-env', 'click')
    onEnvToggle() {
      this.applyTime();
      this.openSheet(this.envEl);
    }

    // 자전 빠르기 슬라이더: 움직이는 동안 바로 적용, 손을 떼면 저장
    @event('#spin', 'input')
    onSpinInput() {
      this.spin = +this.spinEl.value;
      this.spinLabelEl.textContent = spinLabel(this.spin);
      this.lastInteract = -Infinity; // 바로 돌아가는 걸 보이게
    }

    @event('#spin', 'change')
    onSpinChange() {
      this.saveEnv();
    }

    private saveEnv() {
      try {
        w.localStorage.setItem(ENV_KEY, JSON.stringify({ time: this.timeMode, weather: this.weather, globe: this.globeWx, quake: this.quake, night: this.nightOn, aurora: this.auroraOn, spin: this.spin }));
      } catch {
        /* 저장 못 해도 이번 화면에는 적용 */
      }
    }

    @eventDelegate('#env button', 'click')
    onEnvPick(e: MouseEvent) {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (b?.dataset.cycle != null) {
        // 시간·날씨를 한 번에 자동 순환 — 켜져 있으면 다시 눌러 끈다 (시간은 현지 시각, 날씨는 실시간으로 복귀)
        const on = this.timeMode === 'random' && this.weather === 'random';
        this.timeMode = on ? 'auto' : 'random';
        this.weather = on ? 'live' : 'random';
        if (!on) this.onEnvShuffle();
        this.saveEnv();
        this.applyTime();
        this.writeUrl();
        return this.toast(t(on ? 'autoLoopOff' : 'autoLoopOn'), 4000);
      }
      if (b?.dataset.globe != null) {
        this.globeWx = !this.globeWx;
        this.applyTraffic();
      } else if (b?.dataset.quake != null) {
        this.quake = !this.quake;
        if (this.quake && !this.live.quakes) this.loadQuakes();
        this.applyTraffic();
      } else if (b?.dataset.night != null || b?.dataset.aurora != null) {
        if (b.dataset.night != null) this.nightOn = !this.nightOn;
        else this.auroraOn = !this.auroraOn;
        this.dirty = true;
      } else if (!b?.dataset.time && !b?.dataset.weather) return;
      const changed = (b.dataset.time && b.dataset.time !== this.timeMode) || (b.dataset.weather && b.dataset.weather !== this.weather);
      // 돌아가며를 켜는 순간 지금 화면에 보이는 값과 다른 것이 나오게: 지금 보이는 값을 '직전 값'으로 둔다
      if (this.timeMode !== 'random') this.rndPhase = this.timeMode === 'auto' ? phaseOf(solarHour(this.lon)) : this.timeMode;
      if (this.weather !== 'random') this.rndWeather = this.weather === 'live' ? (this.liveWx?.wx ?? 'clear') : this.weather;
      // 켜져 있는 '돌아가며'를 다시 누르면 멈춤 → 시간은 현지 시각, 날씨는 실시간으로 돌아간다
      if (b.dataset.time === 'random' && this.timeMode === 'random') this.timeMode = 'auto';
      else if (isTime(b.dataset.time)) this.timeMode = b.dataset.time;
      if (b.dataset.weather === 'random' && this.weather === 'random') this.weather = 'live';
      else if (isWeather(b.dataset.weather)) this.weather = b.dataset.weather;
      if (changed) this.onEnvShuffle(); // 랜덤을 고르면 바로 한 번 바뀐다
      this.saveEnv();
      this.applyTime();
      this.writeUrl();
    }

    // 📍 옆 지금 보는 곳을 누르면 그 지역의 도감 (지역 밖이면 이름 있는 지형, 그것도 없으면 세계 도감)
    private hereSub?: Sector;
    @event('#place', 'click')
    onPlace() {
      const s = this.hereSub, m = this.meta;
      if (s && m) {
        const iso = s.country ?? this.isoOf.get(s.id);
        return this.showInfo({ label: { text: s.name, at: [0, 0], info: { emoji: (iso && flagOf(iso)) || m.icon, kind: '지역', title: s.name, desc: s.desc } }, place: m.name, moving: false });
      }
      const f = this.hereFeat;
      if (f?.desc) return this.showInfo({ label: { text: f.name ?? '', at: [0, 0], info: { emoji: m?.icon ?? '🪐', kind: '지형', title: f.name, desc: f.desc } }, moving: false });
      this.onTitle();
    }

    // 홈 옆 '작은 ○○' 를 누르면 지금 세계의 도감 (묶음 이름이 분류 옆에)
    @event('.title', 'click')
    onTitle() {
      const m = this.meta;
      if (!m) return;
      this.showInfo({ label: { text: m.name, at: [0, 0], info: { emoji: m.icon, kind: '세계', title: m.name, desc: m.desc } }, place: this.systems[m.system]?.name, moving: false });
    }

    @event('#btn-soon', 'click')
    onSoon() {
      // 준비 중인 곳에 왔다면: 만들어진 지역(모든 세계) 중 하나로 무작위로 데려간다
      const r = this.pickRegion();
      if (!r) return;
      this.toast(`🎲 ${r.wm.icon} ${t('goingTo', tr(r.s.name))}`);
      this.goRegion(r.wm.id, r.s.id, true);
    }

    @event('#btn-back', 'click')
    onBack() {
      this.router?.go('/');
    }

    @onConnectedBodyShadow
    template() {
      return `
        <style>
          :host { display: block; position: fixed; inset: 0; font-family: var(--font-family, -apple-system, 'Apple SD Gothic Neo', sans-serif); color: #3b4a5a;
            -webkit-tap-highlight-color: transparent; }
          .wrap { position: absolute; inset: 0; overflow: hidden; background: radial-gradient(ellipse at 50% 40%, #33406b 0%, #1d2444 55%, #12162b 100%); }
          #stage { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
          #stage:active { cursor: grabbing; }
          #stars .tw { animation: tw 6s ease-in-out infinite; }
          @keyframes tw { 50% { opacity: 0.08; } }
          #stars .spark { transform-box: fill-box; transform-origin: center; animation: spark 6s ease-in-out infinite; }
          @keyframes spark { 0%, 100% { opacity: 0.25; transform: scale(0.45); } 50% { opacity: 1; transform: scale(1); } }
          #sky-fx { pointer-events: none; }
          @media (prefers-reduced-motion: reduce) { #stars .tw, #stars .spark { animation: none; } }
          .wrap[data-world="sun"] #surface { fill: url(#sun-grad); }
          .prom path { fill: none; stroke: #ff8a50; stroke-width: 0.016; stroke-linecap: round; opacity: 0.8; }
          .prom { animation: prom 9s ease-in-out infinite alternate; transform-box: view-box; transform-origin: 0 0; }
          .prom:nth-child(2) { animation-duration: 11s; animation-delay: -3s; }
          .prom:nth-child(3) { animation-duration: 13s; animation-delay: -6s; }
          .prom:nth-child(4) { animation-duration: 10s; animation-delay: -2s; }
          .prom:nth-child(5) { animation-duration: 12s; animation-delay: -8s; }
          @keyframes prom { from { transform: rotate(-1.2deg) scale(0.985); opacity: 0.55; } to { transform: rotate(1.2deg) scale(1.02); opacity: 1; } }
          #corona-fx { animation: coronapulse 5s ease-in-out infinite alternate; }
          @keyframes coronapulse { from { opacity: 0.75; } to { opacity: 1; } }
          #sun-flare { animation: sunflare 9s linear infinite; }
          @keyframes sunflare { 0%, 88% { opacity: 0; } 90% { opacity: 0.9; } 93% { opacity: 0.1; } 95% { opacity: 0.6; } 100% { opacity: 0; } }
          #graticule { fill: none; stroke: #fff; stroke-opacity: 0.18; stroke-width: 0.5; }
          .country { stroke-linejoin: round; transition: fill 1.2s ease; vector-effect: non-scaling-stroke; }
          .country.here { fill: #e9f5d9; }
          .feat { vector-effect: non-scaling-stroke; stroke-width: 1; }
          .feat.line { stroke-linecap: round; stroke-linejoin: round; vector-effect: none; }
          .marker { cursor: pointer; }
          .marker circle { fill: #ff8f70; stroke: #fff; stroke-width: 1.5; }
          .marker text { font-size: 13px; font-weight: 700; text-anchor: middle; fill: #34465a; paint-order: stroke; stroke: rgba(255,255,255,0.92); stroke-width: 3.5px; stroke-linejoin: round; }
          /* 들어갈 수 있는 개체(entities.json enter): 지역 마커와 같은 모양 — 발밑 주황 점 + 머리 위 이름. 누르면 도감 → 들어가기 */
          .enter-tag { cursor: pointer; }
          .enter-tag circle { fill: #ff8f70; stroke: #fff; stroke-width: 1.5; }
          .enter-tag text { font-weight: 700; fill: #34465a; stroke: rgba(255,255,255,0.92); stroke-width: 3.5px; paint-order: stroke; stroke-linejoin: round; text-anchor: middle; }
          #traffic .enter-tag text { font-size: 12px; }
          .marker.top text { font-size: 15px; }
          .marker.nolabel text { display: none; }
          .marker .soon-tag { font-size: 10px; font-weight: 700; fill: #9a7b3c; }
          /* 경계: 칼선 대신 동글동글한 크림색 점선 (힐링 그림체) */
          .boundary.ghost { fill: #fff6df; animation: ghost 1.4s ease-in-out infinite alternate; }
          @keyframes ghost { from { fill-opacity: 0.12; } to { fill-opacity: 0.5; } }
          .boundary { fill: none; stroke: #fff6df; stroke-opacity: 0.95; stroke-width: 4.2; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 0.1 9; }
          /* ---- 날씨 (HTML 레이어, 합성 스레드 애니메이션) ---- */
          #weather { position: absolute; inset: 0; overflow: hidden; pointer-events: none; transition: opacity .6s; opacity: 0; }
          #weather .wx { position: absolute; display: none; pointer-events: none; }
          /* 실시간 대기질(Open-Meteo PM2.5): 탁한 만큼 옅은 모래빛 연무 */
          #weather .wx-haze { display: block; inset: 0; background: #e3d6bb; opacity: var(--haze, 0); transition: opacity 2s; }
          #weather[data-w="cloudy"] :is(.wx-dim, .wx-shade), #weather[data-w="rain"] :is(.wx-dim, .wx-shade, .wx-rain-a, .wx-rain-b),
          #weather[data-w="storm"] :is(.wx-dim, .wx-shade, .wx-rain-a, .wx-rain-b, .wx-rain-c, .wx-flash),
          #weather[data-w="snow"] :is(.wx-snow-a, .wx-snow-b, .wx-dim), #weather[data-w="fog"] :is(.wx-fog, .wx-shade) { display: block; }
          .wx-dim { inset: 0; background: #6f7d99; mix-blend-mode: multiply; opacity: 0.2; }
          #weather[data-w="rain"] .wx-dim { opacity: 0.3; }
          #weather[data-w="storm"] .wx-dim { opacity: 0.45; }
          #weather[data-w="snow"] .wx-dim { background: #e6eef8; mix-blend-mode: normal; opacity: 0.18; }
          /* 타일보다 넓게 깔고(-240px) 타일 크기만큼 옮겨서 끝없이 내리는 것처럼 */
          .wx-rain-a, .wx-rain-b, .wx-rain-c, .wx-snow-a, .wx-snow-b { inset: -240px; will-change: transform; animation: var(--fall) linear infinite; }
          .wx-rain-a { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80'%3E%3Cg stroke='%23e3efff' stroke-opacity='0.75' stroke-width='1.3' stroke-linecap='round'%3E%3Cline x1='12' y1='2' x2='8' y2='18'/%3E%3Cline x1='32' y1='44' x2='28' y2='60'/%3E%3C/g%3E%3C/svg%3E"); --fall: rainA 0.8s; }
          .wx-rain-c { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='80'%3E%3Cg stroke='%23e3efff' stroke-opacity='0.75' stroke-width='1.3' stroke-linecap='round'%3E%3Cline x1='12' y1='2' x2='8' y2='18'/%3E%3Cline x1='32' y1='44' x2='28' y2='60'/%3E%3C/g%3E%3C/svg%3E"); background-position: 13px 29px; --fall: rainA 0.8s -0.37s; }
          .wx-rain-b { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='120'%3E%3Cg stroke='%23cfe0f7' stroke-opacity='0.45' stroke-width='1' stroke-linecap='round'%3E%3Cline x1='20' y1='10' x2='17' y2='22'/%3E%3Cline x1='48' y1='70' x2='45' y2='82'/%3E%3C/g%3E%3C/svg%3E"); --fall: rainB 1.6s; }
          .wx-snow-a { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cg fill='%23ffffff' stroke='%23c9d8ea' stroke-width='0.6'%3E%3Ccircle cx='20' cy='18' r='2.6'/%3E%3Ccircle cx='78' cy='52' r='2.2'/%3E%3Ccircle cx='46' cy='96' r='2.8'/%3E%3Ccircle cx='104' cy='104' r='2'/%3E%3C/g%3E%3C/svg%3E"); --fall: snowA 9s; }
          .wx-snow-b { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Cg fill='%23ffffff' opacity='0.8'%3E%3Ccircle cx='14' cy='30' r='1.4'/%3E%3Ccircle cx='58' cy='10' r='1.2'/%3E%3Ccircle cx='40' cy='64' r='1.5'/%3E%3C/g%3E%3C/svg%3E"); --fall: snowB 5s; }
          @keyframes rainA { to { transform: translate3d(-40px, 160px, 0); } }
          @keyframes rainB { to { transform: translate3d(-60px, 240px, 0); } }
          @keyframes snowA { 50% { transform: translate3d(14px, 60px, 0); } to { transform: translate3d(0, 120px, 0); } }
          @keyframes snowB { 50% { transform: translate3d(-8px, 40px, 0); } to { transform: translate3d(0, 80px, 0); } }
          /* 구름 그림자·안개: 큰 부드러운 덩어리가 천천히 흘러간다 */
          .wx-shade { inset: -20% -60%; will-change: transform; animation: wxDrift 90s linear infinite;
            background: radial-gradient(closest-side, rgba(44,54,80,0.22), transparent) 10% 20% / 45% 40% no-repeat,
                        radial-gradient(closest-side, rgba(44,54,80,0.2), transparent) 70% 70% / 55% 45% no-repeat; }
          .wx-fog { inset: -20% -60%; will-change: transform; animation: wxDrift 70s linear infinite;
            background: radial-gradient(closest-side, rgba(255,255,255,0.7), transparent) 20% 40% / 60% 45% no-repeat,
                        radial-gradient(closest-side, rgba(255,255,255,0.7), transparent) 75% 75% / 70% 50% no-repeat, rgba(243,245,247,0.42); }
          @keyframes wxDrift { from { transform: translate3d(-25%, 0, 0); } to { transform: translate3d(25%, 0, 0); } }
          .wx-flash { inset: 0; background: #fff; opacity: 0; will-change: opacity; animation: wxFlash 9s linear infinite; }
          @keyframes wxFlash { 0%, 80% { opacity: 0; } 81.5% { opacity: 0.55; } 84% { opacity: 0; } 86% { opacity: 0.32; } 100% { opacity: 0; } }
          .tint { mix-blend-mode: multiply; transition: opacity 2s ease, fill 2s ease; pointer-events: none; }
          #me .dot { fill: #3b82f6; stroke: #fff; stroke-width: 2.5; }
          #me .pulse { fill: #3b82f6; opacity: 0.35; transform-box: fill-box; transform-origin: center; animation: pulse 2s ease-out infinite; }
          @keyframes pulse { from { transform: scale(0.6); opacity: 0.5; } to { transform: scale(2.4); opacity: 0; } }
          .walking { --walk: running; } /* 그림 속 다리: animation-play-state: var(--walk, paused) — <use> 안으로 상속된다 */
          .walking .body { animation: bob 0.44s ease-in-out infinite alternate; }
          .inst.lod .body { animation: none; } /* 비트맵으로 구운(작게 보이는) 개체는 숨쉬기도 멈춘다 — 그 크기에선 안 보이고 다시 그리기만 든다 */
          /* 실시간 파도(Open-Meteo Marine): 물 위 것이 파고만큼 흔들린다 — 1 잔잔 0.5~1.5 m · 2 1.5~3 m · 3 그 이상 */
          #scenes[data-sea] .water-l .body { transform-box: view-box; transform-origin: 0 0; }
          #scenes[data-sea="1"] .water-l .body { animation: sea1 3.4s ease-in-out infinite alternate; }
          #scenes[data-sea="2"] .water-l .body { animation: sea2 2.5s ease-in-out infinite alternate; }
          #scenes[data-sea="3"] .water-l .body { animation: sea3 1.8s ease-in-out infinite alternate; }
          @keyframes sea1 { from { transform: rotate(-1.2deg); } to { transform: translateY(-0.3px) rotate(1.2deg); } }
          @keyframes sea2 { from { transform: translateY(0.3px) rotate(-2.6deg); } to { transform: translateY(-0.8px) rotate(2.6deg); } }
          @keyframes sea3 { from { transform: translateY(0.6px) rotate(-4.5deg); } to { transform: translateY(-1.4px) rotate(4.5deg); } }
          /* 밤 지구 */
          #night, #aurora { pointer-events: none; }
          .night-shade { fill: #142055; opacity: 0.085; }
          .lights { fill: none; stroke: #ffd98a; stroke-linecap: round; opacity: 0.75; pointer-events: visibleStroke; }
          .lights-b { stroke: #fff2c4; opacity: 0.95; animation: twinkle 3.5s ease-in-out infinite alternate; }
          @keyframes twinkle { from { opacity: 0.6; } to { opacity: 1; } }
          .aurora-h path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
          .aurora-glow { stroke: #6df0b0; opacity: 0.22; }
          .aurora-core { stroke: #b4ffd8; opacity: 0.5; stroke-dasharray: 2 5; animation: auroraDrift 14s linear infinite; pointer-events: visibleStroke; }
          .aurora-fringe { stroke: #c9a6f2; opacity: 0.3; }
          .aurora-h { animation: auroraGlow 6s ease-in-out infinite alternate; }
          .aurora-h + .aurora-h { animation-delay: -3s; }
          @keyframes auroraGlow { from { filter: none; opacity: 0.65; } to { opacity: 1; } }
          @keyframes auroraDrift { to { stroke-dashoffset: -70; } }
          @keyframes bob { to { transform: translateY(-0.7px); } }
          /* entity 부품 회전 (바퀴 등): entity.ts 의 anim: "spin" */
          .part-spin { transform-box: view-box; transform-origin: 0 0; animation: partSpin 0.9s linear infinite; }
          @keyframes partSpin { to { transform: rotate(360deg); } }

          /* ---- UI: 크림색 게임 패널 ---- */
          button { border: 2px solid #ead7b8; border-radius: 14px; background: #fff8ec; color: #6b4f3a; font-size: 17px; width: 42px; height: 42px; cursor: pointer;
            box-shadow: 0 3px 0 #dcc29b; transition: transform .1s, box-shadow .1s; position: relative; padding: 0; font-family: inherit; }
          button:hover { background: #fffdf6; }
          button:active { transform: translateY(2px); box-shadow: 0 1px 0 #dcc29b; }
          .badge { position: absolute; right: -6px; bottom: -6px; font-size: 13px; line-height: 1; background: #fff8ec; border: 1.5px solid #ead7b8; border-radius: 10px; padding: 2px; }
          .panel { background: #fff8ec; border: 2px solid #ead7b8; box-shadow: 0 3px 0 #dcc29b; color: #6b4f3a; border-radius: 16px; }
          .bar { position: absolute; top: calc(14px + env(safe-area-inset-top, 0px)); left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: flex-start; pointer-events: none; gap: 8px; }
          .bar > * { pointer-events: auto; }
          .btns { display: flex; gap: 8px; align-items: center; }
          .btns.col { flex-direction: column; align-items: flex-end; pointer-events: none; } /* 빈 자리는 지구본 끌기를 막지 않게 */
          .btns.col button { pointer-events: auto; }
          .title { font-weight: 800; font-size: 15px; padding: 8px 14px; white-space: nowrap; cursor: pointer; }
          #place { cursor: pointer; }
          .hud { position: absolute; left: 16px; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column; gap: 6px; pointer-events: none; max-width: calc(100vw - 32px); }
          /* 언어: 지금 장소 위 작은 알약 세 개 */
          /* 언어: 접힌 동그란 버튼에 지금 언어, 누르면 위로 펼쳐지는 작은 메뉴 */
          .langs { position: relative; flex: none; align-self: flex-start; pointer-events: auto; } /* 📍 바로 위 */
          #btn-lang { width: 40px; height: 40px; border-radius: 50%; font-size: 13px; font-weight: 800; }
          .lang-menu { position: absolute; left: calc(100% + 6px); bottom: 0; display: none; flex-direction: row; gap: 4px; padding: 6px; border-radius: 14px;
            background: #fff8ec; border: 2px solid #ead7b8; box-shadow: 0 4px 12px rgba(20,26,48,0.18); }
          .langs.open .lang-menu { display: flex; }
          .lang-menu button { width: 44px; height: 32px; font-size: 13px; font-weight: 800; border-radius: 10px; }
          .lang-menu button.on { background: #ffe7a8; border-color: #f0c96a; box-shadow: 0 2px 0 #e0b04f; }
          /* 왼쪽 아래: 📍 내 위치로 · 지금 보는 곳 (둘 다 '어디' 에 관한 것이라 나란히) */
          .here-row { display: flex; align-items: center; gap: 8px; pointer-events: auto; align-self: flex-start; max-width: 100%; }
          .here-row #btn-me { flex: none; width: 40px; height: 40px; border-radius: 50%; }
          #place { min-width: 0; font-size: 17px; font-weight: 800; padding: 7px 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
          .hint { align-self: flex-start; font-size: 12px; font-weight: 600; color: #8a6d52; padding: 4px 10px; border-radius: 10px; background: rgba(255,248,236,0.85); }
          .fabs { position: absolute; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column; gap: 10px; }
          .fab { position: relative; width: 46px; height: 46px; border-radius: 50%; font-size: 20px; }
          .fab .eq { position: absolute; right: -3px; top: -4px; display: none; gap: 1.5px; align-items: flex-end; height: 12px; padding: 2px 3px; border-radius: 8px; background: #ffe7a8; border: 1.5px solid #f0c96a; }
          .fab.on .eq { display: flex; }
          .fab .eq i { width: 2.5px; background: #c2523f; border-radius: 2px; animation: eq 0.9s ease-in-out infinite alternate; }
          .fab .eq i:nth-child(2) { animation-delay: -0.3s; } .fab .eq i:nth-child(3) { animation-delay: -0.6s; }
          @keyframes eq { from { height: 3px; } to { height: 10px; } }
          .now { display: flex; align-items: center; gap: 6px; padding: 6px 6px 6px 12px; border-radius: 14px; background: #fff1d6; }
          #radio-name { flex: 1; min-width: 0; font-size: 13px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .now button { width: 36px; height: 36px; font-size: 15px; border-radius: 12px; }
          #btn-pin { filter: grayscale(1); opacity: 0.55; }
          #btn-pin.on { filter: none; opacity: 1; background: #ffe7a8; border-color: #f0c96a; box-shadow: 0 2px 0 #e0b04f; }
          #toast, #soon, #loading { position: absolute; left: 50%; transform: translate(-50%, -8px); opacity: 0; pointer-events: none; transition: opacity .35s, transform .35s;
            padding: 10px 16px; font-weight: 700; font-size: 14px; max-width: calc(100vw - 32px); text-align: center; }
          #toast { top: calc(70px + env(safe-area-inset-top, 0px)); z-index: 20; }
          #soon { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 10px; white-space: nowrap; }
          #loading { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 8px; white-space: nowrap; }
          #loading i { width: 14px; height: 14px; border-radius: 50%; border: 2.5px solid #ead7b8; border-top-color: #e0a84f; animation: spin .8s linear infinite; }
          @keyframes spin { to { transform: rotate(360deg); } }
          #toast.show, #soon.show, #loading.show { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
          #btn-soon, .chip, .st { width: auto; height: 34px; padding: 0 12px; font-size: 13px; font-weight: 800; border-radius: 12px; box-shadow: 0 2px 0 #dcc29b; }
          #btn-soon { background: #ffe7a8; border-color: #f0c96a; box-shadow: 0 2px 0 #e0b04f; white-space: nowrap; }
          #btn-tour, #btn-chase, #env .chip { position: relative; }
          /* 남은 시간 링: 테두리 자리에 원뿔 그라디언트를 깔고 가운데를 마스크로 뚫는다 */
          #btn-tour.on::before, #btn-chase.on::before, #env .chip.on[data-time="random"]::before, #env .chip.on[data-weather="random"]::before, #env .chip.on[data-cycle]::before { content: ''; position: absolute; inset: -2px; border-radius: inherit; padding: 3px; pointer-events: none;
            background: conic-gradient(#e0844f calc(var(--p, 1) * 1turn), transparent 0);
            -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
          #btn-tour.on, #btn-chase.on, .chip.on, .st.on { background: #ffe7a8; border-color: #f0c96a; box-shadow: 0 2px 0 #e0b04f; }
          /* 시트: 데스크톱은 오른쪽 위 패널, 모바일은 아래에서 올라오는 시트 */
          .sheet { position: absolute; top: calc(70px + env(safe-area-inset-top, 0px)); right: 16px; width: min(400px, calc(100vw - 32px)); max-height: min(70vh, 560px); overflow: hidden;
            padding: 12px 14px 14px; display: none; flex-direction: column; gap: 10px; z-index: 10; }
          .sheet.show { display: flex; }
          .sheet > * { flex: none; }
          .sheet > .sheet-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; margin: 0 -4px; padding: 2px 4px 4px; }
          .info-kind { font-size: 12px; font-weight: 800; color: #9a7b5c; margin: 2px 0 6px; }
          /* 도감 카드 그림 창: 분류별 파스텔 바탕 + 점무늬 + 흰 테, 실제 그림이 가운데 */
          .info-art { position: relative; height: 178px; margin: 2px 0 12px; border-radius: 18px; display: flex; align-items: center; justify-content: center; overflow: hidden;
            background: radial-gradient(circle at 50% 38%, #ffffffb0, transparent 62%), radial-gradient(#ffffff90 1.3px, transparent 1.5px) 0 0 / 14px 14px, var(--art, #f3ead8);
            border: 3px solid #fffaf0; box-shadow: 0 0 0 1.5px #e3d3b8, inset 0 -6px 0 #0000000d; }
          .info-art .art-pic { position: relative; width: 74%; height: 138px; overflow: visible; filter: drop-shadow(0 3px 0 #0000001a); }
          .info-art .art-ground { position: absolute; bottom: 16px; left: 50%; width: 46%; height: 14px; transform: translateX(-50%); border-radius: 50%; background: #3b5a2e22; }
          .info-art .art-emoji { position: relative; font-size: 76px; line-height: 1; filter: drop-shadow(0 3px 0 #0000001a); }
          .info-art .art-play { position: absolute; right: 10px; bottom: 10px; width: 38px; height: 38px; border-radius: 50%; border: 2px solid #f0c96a; background: #fffaf0; color: #c26a2e; font-size: 15px; box-shadow: 0 2px 0 #e0b04f; cursor: pointer; }
          .info-art .art-play.on { background: #ffe7a8; }
          .info-art .art-wave { position: absolute; left: 50%; bottom: 8px; width: 60%; height: 40px; transform: translateX(-50%); opacity: 0; transition: opacity .2s; pointer-events: none; }
          .info-art .art-wave.on { opacity: 0.85; }
          /* 같은 사람의 다른 모습: 버튼 줄 아래, 점선으로 나눈 작은 초상 카드들 (행동 버튼과 구분되게 그림자 없이 납작하게) */
          .info-looks { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; margin-top: 14px; padding-top: 12px; border-top: 1.5px dashed #e3cfaa; }
          .info-looks:empty { display: none; }
          .looks-h { width: 100%; font-size: 12px; font-weight: 800; color: #9a7b5c; }
          .look { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 3px; width: 86px; height: auto; padding: 6px 4px 7px; border-radius: 14px; background: #f7eedd; border: 1.5px solid #ecd9b8; box-shadow: none; font-size: 11.5px; font-weight: 700; line-height: 1.25; text-align: center; color: #5b4636; }
          .look:hover { background: #fff1d6; }
          .look img { width: 40px; height: 48px; object-fit: contain; }
          .info-art .art-no { position: absolute; top: 9px; left: 11px; font-size: 11px; font-weight: 800; color: #8a6b4c; background: #fffaf0d8; border-radius: 10px; padding: 2px 9px; letter-spacing: 0.5px; }
          .info-desc { margin: 0 0 12px; font-size: 14px; line-height: 1.65; color: #5b4636; word-break: keep-all; }
          .sheet-head { display: flex; align-items: center; justify-content: space-between; font-weight: 800; font-size: 14px; gap: 8px; }
          .sheet-close { width: 32px; height: 32px; font-size: 14px; border-radius: 10px; box-shadow: 0 2px 0 #dcc29b; flex: none; }
          .env-row { display: flex; gap: 10px; align-items: flex-start; }
          .spin-row { display: flex; align-items: center; gap: 10px; flex: 1; padding-top: 4px; }
          .spin-row input { flex: 1; accent-color: #e0a84f; height: 28px; }
          #spin-label { font-size: 13px; font-weight: 800; min-width: 64px; color: #6b4f3a; }
          .env-label { font-size: 13px; font-weight: 800; padding-top: 8px; min-width: 28px; }
          .chips { display: flex; flex-wrap: wrap; gap: 6px; }
          #stations-list { display: flex; flex-direction: column; gap: 6px; }
          .st { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; height: auto; min-height: 44px; padding: 9px 12px; text-align: left; flex: none; }
          .st-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .st-km { font-size: 12px; color: #9a7b5c; flex: none; }
          /* 세계 메뉴: 묶음 카드 */
          /* 📚 책장·펼친 책: 넓은 판 (화면 위 버튼줄 아래 전부) */
          #worlds, #system { left: 16px; right: 16px; width: auto; max-width: 1180px; margin-left: auto; bottom: 16px; max-height: none; background: #f4ead6; }
          .shelf-top { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
          .shelf-tabs { display: flex; gap: 6px; flex-wrap: wrap; flex: 1 1 auto; }
          .shelf-tabs .chip.on, .book-tabs .chip.on { background: #ffe7a8; border-color: #f0c96a; }
          .shelf-tabs .n { opacity: 0.6; font-size: 12px; }
          @media (hover: none) and (pointer: coarse) { input, select, textarea { font-size: 16px !important; } } /* iOS 포커스 자동 확대 방지 */
          #shelf-q { flex: 0 1 260px; min-width: 160px; height: 38px; box-sizing: border-box; border-radius: 19px; border: 2px solid #e3cfae; background: #fffaf0; padding: 0 14px; font: inherit; font-size: 14px; color: #4a3a2e; }
          /* 선반: 표지 높이(214) + 줄 간격(28)마다 나무 판이 깔린다 */
          .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 28px 14px; padding: 4px 8px 18px;
            background: repeating-linear-gradient(to bottom, transparent 0 216px, #c79b6a 216px 228px, #a87d50 228px 232px, transparent 232px 242px); }
          .cover { box-sizing: border-box; width: auto; height: 214px; display: flex; flex-direction: column; align-items: stretch; padding: 0; border-radius: 14px; overflow: hidden; background: #fffaf0; border: 2px solid #e3cfae; box-shadow: 0 3px 0 #dcc39b; text-align: left; color: inherit; cursor: pointer; transition: transform .15s; }
          .cover:hover { transform: translateY(-3px); }
          .cover.here { border-color: #f0b45a; }
          .book-art { position: relative; flex: none; height: 82px; background: color-mix(in srgb, var(--tint) 30%, #fffaf0); }
          .book-p { position: absolute; display: flex; }
          .book-p.p0 { left: calc(50% - 46px); top: 14px; } .book-p.p1 { left: calc(50% + 4px); top: 8px; } .book-p.p2 { left: calc(50% + 18px); top: 46px; }
          .book-here { position: absolute; left: 8px; top: 8px; font-size: 10px; font-weight: 800; padding: 1px 7px; border-radius: 8px; background: #ffe7a8; color: #8a5a20; }
          .book-txt { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; min-width: 0; }
          .book-name { font-size: 14px; font-weight: 800; line-height: 1.25; }
          .book-meta { font-size: 11px; font-weight: 700; color: #b07a3c; }
          .book-line { font-size: 11.5px; font-weight: 600; color: #8a6b4c; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
          .book-badges { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
          .book-badge { font-size: 10px; font-weight: 800; padding: 1px 7px; border-radius: 8px; background: #fde2c8; color: #8a5a20; }
          .book-badge.book { background: #e2f0d0; color: #4f6a35; } .book-badge.solar { background: #d6ecf9; color: #2f5f86; } .book-badge.mine { background: #f3dcef; color: #84467a; }
          .cover-new { align-items: center; justify-content: center; gap: 6px; border-style: dashed; border-color: #c9ad86; background: #fbf4e6; box-shadow: none; text-align: center; padding: 0 14px; }
          .book-plus { font-size: 30px; color: #b08a5f; line-height: 1; }
          /* 펼친 책: 나무 표지 안에 두 쪽 (휴대폰은 위아래) */
          .book-open { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 10px; padding: 8px; border-radius: 18px; background: #c79b6a; box-shadow: 0 4px 0 #a87d50; }
          .page { background: #fffaf0; border-radius: 12px; padding: 14px 16px; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
          .page .sys-card { margin: 0; }
          .book-desc { margin: 0; font-size: 13.5px; line-height: 1.6; color: #5b4636; }
          .book-worlds { display: flex; flex-wrap: wrap; gap: 6px; }
          .book-world { display: flex; align-items: center; gap: 5px; width: auto; height: 32px; padding: 0 10px 0 6px; border-radius: 16px; font-size: 13px; }
          .book-world.on { background: #ffe7a8; border-color: #f0c96a; }
          .book-go { align-self: flex-start; width: auto; height: 42px; padding: 0 18px; border-radius: 21px; background: #ffe7a8; border-color: #f0c96a; font-size: 15px; font-weight: 800; }
          .book-tabs { display: flex; gap: 6px; }
          .book-pane { display: flex; flex-direction: column; gap: 8px; }
          .book-place { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 12px; background: #f7eedd; }
          .book-place-w { display: flex; align-items: center; gap: 8px; width: auto; height: auto; padding: 2px 6px; background: none; border: 0; box-shadow: none; font-size: 14px; justify-content: flex-start; }
          .book-place-s { display: flex; flex-wrap: wrap; gap: 6px; }
          .book-story p { margin: 0 0 10px; font-size: 14px; line-height: 1.75; color: #4a3a2e; }
          .lnk { display: inline; width: auto; height: auto; padding: 0 3px; margin: 0 1px; border: 0; border-radius: 6px; box-shadow: none; font: inherit; font-weight: 800; color: #b5652a; background: #fff1d6; cursor: pointer; }
          .lnk.person { color: #7a4fa0; background: #f1e6fa; } .lnk.place { color: #2f7a6a; background: #e1f3ec; }
          /* 제목은 가운데를 차지하고, 📌 고정은 ✕ 바로 옆에 */
          #system-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .sheet-pin { flex: none; width: auto; height: 30px; padding: 0 12px; border-radius: 15px; font-size: 13px; font-weight: 800; color: #7a5a3f; }
          .sheet-pin.on { background: #ffe7a8; border-color: #f0c96a; box-shadow: 0 2px 0 #e0b04f; color: #5b4636; }
          /* 📌 고정한 책: PC 는 오른쪽 세로 버튼(🎲▶️🎥) 옆에 붙은 좁은 판, 이야기 쪽만 */
          #system.pinned { left: auto; right: 72px; width: 400px; max-width: none; box-sizing: border-box; } /* 안쪽 여백까지 400 — 옆에 여는 도감과 겹치지 않게 */
          #system.pinned .page.right, #system.pinned .page.left > .sys-card, #system.pinned .page.left > .sys-h, #system.pinned .book-worlds, #system.pinned .book-go { display: none; } /* 고정하면 읽기 칸(요약·내용)만 */
          #system.pinned .book-open { grid-template-columns: minmax(0, 1fr); padding: 6px; }
          /* 고정한 책이 있으면 다른 시트(도감·날씨·검색)는 그 왼쪽에 연다 */
          .wrap:has(#system.pinned.show) .sheet:not(#system):not(#worlds) { right: calc(72px + 400px + 12px); box-sizing: border-box; width: min(400px, calc(100vw - 72px - 400px - 28px)); }
          .book-ch { border-radius: 12px; background: #f7eedd; padding: 8px 12px; } .book-ch summary { cursor: pointer; font-weight: 800; font-size: 14px; }
          .sheet.in-right { animation: sheetInR 0.28s cubic-bezier(0.2, 0.8, 0.3, 1); }
          .sheet.in-left { animation: sheetInL 0.28s cubic-bezier(0.2, 0.8, 0.3, 1); }
          @keyframes sheetInR { from { transform: translateX(28px); opacity: 0; } to { transform: none; opacity: 1; } }
          @keyframes sheetInL { from { transform: translateX(-28px); opacity: 0; } to { transform: none; opacity: 1; } }
          .sheet-back { width: auto; height: 30px; padding: 0 10px; margin-right: 8px; font-size: 13px; font-weight: 800; border-radius: 10px; flex: none; }
          .sys-card { box-sizing: border-box; display: block; width: 100%; margin: 0 0 10px; padding: 10px 12px 8px; border-radius: 16px; background: #fffaf0; border: 2px solid #ecd9b8; box-shadow: 0 2px 0 #dcc29b; text-align: left; height: auto; color: inherit; }
          .sys-head { display: flex; flex-direction: column; gap: 2px; margin-bottom: 2px; }
          .sys-name { font-size: 14px; font-weight: 800; white-space: nowrap; }
          .sys-line, .sys-meta { font-size: 12px; font-weight: 600; color: #9a7b5c; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .sys-meta { color: #b07a3c; }
          .sys-orbit { position: relative; display: flex; align-items: flex-start; gap: 2px; overflow-x: auto; overscroll-behavior-x: contain; padding: 6px 2px 4px; scrollbar-width: thin; }
          .sys-orbit::before { content: ''; position: absolute; left: 0; right: 0; top: var(--orbit-y); border-top: 1.5px dashed #e3cfaa; pointer-events: none; }
          .orb { position: relative; flex: none; display: flex; flex-direction: column; align-items: center; gap: 2px; width: auto; height: auto; min-width: 44px; padding: 0 3px 4px; background: none; border: 0; box-shadow: none; border-radius: 12px; }
          .orb:hover { background: rgba(236, 217, 184, 0.35); }
          .orb-ball { display: flex; align-items: center; justify-content: center; }
          .orb.on .orb-ball svg { border-radius: 50%; box-shadow: 0 0 0 3px #fffaf0, 0 0 0 5px #f0b45a; }
          .orb-name { font-size: 11px; font-weight: 800; color: #7a5a3f; white-space: nowrap; }
          .orb.sat { min-width: 26px; margin-left: -10px; }
          .orb.sat .orb-ball { align-items: flex-start; }
          .orb.star { min-width: 58px; margin-left: -12px; overflow: hidden; }
          .orb.star .orb-ball { justify-content: flex-end; width: 58px; overflow: hidden; }
          .orb.star .orb-ball svg { flex: none; }
          .orb-badge { font-size: 10px; font-weight: 800; padding: 0 6px; border-radius: 8px; background: #f6e4c3; color: #9a6a32; }
          .orb-badge.book { background: #e7def5; color: #6d5a96; }
          .sys-guide { margin: 0 0 10px; }
          .sys-world { justify-content: flex-start; margin-bottom: 6px; }
          .sys-world > svg { flex: none; }
          .sys-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
          .sys-txt small { font-size: 12px; font-weight: 600; color: #9a7b5c; line-height: 1.45; white-space: normal; }
          .sys-mini { display: flex; align-items: center; gap: 12px; cursor: pointer; }
          .sys-mini > svg { flex: none; }
          .sys-mini-txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; }
          .sys-go { flex: none; font-size: 22px; color: #c9a57a; }
          .sys-h { margin: 14px 4px 6px; font-size: 13px; color: #7a5a3f; }
          .sys-item { display: flex; gap: 10px; align-items: flex-start; padding: 6px 4px; font-size: 13px; }
          .sys-item > span:last-child, .sys-person > span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
          .sys-item small, .sys-person small { font-size: 12px; font-weight: 600; color: #9a7b5c; line-height: 1.45; white-space: normal; }
          .sys-ic { flex: none; width: 24px; text-align: center; font-size: 18px; }
          .sys-people { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
          .sys-person { display: flex; align-items: center; gap: 8px; width: auto; height: auto; padding: 6px 8px; text-align: left; border-radius: 12px; }
          .sys-person img { flex: none; width: 30px; height: 40px; object-fit: contain; }
          .sys-notice { margin: 14px 4px 4px; font-size: 11px; line-height: 1.5; color: #a88b6c; }
          .st-empty { font-size: 13px; font-weight: 700; color: #8a6d52; padding: 8px 2px; }
          .search-row { display: flex; gap: 8px; }
          #search-input { flex: 1; min-width: 0; height: 40px; padding: 0 12px; border-radius: 12px; border: 2px solid #ead7b8; background: #fffdf6; color: #6b4f3a;
            font: inherit; font-size: 15px; font-weight: 700; outline: none; }
          #search-input:focus { border-color: #f0c96a; }
          #search-list { display: flex; flex-direction: column; gap: 6px; }


          /* 🚇 실시간 지하철: 누른 자리에서 원이 퍼지며 '땅속으로 들어간다' */
          #metro { position: absolute; inset: 0; z-index: 15; display: flex; flex-direction: column; gap: 8px; padding: calc(14px + env(safe-area-inset-top, 0px)) 16px calc(14px + env(safe-area-inset-bottom, 0px));
            border-radius: 0; border: 0; background: radial-gradient(circle at 50% 30%, #fffaf0 0%, #fbefd9 100%);
            clip-path: circle(0 at var(--mx, 50%) var(--my, 50%)); visibility: hidden; transition: clip-path .7s cubic-bezier(.4,0,.2,1), visibility 0s .7s; }
          #inside { position: absolute; inset: 0; z-index: 15; display: flex; flex-direction: column; gap: 8px; padding: calc(14px + env(safe-area-inset-top, 0px)) 16px calc(14px + env(safe-area-inset-bottom, 0px));
            border-radius: 0; border: 0; background: radial-gradient(circle at 50% 30%, #fffaf0 0%, #fbefd9 100%);
            clip-path: circle(0 at var(--mx, 50%) var(--my, 50%)); visibility: hidden; transition: clip-path .7s cubic-bezier(.4,0,.2,1), visibility 0s .7s; }
          #inside.show { clip-path: circle(150% at var(--mx, 50%) var(--my, 50%)); visibility: visible; transition: clip-path .7s cubic-bezier(.4,0,.2,1); }
          #inside-title { flex: 1; min-width: 0; width: auto; height: auto; padding: 4px 6px; justify-content: flex-start; text-align: left; background: none; border: 0; box-shadow: none; font: inherit; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; border-radius: 10px; }
          #inside-title:hover { background: rgba(236, 217, 184, 0.45); }
          #inside-svg { margin: auto; display: block; }
          #info { z-index: 16; } /* 실내·지하철 화면 위에서도 도감이 보이게 */
          /* 👇 링크로 간 곳을 가리키는 화살표: 그 점(인물 머리 위·장소 가운데) 바로 위에서 통통 */
          #pointer, #pointer-ring { position: absolute; left: 0; top: 0; z-index: 16; pointer-events: none; width: 0; height: 0; }
          .pointer-bubble { position: absolute; bottom: 10px; left: 0; transform: translateX(-50%); display: flex; align-items: center; gap: 5px; white-space: nowrap;
            padding: 5px 12px 5px 9px; border-radius: 16px; background: #fffaf0; border: 2px solid #f0c96a; box-shadow: 0 3px 0 #e0b04f, 0 6px 14px rgba(91,70,54,0.18);
            font-size: 13px; font-weight: 800; color: #5b4636; animation: pointerFloat 1.8s ease-in-out infinite, pointerIn .35s cubic-bezier(.3,1.6,.5,1); }
          .pointer-bubble::after { content: ''; position: absolute; left: 50%; bottom: -7px; width: 10px; height: 10px; margin-left: -6px; background: #fffaf0; border-right: 2px solid #f0c96a; border-bottom: 2px solid #f0c96a; transform: rotate(45deg); border-bottom-right-radius: 3px; }
          .pointer-heart { flex: none; animation: pointerBeat 1.8s ease-in-out infinite; }
          @keyframes pointerFloat { 50% { translate: 0 -5px; } }
          @keyframes pointerIn { from { scale: 0.4; opacity: 0; } }
          @keyframes pointerBeat { 0%, 60%, 100% { scale: 1; } 30% { scale: 1.25; } }
          /* 발밑 빛 고리: 두 겹이 번갈아 퍼지며 사라진다 */
          #pointer-ring span { position: absolute; left: -22px; top: -8px; width: 44px; height: 16px; border-radius: 50%; border: 2px solid #ffd27a; box-shadow: 0 0 8px #ffe3a0; animation: pointerRing 2s ease-out infinite; }
          #pointer-ring span + span { animation-delay: 1s; }
          @keyframes pointerRing { from { scale: 0.4; opacity: 0.9; } to { scale: 1.6; opacity: 0; } }
          /* 실내 화면에서도 위 버튼줄(🎲·▶️·🎥·⛅·🔍·🌏)은 그대로: 버튼줄을 실내 위로 올리고, 실내는 그 아래에서 시작. 시트(날씨·검색·세계)도 실내 위로 */
          .wrap:has(#inside.show) .bar, .wrap:has(#inside.show) .hud, .wrap:has(#inside.show) .fabs { z-index: 17; } /* 아래 버튼(📍·언어·📻·🔗)도 실내 그림 위에 떠 있게 */
          .wrap:has(#inside.show) .hint { display: none; }
          .wrap:has(#inside.show) .sheet { z-index: 18; } /* 도감·날씨·검색 시트는 버튼줄보다도 위 (버튼이 도감을 가리지 않게) */
          #inside { padding-top: calc(66px + env(safe-area-inset-top, 0px)); }
          #inside .m-head { padding-right: 52px; } /* 오른쪽 세로 버튼(🎲▶️🎥) 자리 */
          #metro.show { clip-path: circle(150% at var(--mx, 50%) var(--my, 50%)); visibility: visible; transition: clip-path .7s cubic-bezier(.4,0,.2,1); }
          .m-head { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 16px; color: #5b4636; }
          .m-status { flex: 1; min-width: 0; font-size: 12px; font-weight: 700; color: #9a7b5c; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .m-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
          .m-tab { width: 38px; height: 38px; border-radius: 50%; font-size: 15px; font-weight: 900; color: #fff; background: var(--c); border: 3px solid #fffaf0; box-shadow: 0 2px 0 rgba(91,70,54,0.25); opacity: 0.55; }
          .m-tab:hover { background: var(--c); opacity: 0.85; } /* 전역 button:hover(흰 배경)가 노선색을 덮지 않게 */
          .m-tab.on { opacity: 1; transform: scale(1.12); box-shadow: 0 0 0 2px var(--c), 0 3px 0 rgba(91,70,54,0.3); }
          .m-body { flex: 1; min-height: 0; overflow: auto; border-radius: 18px; background: #fffdf6 radial-gradient(#efe2c8 1px, transparent 1.2px) 0 0 / 18px 18px; border: 2px solid #ead7b8;
            -webkit-overflow-scrolling: touch; overscroll-behavior: contain; display: grid; touch-action: none; cursor: grab; scrollbar-width: none; }
          .m-body:active { cursor: grabbing; }
          .m-zoom, .i-zoom { width: 32px; height: 32px; font-size: 16px; font-weight: 900; border-radius: 10px; box-shadow: 0 2px 0 #dcc29b; flex: none; }
          #metro-svg { margin: auto; display: block; font-family: inherit; }
          #metro-svg .m-case { fill: none; stroke: #5b4636; stroke-width: 10; stroke-linecap: round; stroke-linejoin: round; opacity: 0.85; }
          #metro-svg .m-line { fill: none; stroke: var(--line); stroke-width: 7.6; stroke-linecap: round; stroke-linejoin: round; }
          #metro-svg .m-shine { fill: none; stroke: #fff; stroke-opacity: 0.35; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transform: translate(-1px, -1.4px); }
          #metro-svg .m-st { cursor: pointer; }
          #metro-svg .m-st circle { fill: #fff; stroke: #5b4636; stroke-width: 1.8; }
          #metro-svg .m-st:hover circle { fill: #ffe7a8; }
          #metro-svg .m-st text { font-size: 12px; font-weight: 800; fill: #6b4f3a; text-anchor: middle; paint-order: stroke; stroke: #fffdf6; stroke-width: 3px; stroke-linejoin: round; }
          #metro-svg .m-st text[text-anchor] { text-anchor: start; }
          #metro-svg .m-tr { cursor: pointer; transition: transform 3.2s cubic-bezier(.45,0,.3,1), opacity .7s; }
          #metro-svg .m-tr.new { opacity: 0; }
          #metro-svg .m-tb-wrap { transition: transform 1.2s ease; }
          #metro-svg .m-tb { fill: var(--line); stroke: #5b4636; stroke-width: 1.2; }
          .m-info { min-height: 22px; font-size: 14px; font-weight: 800; color: #5b4636; word-break: keep-all; }
          .m-src { font-size: 11px; color: #a78b6c; }

          @media (max-width: 640px) {
            #metro { padding-left: 12px; padding-right: 12px; }
            .m-tabs { gap: 6px; flex-wrap: nowrap; }
            .m-tab { width: 34px; height: 34px; font-size: 14px; }
            .bar { left: 10px; right: 10px; top: calc(10px + env(safe-area-inset-top, 0px)); }
            .hint { display: none; }
            .title { font-size: 13px; padding: 7px 10px; max-width: 34vw; overflow: hidden; text-overflow: ellipsis; }
            .btns { gap: 6px; }
            button { width: 40px; height: 40px; border-radius: 12px; font-size: 17px; }
            .hud { left: 10px; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); max-width: calc(100vw - 80px); }
            #place { font-size: 15px; padding: 6px 12px; }
            .fabs { right: 10px; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); gap: 8px; }
            .fab { width: 42px; height: 42px; font-size: 19px; }
            #soon { bottom: calc(60px + env(safe-area-inset-bottom, 0px)); font-size: 13px; padding: 8px 10px; gap: 8px; }
            #toast { top: calc(60px + env(safe-area-inset-top, 0px)); font-size: 13px; }
            /* 책장·책은 아래까지 붙이고, 아래 버튼(언어·📍·📻·🔗)은 그 위에 떠 있게 — 버튼줄만큼 공간을 버리지 않는다.
               dvh: 휴대폰 크롬은 vh 가 주소창이 숨은 높이라 vh 로 잡으면 머리(‹ 책장·📌·✕)가 화면 위로 잘렸다 */
            #worlds, #system { bottom: 0; max-height: calc(100dvh - 70px - env(safe-area-inset-top, 0px)); box-sizing: border-box; }
            /* 휴대폰: 고정한 책은 아래쪽 판 (위쪽은 화면) */
            #system.pinned { left: 0; right: 0; width: auto; top: auto; height: 46dvh; max-height: 46dvh; }
            /* 도감은 고정한 책 바로 위에 (아래 여백·그림자까지 띄워) */
            .wrap:has(#system.pinned.show) .sheet:not(#system):not(#worlds) { left: 0; right: 0; width: auto; box-sizing: border-box; bottom: calc(46dvh + 10px); max-height: calc(54dvh - 80px - env(safe-area-inset-top, 0px)); border-radius: 20px; }
            /* 시트가 열려 있으면 아래 버튼은 시트 위에 떠 있고(장소 이름표는 숨김), 글은 버튼 밑에 깔리지 않게 끝에 여백 */
            .wrap:has(.sheet.show) .hud, .wrap:has(.sheet.show) .fabs { z-index: 12; }
            .wrap:has(.sheet.show) #place { display: none; }
            .wrap:has(#search.show) .hud, .wrap:has(#search.show) .fabs { display: none; }
            .sheet > .sheet-body { padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px)); }
            .book-open { grid-template-columns: minmax(0, 1fr); }
            .shelf { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
            .sheet { top: auto; bottom: 0; left: 0; right: 0; width: auto; max-height: 62dvh; border-radius: 20px 20px 0 0; border-bottom: 0;
              padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); box-shadow: 0 -6px 24px rgba(20,26,48,0.25); }
            .st { min-height: 48px; font-size: 14px; }
            .chip { height: 38px; font-size: 14px; }
          }
        </style>
        <div class="wrap" data-world="earth">
          <svg id="stage" xmlns="${SVGNS}">
            <defs>
              <radialGradient id="surface-grad" cx="0.42" cy="0.38" r="0.7">
                <stop id="surface-a" offset="0" stop-color="#9fdcf5"/>
                <stop id="surface-b" offset="1" stop-color="#5fb0e0"/>
              </radialGradient>
              <!-- 별똥별·혜성 꼬리: 머리(오른쪽 끝, x=0)에서 밝고 뒤로 갈수록 사라진다 -->
              <linearGradient id="meteor-tail" x1="1" x2="0" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#bcd4ff" stop-opacity="0"/></linearGradient>
              <linearGradient id="comet-tail" x1="1" x2="0" y1="0" y2="0"><stop offset="0" stop-color="#e4f4ff" stop-opacity="0.9"/><stop offset="0.35" stop-color="#9fd0ff" stop-opacity="0.45"/><stop offset="1" stop-color="#7fb0ff" stop-opacity="0"/></linearGradient>
              <radialGradient id="comet-halo"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.4" stop-color="#bfe3ff" stop-opacity="0.45"/><stop offset="1" stop-color="#9fd0ff" stop-opacity="0"/></radialGradient>
              <radialGradient id="glow-grad">
                <stop id="glow-a" offset="0.82" stop-color="#9fd3ff" stop-opacity="0.35"/>
                <stop id="glow-b" offset="1" stop-color="#9fd3ff" stop-opacity="0"/>
              </radialGradient>
              <!-- 흑점: 짙은 본영(가운데 1/3) + 결이 보이는 밝은 반영 + 부드러운 가장자리 -->
              <radialGradient id="spot-grad">
                <stop offset="0" stop-color="#2b0d03"/>
                <stop offset="0.3" stop-color="#3e1606"/>
                <stop offset="0.37" stop-color="#8f3f14"/>
                <stop offset="0.72" stop-color="#b8592a" stop-opacity="0.85"/>
                <stop offset="0.88" stop-color="#cf7a33" stop-opacity="0.35"/>
                <stop offset="1" stop-color="#cf7a33" stop-opacity="0"/>
              </radialGradient>
              <!-- 태양 원판: 스스로 빛나니 가운데가 밝고 가장자리로 갈수록 어둡고 붉다 (주연 감광) -->
              <radialGradient id="sun-grad" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stop-color="#ffe7a0"/>
                <stop offset="0.5" stop-color="#ffc04d"/>
                <stop offset="0.8" stop-color="#f68a26"/>
                <stop offset="0.94" stop-color="#dc5714"/>
                <stop offset="1" stop-color="#bd3c0c"/>
              </radialGradient>
              <radialGradient id="corona-grad">
                <stop offset="0.64" stop-color="#ffd98a" stop-opacity="0.65"/>
                <stop offset="0.7" stop-color="#ffb860" stop-opacity="0.38"/>
                <stop offset="0.82" stop-color="#ff8a4a" stop-opacity="0.13"/>
                <stop offset="1" stop-color="#ff8a4a" stop-opacity="0"/>
              </radialGradient>
              <!-- 쌀알무늬: 밝은 알갱이 몇 개를 반복 (그림 한 장) -->
              <pattern id="sun-gran-pat" width="34" height="30" patternUnits="userSpaceOnUse">
                <g fill="#fff3c2" opacity="0.22"><circle cx="11.0" cy="4.5" r="2.6"/><circle cx="2.5" cy="16.1" r="2.2"/><circle cx="14.7" cy="2.1" r="1.7"/><circle cx="14.4" cy="24.8" r="1.8"/><circle cx="7.6" cy="18.8" r="3.1"/><circle cx="19.6" cy="11.9" r="3.2"/><circle cx="1.6" cy="25.8" r="2.1"/><circle cx="4.9" cy="3.5" r="2.1"/><circle cx="27.7" cy="5.4" r="2.5"/><circle cx="27.0" cy="21.0" r="2.0"/><circle cx="21.5" cy="19.8" r="2.4"/><circle cx="31.5" cy="13.5" r="2.2"/></g>
              </pattern>
            </defs>
            <defs id="entity-defs"></defs>
            <defs id="scene-defs"></defs>
            <g id="stars"></g>
            <g id="sky-fx"></g>
            <circle id="glow" fill="url(#glow-grad)"/>
            <!-- 태양 코로나: 원판 가장자리부터 부드럽게 번지는 빛무리(틈 없이) + 가장자리 홍염 -->
            <g id="corona" style="display:none">
              <circle r="1.5" fill="url(#corona-grad)"/>
              <g id="corona-fx">
                <g class="prom"><path d="M0.876 0.466 C0.933 0.534 0.889 0.604 0.803 0.583"/></g>
                <g class="prom"><path d="M-0.811 0.572 C-0.881 0.589 -0.916 0.534 -0.869 0.478"/></g>
                <g class="prom"><path d="M-0.880 -0.458 C-0.944 -0.535 -0.894 -0.614 -0.797 -0.590"/></g>
                <g class="prom"><path d="M0.695 -0.708 C0.767 -0.739 0.815 -0.686 0.776 -0.618"/></g>
                <g class="prom"><path d="M-0.076 0.989 C-0.102 1.045 -0.154 1.039 -0.165 0.978"/></g>
                <ellipse id="sun-flare" cx="0.5" cy="-0.6" rx="0.12" ry="0.07" fill="#fffbe8"/>
              </g>
            </g>
            <g id="rings-back"></g>
            <circle id="surface" fill="url(#surface-grad)"/>
            <circle id="sun-gran" style="display:none" fill="url(#sun-gran-pat)" opacity="0.45"/>
            <clipPath id="disk-clip"><circle id="disk-clip-c"/></clipPath>
            <g id="features" clip-path="url(#disk-clip)"></g>
            <path id="graticule"/>
            <g id="countries"></g>
            <g id="rings-front"></g>
            <g id="scenes"></g>
            <g id="boundaries"></g>
            <!-- 밤 지구: 낮밤 경계(지금 해 위치)·도시 불빛(NASA Black Marble)·오로라(NOAA). 지구본에서만, 다가가면 사라진다. 교통(비행기·우주선)은 하늘에 있으니 이 위에 -->
            <g id="night" style="display:none">
              <path class="night-shade"/><path class="night-shade"/><path class="night-shade"/><path class="night-shade"/><path class="night-shade"/><path class="night-shade"/><path class="night-shade"/><path class="night-shade"/>
              <path class="lights"/><path class="lights lights-b"/>
            </g>
            <!-- traffic.ts 가 비행기 위·우주 아래로 옮겨 끼운다 -->
            <g id="aurora">
              <!-- 오로라: 밤쪽으로 자르지 않고 고리 전체 (낮밤 경계를 꺼도 보이므로 반쪽만 그리면 부채꼴로 끊겨 보였다) -->
              <g class="aurora-h"><path class="aurora-glow"/><path class="aurora-fringe"/><path class="aurora-core"/></g>
              <g class="aurora-h"><path class="aurora-glow"/><path class="aurora-fringe"/><path class="aurora-core"/></g>
            </g>
            <g id="traffic"></g>
            <rect id="tint" class="tint" x="0" y="0" width="100%" height="100%" style="opacity:0"/>
            <g id="markers"></g>
            <g id="me" style="display:none"><circle class="pulse" r="9"/><circle class="dot" r="6"/></g>
          </svg>
          <!-- 날씨: SVG 밖 HTML 레이어. transform 애니메이션은 GPU 합성 스레드에서 돌아서 폰의 메인 스레드가 바빠도 멈추지 않는다 -->
          <div id="weather" data-w="clear">
            <div class="wx wx-haze"></div>
            <div class="wx wx-dim"></div>
            <div class="wx wx-shade"></div>
            <div class="wx wx-rain-b"></div><div class="wx wx-rain-a"></div><div class="wx wx-rain-c"></div>
            <div class="wx wx-snow-b"></div><div class="wx wx-snow-a"></div>
            <div class="wx wx-fog"></div>
            <div class="wx wx-flash"></div>
          </div>
          <div class="bar">
            <div class="btns"><button id="btn-back" data-t-title="home">⌂</button><span class="title panel" data-t="title"></span></div>
            <div class="btns col">
              <div class="btns">
                <button id="btn-env" data-t-title="timeWx">⛅</button>
                <button id="btn-search" data-t-title="search">🔍</button>
                <button id="btn-world" data-t-title="worlds">🌏</button>
              </div>
              <!-- 🌏 아래: 무작위로 가기 · 자동 여행 -->
              <div class="btns col">
                <button id="btn-random" data-t-title="random">🎲</button>
                <button id="btn-tour" data-t-title="tourOn">▶️</button>
                <button id="btn-chase" data-t-title="chaseOn">🎥</button>
              </div>
            </div>
          </div>
          <div id="info" class="sheet panel">
            <div class="sheet-head"><span id="info-title"></span><button class="sheet-close" data-t-title="close">✕</button></div>
            <div class="sheet-body">
              <div id="info-art" class="info-art"></div>
              <div id="info-kind" class="info-kind"></div>
              <p id="info-desc" class="info-desc"></p>
              <div class="chips"><button id="btn-follow" class="chip" data-t="follow"></button><button id="btn-metro-go" class="chip" data-t="metroGo" style="display:none"></button><button id="btn-world-go" class="chip" style="display:none"></button><button id="btn-enter" class="chip" data-t="insideGo" style="display:none"></button><button id="btn-meet" class="chip" style="display:none"></button></div>
              <div id="info-looks" class="info-looks"></div>
            </div>
          </div>
          <div id="env" class="sheet panel">
            <div class="sheet-head"><span data-t="env"></span><button class="sheet-close" data-t-title="close">✕</button></div>
            <div class="sheet-body">
              <div class="env-row"><span class="env-label" data-t="autoLoop"></span><div id="env-cycle" class="chips"></div></div>
              <div class="env-row" style="margin-top:10px"><span class="env-label" data-t="time"></span><div id="env-time" class="chips"></div></div>
              <div class="env-row" style="margin-top:10px"><span class="env-label" data-t="weather"></span><div id="env-weather" class="chips"></div></div>
              <div class="env-row" style="margin-top:10px"><span class="env-label" data-t="globe"></span><div id="env-globe" class="chips"></div></div>
              <div class="env-row" style="margin-top:10px"><span class="env-label" data-t="spin"></span><div class="spin-row"><input id="spin" type="range" min="0" max="100" step="1" aria-label="지구본 자전 빠르기"/><span id="spin-label"></span></div></div>
            </div>
          </div>
          <div id="search" class="sheet panel">
            <div class="sheet-head"><span data-t="regions"></span><button class="sheet-close" data-t-title="close">✕</button></div>
            <div class="search-row"><input id="search-input" type="search" data-t-placeholder="searchPh" autocomplete="off" enterkeyhint="search"><button id="btn-search-random" data-t-title="searchRandom">🎲</button></div>
            <div class="chips"><button class="chip" data-search-kind="all" data-t="searchAll"></button><button class="chip" data-search-kind="place" data-t="searchPlace"></button><button class="chip" data-search-kind="person" data-t="searchPerson"></button></div>
            <div id="search-list" class="sheet-body"></div>
          </div>
          <div id="worlds" class="sheet panel">
            <div class="sheet-head"><span data-t="whereTo"></span><button class="sheet-close" data-t-title="close">✕</button></div>
            <div class="shelf-top">
              <div id="shelf-tabs" class="shelf-tabs">${['all', 'solar', 'film', 'book', 'mine'].map((k) => `<button class="chip" data-shelf-tab="${k}"><span data-t="${k === 'all' ? 'shelfAll' : k === 'solar' ? 'shelfSolar' : k === 'film' ? 'shelfFilm' : k === 'book' ? 'shelfBook' : 'shelfMine'}"></span> <span class="n"></span></button>`).join('')}</div>
              <input id="shelf-q" type="search" data-t-placeholder="shelfFind" autocomplete="off" enterkeyhint="search">
            </div>
            <div class="sheet-body"><div id="world-list"></div></div>
          </div>
          <div id="system" class="sheet panel">
            <div class="sheet-head"><button id="system-back" class="sheet-back" data-t="allWorlds"></button><span id="system-title"></span><button id="btn-book-pin" class="sheet-pin" data-t-title="bookPinOn" aria-pressed="false"><span aria-hidden="true">📌</span> <span class="pin-txt" data-t="bookPin"></span></button><button class="sheet-close" data-t-title="close">✕</button></div>
            <div id="system-body" class="sheet-body"></div>
          </div>
          <div id="stations" class="sheet panel">
            <div class="sheet-head"><span id="stations-title" data-t="stationsTitle"></span><button class="sheet-close" data-t-title="close">✕</button></div>
            <div class="now"><span id="radio-name" data-t="pickStation"></span><button id="btn-pin" data-t-title="pinOn">📌</button><button id="btn-next" data-t-title="next">⏭</button><button id="btn-radio" data-t-title="onOff">▶</button></div>
            <div id="stations-list" class="sheet-body"></div>
          </div>
          <div id="toast" class="panel"></div>
          <div id="loading" class="panel"><i></i><span></span></div>
          <div id="soon" class="panel"><span id="soon-text" data-t="soon"></span><button id="btn-soon" data-t="otherRegion"></button></div>
          <div class="hud">
            <div class="langs"><button id="btn-lang" data-t-title="lang"></button><div class="lang-menu">${LANGS.map((l) => `<button data-lang="${l.id}">${l.label}</button>`).join('')}</div></div>
            <div class="here-row"><button id="btn-me" data-t-title="me">📍</button><div id="place" class="panel">지구</div></div>
            <div class="hint" data-t="hint"></div>
          </div>
          <div id="metro" class="panel">
            <div class="m-head"><span id="metro-title"></span><span id="metro-status" class="m-status"></span><button class="m-zoom" data-z="out" aria-label="-">－</button><button class="m-zoom" data-z="in" aria-label="+">＋</button><button id="btn-metro-close" class="sheet-close" data-t-title="close">✕</button></div>
            <div id="metro-tabs" class="m-tabs"></div>
            <div id="metro-body" class="m-body"><svg id="metro-svg" xmlns="${SVGNS}"></svg></div>
            <div id="metro-info" class="m-info"></div>
            <div class="m-src" data-t="metroSource"></div>
          </div>
          <div id="pointer" aria-hidden="true" style="display:none"><span class="pointer-bubble"><svg class="pointer-heart" width="14" height="13" viewBox="0 0 14 13"><path d="M7 12 C2.5 8.6 1 6.6 1 4.4 C1 2.5 2.5 1 4.2 1 C5.4 1 6.4 1.7 7 2.7 C7.6 1.7 8.6 1 9.8 1 C11.5 1 13 2.5 13 4.4 C13 6.6 11.5 8.6 7 12 Z" fill="#ff8fa3" stroke="#d9667e" stroke-width="1.2" stroke-linejoin="round"/></svg><span class="pointer-name"></span></span></div>
          <div id="pointer-ring" aria-hidden="true" style="display:none"><span></span><span></span></div>
          <div id="inside" class="panel">
            <div class="m-head"><button id="btn-inside-exit" class="chip" data-t="insideExit"></button><button id="inside-title" data-t-title="insideDex"></button><button class="i-zoom" data-z="out" aria-label="-">－</button><button class="i-zoom" data-z="in" aria-label="+">＋</button></div>
            <div id="inside-body" class="m-body"><svg id="inside-svg" xmlns="${SVGNS}"></svg></div>
          </div>
          <div class="fabs">
            <button id="btn-metro" class="fab" data-t-title="metro" style="display:none">🚇</button>
            <button id="btn-fab" class="fab" data-t-title="radio">📻<span class="eq"><i></i><i></i><i></i></span></button>
            <button id="btn-share" class="fab" data-t-title="share">🔗</button>
          </div>
          <audio id="audio" preload="none"></audio>
        </div>
      `;
    }
  }
  return tagName;
};
