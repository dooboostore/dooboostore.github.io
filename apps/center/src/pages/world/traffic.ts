// 지구본 위 교통 (배·항공모함·비행기). world.json 의 traffic 으로 정의.
//   path: 경위도 경유점 (대권 보간), dur: 한 번 가는 데 걸리는 초, pingpong: 갔다가 되돌아옴 (아니면 끝에서 처음으로 — 닫힌 경로면 순환)
//   kind: sea | air | space — 배 항로가 육지를 지나지 않는지는 tools/check-data.mjs 가 검사한다
//     space: 인공위성·우주정거장·UFO·혜성. 고도 z(km)만큼 지구 반지름 밖 구면에 투영해서, 지구본 가장자리 밖(우주)에도 보이고
//            지구 뒤로 돌아가면 가려진다. 구름은 air(z 몇 km) — 지표를 따라 흐르고 카메라가 내려오면 사라진다.
// 위치가 시간에 따라 계속 바뀌므로 매 프레임 투영한다 (대상 수십 개라 가볍다).
// z: 고도(km, base_link z). 카메라가 내려오면 원근으로 커지고, 카메라 높이가 z 의 3배 아래면 흐려져 1.5배에서 사라진다.
//    배(z=0)는 항상 보인다 (아이콘 크기는 화면 px 고정).
import { geoDistance, geoInterpolate, GeoProjection, geoRotation } from 'd3-geo';
import { EntityRegistry, SVGNS, useAt, Win } from './entity';
import { Text, tr } from './i18n';

type LL = [number, number];
// upright: 진행 방향으로 돌리지 않고 늘 세워 둔다 (구름·옆모습 배 — 옆모습은 가는 쪽으로 좌우가 바뀐다). opacity: 그림 자체 투명도
// period: 이 초마다 한 번만 지나간다 (유성처럼 가끔 스치는 것). 지나가는 데는 dur 초, 나머지 시간은 안 보임
// t0: 실제 시각(유닉스 초)에 맞춰 한 번만 간다 — path 첫 점이 t0, 마지막 점이 t0+dur (실시간 ISS). 끝나면 끝점에 머문다
export type Route = { use: string; kind: 'sea' | 'air' | 'space'; name?: import('./i18n').Text; upright?: boolean; opacity?: number; period?: number; path: LL[]; dur: number; count?: number; pingpong?: boolean; z?: number; size?: number; vars?: Record<string, string>; orbitR?: number; t0?: number };

// body: 진행 방향으로 돌고 크기가 붙는 그림 · shadow: 비행기처럼 낮게 나는 것의 땅 그림자 (몸체를 위로 띄워 고도가 느껴지게)
const flyer = (r: Route) => r.kind === 'air' && (r.z ?? 0) > 0 && (r.z ?? 0) <= 100;
// 보이는 고도: 구의 반지름 배수. 실제 비율이면 비행기(10 km)는 0.2 px 라 안 보여서 과장한다.
//   비행기: 최대 +4.5% (10 km ≈ +3.6%), 우주: +5% 위에서 시작해 멀수록 +32% 까지 (포보스·혜성도 화면 안)
const altScale = (r: Route) => {
  const z = r.z ?? 0;
  if (r.kind === 'space') return 1.05 + 0.27 * (1 - Math.exp(-z / RADIUS_REF));
  return 1 + 0.045 * (1 - Math.exp(-z / 6));
};
let RADIUS_REF = 6371;
type Vehicle = { el: SVGGElement; body: SVGGElement; shadow?: SVGGElement; route: Route; offset: number; at: (u: number) => LL; total: number; born: number; wx: boolean; face?: (left: boolean) => void; left?: boolean; tag?: SVGGElement };

export class Traffic {
  private vehicles: Vehicle[] = [];
  enter?: Map<string, Text>; // 들어갈 수 있는 것: 장면의 enter-tag 처럼 '점 + 이름' 을 붙인다
  private sea: SVGGElement;
  private air: SVGGElement;
  private wx: SVGGElement; // 구름·태풍 전용층: 실시간 도착·토글 때 여기만 갈아끼워 배·비행기는 안 깜빡인다
  private space: SVGGElement;
  private radiusKm = 6371;

  constructor(private w: Win, private reg: EntityRegistry, parent: SVGGElement, aurora: SVGGElement) {
    this.sea = w.document.createElementNS(SVGNS, 'g');
    this.air = w.document.createElementNS(SVGNS, 'g');
    this.wx = w.document.createElementNS(SVGNS, 'g');
    this.space = w.document.createElementNS(SVGNS, 'g');
    // 지표의 것(배·구름·태풍)은 지구 원판 밖으로 삐져나오지 않게 원으로 자른다
    // 그림자 색: 그림의 알파만 남겨 옅은 남색으로
    const shade = w.document.createElementNS(SVGNS, 'filter');
    shade.id = 'traffic-shadow';
    shade.innerHTML = '<feColorMatrix type="matrix" values="0 0 0 0 0.18  0 0 0 0 0.24  0 0 0 0 0.36  0 0 0 0.28 0"/>';
    const clip = w.document.createElementNS(SVGNS, 'clipPath');
    clip.id = 'traffic-globe-clip';
    this.disk = w.document.createElementNS(SVGNS, 'circle');
    clip.appendChild(this.disk);
    const surface = w.document.createElementNS(SVGNS, 'g');
    surface.setAttribute('clip-path', `url(#${clip.id})`);
    surface.append(this.sea, this.air, this.wx);
    this.sky = w.document.createElementNS(SVGNS, 'g'); // 비행기 몸체: 지구 원판 밖으로도 나간다 (그림자는 air 에서 원판 안으로 잘림)
    this.wxSpace = w.document.createElementNS(SVGNS, 'g'); // 실시간 층 중 우주 것(ISS): 원판에 안 잘리게
    // 높이 순서: 땅·바다·비행기 → 오로라(고도 100km 위) → 우주 것(ISS·위성)
    parent.replaceChildren(shade, clip, surface, this.sky, aurora, this.space, this.wxSpace);
  }
  private disk: SVGCircleElement;
  private sky: SVGGElement;
  private wxSpace: SVGGElement;
  private setToken = 0;

  // 지금 시각의 위치 (경위도) · 진행 방향 부호
  private where(v: Vehicle, nowSec: number) {
    const r = v.route;
    if (r.t0 != null) {
      const t = Math.min(1, Math.max(0, (Date.now() / 1000 - r.t0) / r.dur));
      return { t, dir: 1, ll: v.at(t), gone: false };
    }
    if (r.period) {
      const u = (((nowSec + v.offset * r.period) % r.period) + r.period) % r.period;
      return { t: Math.min(1, u / r.dur), dir: 1, ll: v.at(Math.min(1, u / r.dur)), gone: u > r.dur };
    }
    let t = ((nowSec / r.dur + v.offset) % 1 + 1) % 1;
    let dir = 1;
    if (r.pingpong) {
      t *= 2;
      if (t > 1) {
        t = 2 - t;
        dir = -1;
      }
    }
    return { t, dir, ll: v.at(t), gone: false };
  }

  // 누른 요소 → 그 교통 (도감·따라가기용): 경로 정의와 현재 위치를 돌려준다
  locate(target: Element) {
    const v = this.vehicles.find((it) => it.el.contains(target));
    if (!v) return undefined;
    return { route: v.route, geo: (): LL => this.where(v, this.w.performance.now() / 1000).ll };
  }

  async set(routes: Route[], radiusKm = 6371) {
    // 여러 번 겹쳐 불려도 마지막 것만 그린다. 그림 불러오기를 기다린 뒤에 비우고 채워야
    // 앞선 호출이 뒤늦게 덧붙여 같은 교통이 두세 겹 생기지 않는다
    const token = ++this.setToken;
    const entities = await Promise.all(routes.map((r) => this.reg.load(r.use)));
    if (token !== this.setToken) return;
    this.radiusKm = radiusKm;
    RADIUS_REF = radiusKm;
    this.sea.replaceChildren();
    this.air.replaceChildren();
    this.wx.replaceChildren();
    this.wxSpace.replaceChildren(); // 실시간 ISS 도 — 안 비우면 다른 세계로 가도 움직임 목록에서만 빠진 채 화면에 붙어 남는다
    this.sky.replaceChildren();
    this.space.replaceChildren();
    this.vehicles = [];
    this.add(routes, entities, false);
  }

  private wxToken = 0;

  // 구름·태풍만 갈아끼운다 (실시간 도착·토글·실패 fallback). 배·비행기 DOM 은 손대지 않아 깜빡이지 않는다
  async setWeather(routes: Route[], radiusKm = 6371) {
    const token = ++this.wxToken;
    const entities = await Promise.all(routes.map((r) => this.reg.load(r.use)));
    if (token !== this.wxToken) return;
    this.radiusKm = radiusKm;
    RADIUS_REF = radiusKm;
    this.wx.replaceChildren();
    this.wxSpace.replaceChildren();
    this.vehicles = this.vehicles.filter((v) => !v.wx);
    this.add(routes, entities, true);
  }

  private add(routes: Route[], entities: Awaited<ReturnType<EntityRegistry['load']>>[], wx: boolean) {
    routes.forEach((route, ri) => {
      const pts = route.path;
      const segs = pts.slice(1).map((p, i) => ({ f: geoInterpolate(pts[i], p), d: geoDistance(pts[i], p) }));
      const total = segs.reduce((a, s) => a + s.d, 0);
      // u: 0~1 진행률 → 경위도
      const at = (u: number): LL => {
        let d = u * total;
        for (const s of segs) {
          if (d <= s.d) return s.f(s.d ? d / s.d : 0) as LL;
          d -= s.d;
        }
        return pts[pts.length - 1];
      };
      const n = route.count ?? 1;
      for (let i = 0; i < n; i++) {
        const el = this.w.document.createElementNS(SVGNS, 'g');
        Object.entries(route.vars ?? {}).forEach(([k, v]) => el.style.setProperty(k, v));
        const e = entities[ri];
        // 크기는 화면 px 기준 — entity viewBox 의 긴 변을 1 로 맞춘 뒤 transform scale 로 키운다
        const u = useAt(this.w, e, 'front', 1 / Math.max(e.box.w, e.box.h));
        const body = this.w.document.createElementNS(SVGNS, 'g');
        body.appendChild(u);
        // 비행기(air, z 1~100 km): 몸체는 고도만큼 큰 구 위(가장자리에선 지구 밖으로 떠 보임), 땅에는 그림자 — 둘은 따로 놓는다
        let shadow: SVGGElement | undefined;
        if (flyer(route)) {
          shadow = this.w.document.createElementNS(SVGNS, 'g');
          shadow.setAttribute('filter', 'url(#traffic-shadow)');
          Object.entries(route.vars ?? {}).forEach(([k, v]) => shadow!.style.setProperty(k, v));
          const sb = this.w.document.createElementNS(SVGNS, 'g');
          sb.appendChild(u.cloneNode(true));
          shadow.appendChild(sb);
          this.air.appendChild(shadow);
        }
        el.appendChild(body);
        // 세워 두는(upright) 옆모습 동물: left/right view 가 있으면 가는 쪽을 보게 갈아 끼운다 (scene.ts 와 같은 규칙. 위에서 본 구름은 view 가 하나라 그대로)
        const face =
          route.upright && e.views.left && e.views.right
            ? (left: boolean) => [u, ...(shadow ? [shadow.querySelector('use')!] : [])].forEach((it) => it.setAttribute('href', '#' + e.views[left ? 'left' : 'right']))
            : undefined;
        const name = this.enter?.get(route.use);
        let tag: SVGGElement | undefined;
        if (name) {
          tag = this.w.document.createElementNS(SVGNS, 'g');
          tag.setAttribute('class', 'enter-tag');
          const dot = this.w.document.createElementNS(SVGNS, 'circle');
          dot.setAttribute('r', '3');
          const t = this.w.document.createElementNS(SVGNS, 'text');
          t.setAttribute('y', '-6');
          t.setAttribute('font-size', '11');
          t.setAttribute('text-anchor', 'middle');
          t.textContent = tr(name);
          tag.append(dot, t);
          el.appendChild(tag);
        }
        if (wx) (route.kind === 'space' ? this.wxSpace : this.wx).appendChild(el);
        else (route.kind === 'space' ? this.space : flyer(route) ? this.sky : route.kind === 'air' ? this.air : this.sea).appendChild(el);
        this.vehicles.push({ el, body, shadow, route, offset: i / n + ri * 0.137, at, total, born: this.w.performance.now() / 1000, wx, face, tag });
      }
    });
  }

  // covered(ll): 그 자리에 지역 장면이 보이는가 → 지구본 축척의 배·고래는 숨긴다 (장면에는 자기 배가 있고, 해안선 정밀도가 달라 땅 위로 보인다)
  update(proj: GeoProjection, center: LL, k: number, nowSec: number, camAltKm: number, W: number, H: number, covered?: (ll: LL) => boolean) {
    const base = Math.min(2.2, Math.pow(k, 0.3));
    // 우주: 회전된 구면 좌표 → 반지름 (1 + z/R) 배의 구에 정사영. 뒤쪽이면서 지구 원판 안이면 가려짐
    const rot = geoRotation(proj.rotate() as [number, number, number]);
    const R = proj.scale(), [cx, cy] = proj.translate();
    this.disk.setAttribute('cx', String(cx));
    this.disk.setAttribute('cy', String(cy));
    this.disk.setAttribute('r', String(R));
    const orbit = (ll: LL, s: number): [number, number] | undefined => {
      const [l, f] = rot(ll).map((d) => (d * Math.PI) / 180);
      const x = Math.cos(f) * Math.sin(l), y = Math.sin(f), depth = Math.cos(f) * Math.cos(l);
      if (depth < 0 && Math.hypot(x, y) * s < 1) return undefined;
      return [cx + R * s * x, cy - R * s * y];
    };
    for (const v of this.vehicles) {
      const r = v.route;
      const z = r.z ?? 0;
      // 우주 것은 지구본을 멀리서 볼 때만 (k 3→4 에서 사라짐), 하늘 것은 카메라가 그 고도 가까이 내려오면 사라짐
      const fade = r.kind === 'space' ? Math.max(0, Math.min(1, 4 - k)) : z > 0 ? Math.max(0, Math.min(1, (camAltKm / z - 1.5) / 1.5)) : 1;
      if (fade <= 0) {
        if (v.el.style.display !== 'none') v.el.style.display = 'none';
        continue;
      }
      const scale = r.kind === 'space' ? 1 : base * (z > 0 ? Math.min(3, camAltKm / Math.max(0.1, camAltKm - z)) : 1); // 원근: 높이 있는 건 카메라에 가까워 보인다
      const { t, dir, ll, gone } = this.where(v, nowSec);
      const space = r.kind === 'space';
      const lifted = space || flyer(r); // 구보다 높이 떠서 가장자리 너머로도 보이는 것
      const hide = () => {
        if (v.el.style.display !== 'none') v.el.style.display = 'none';
        if (v.shadow && v.shadow.style.display !== 'none') v.shadow.style.display = 'none';
      };
      if (gone || (!lifted && geoDistance(ll, center) > 1.5) || (z === 0 && covered?.(ll))) {
        hide();
        continue;
      }
      const ahead = v.at(Math.min(1, Math.max(0, t + dir * 0.0015)));
      const sAlt = r.orbitR ?? altScale(r);
      const p = lifted ? orbit(ll, sAlt) : proj(ll);
      const q = lifted ? orbit(ahead, sAlt) : proj(ahead);
      // 화면 밖이면 숨기고 아무것도 쓰지 않는다 (쓸 때마다 다시 그리기 비용)
      if (!p || !q || p[0] < -60 || p[1] < -60 || p[0] > W + 60 || p[1] > H + 60) {
        hide();
        continue;
      }
      // 세워 두는(upright) 것은 가는 쪽을 본다: left/right view 가 있으면 갈아 끼우고, view 가 하나뿐인 옆모습(배·동물)은 좌우로 뒤집는다
      if (r.upright && Math.abs(q[0] - p[0]) > 0.01 && v.left !== q[0] < p[0]) {
        v.left = q[0] < p[0];
        v.face?.(v.left);
      }
      const ang = r.upright ? 0 : (Math.atan2(q[0] - p[0], -(q[1] - p[1])) * 180) / Math.PI; // 기수(위쪽) 기준 진행 방향
      // 새로 붙은 것은 1.2초에 걸쳐 스르륵 나타난다 (실시간 구름이 팍 튀던 문제)
      const appear = Math.min(1, Math.max(0, (nowSec - v.born) / 1.2));
      v.el.style.display = '';
      v.el.style.opacity = String(fade * (r.opacity ?? 1) * appear);
      // 지표의 것은 구면에 붙어 있으므로 가장자리로 갈수록 반지름 방향으로 납작해진다 (정사영 단축). 태풍이 우주로 삐져나와 보이던 문제
      let squash = '';
      if (!space) {
        const c = Math.max(0.06, Math.cos(geoDistance(ll, center)));
        if (c < 0.995) {
          const phi = ((Math.atan2(p[1] - cy, p[0] - cx) * 180) / Math.PI).toFixed(1);
          squash = ` rotate(${phi}) scale(${c.toFixed(3)} 1) rotate(${-phi})`;
        }
      }
      const sz = (r.size ?? 26) * scale;
      const mirror = r.upright && !v.face && v.left; // 옆모습 한 장짜리는 오른쪽을 보고 그려져 있다 → 왼쪽으로 갈 땐 좌우 뒤집기
      const turn = `rotate(${ang.toFixed(1)}) scale(${(mirror ? -sz : sz).toFixed(2)} ${sz.toFixed(2)})`;
      v.el.setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})${squash}`);
      if (v.shadow) {
        // 그림자: 땅 위 진짜 위치 (지구 원판으로 잘림). 몸체: 고도 구 위 + 지구본 가운데에서도 떠 보이게 고도만큼 왼쪽 위로 (빛은 왼쪽 위)
        const g = proj(ll);
        if (g && geoDistance(ll, center) < 1.5) {
          v.shadow.style.display = '';
          v.shadow.style.opacity = String(fade * appear);
          v.shadow.setAttribute('transform', `translate(${g[0].toFixed(1)} ${g[1].toFixed(1)})${squash}`);
          (v.shadow.firstElementChild as SVGGElement).setAttribute('transform', turn);
        } else v.shadow.style.display = 'none';
        const lift = sz * Math.min(0.6, z / 25);
        v.body.setAttribute('transform', `translate(${(-lift * 0.55).toFixed(1)} ${(-lift).toFixed(1)}) ${turn}`);
      } else v.body.setAttribute('transform', turn);
      v.tag?.setAttribute('transform', `translate(0 ${(-sz * 0.6 - 4).toFixed(1)})`);
    }
  }
}
