#!/usr/bin/env python3
"""서울 지하철 실시간 노선도 데이터 생성기 (1회성 빌드 도구, 표준 라이브러리만)

출처: 서울교통공사 '열차 운행 정보' 안내 화면 (https://smss.seoulmetro.co.kr/traininfo/traininfoUserView.do)
  - 그 화면이 쓰는 CSS 에 역(.t_way{호선}_{역코드}_v2)과 열차 칸(.T{역코드}_{..}_{..}_v2)의 화면 좌표가 들어 있다
  - 그 화면이 5초마다 부르는 traininfoUserMap.do (POST line=1..8) 의 HTML 에 역 이름(title)이 있다
공식 공개 API 가 아니라 안내 화면의 내부 자료라, 그쪽 화면이 바뀌면 다시 돌려야 한다.

출력: datas/world/worlds/earth/korea/seoul/metro.json
  lines[]: id, color, stations [[역코드, 이름, x, y], ...] (역 점 중심), edges [[i, j], ...] (선)
  trains: { 열차 칸 class: [x, y, 진행 방향 각도] }  — 각도 0=→ 90=↑ 180=← 270=↓ (원본 그림 이름 line2_up_0 등)
선(edges): 역 좌표의 최소 신장 트리 ∪ 200px 안의 연속 역코드 쌍 ∪ 고리(2호선 충정로–시청), 그다음 FIX 로 손본다
사용: python3 apps/center/src/pages/world/tools/build-metro.py
"""
import json, math, re, ssl, urllib.parse, urllib.request

BASE = 'https://smss.seoulmetro.co.kr'
OUT = 'datas/world/worlds/earth/korea/seoul/metro.json'
UA = 'Mozilla/5.0 (static site build tool)'
COLORS = {'1': '#0052A4', '2': '#00A84D', '3': '#EF7C1C', '4': '#00A5DE', '5': '#996CAC', '6': '#CD7C2F', '7': '#747F00', '8': '#E6186C'}
RING = {'2': [('0243', '0201')]}  # 순환선: 코드 순서로는 이어지지 않는 마지막 → 처음
# 자동(트리·연속 코드)이 틀리게 잇는 곳 손보기: 2호선 지선은 성수–용답–신답–용두–신설동, 신도림–도림천–양천구청–신정네거리–까치산
#   8호선 남위례(2828, 나중에 생긴 역)는 복정–산성 사이
# 코레일 구간이 섞여 지선이 많은 호선은 자동으로 잇지 않고 실제 운행 순서(역 이름 경로)를 그대로 쓴다
SEQ = {
    '1': ['연천 전곡 청산 소요산 동두천 보산 동두천중앙 지행 덕정 덕계 양주 녹양 가능 의정부 회룡 망월사 도봉산 도봉 방학 창동 녹천 월계 광운대 석계 신이문 외대앞 회기 청량리 제기동 신설동 동묘앞 동대문 종로5가 종로3가 종각 시청 서울역 남영 용산 노량진 대방 신길 영등포 신도림 구로',
          '구로 구일 개봉 오류동 온수 역곡 소사 부천 중동 송내 부개 부평 백운 동암 간석 주안 도화 제물포 도원 동인천 인천',
          '구로 가산디지털단지 독산 금천구청 석수 관악 안양 명학 금정 군포 당정 의왕 성균관대 화서 수원 세류 병점 세마 오산대 오산 진위 송탄 서정리 지제 평택 성환 직산 두정 천안 봉명 쌍용 아산 탕정 배방 온양온천 신창',
          '금천구청 광명', '병점 서동탄'],
    '3': ['대화 주엽 정발산 마두 백석 대곡 화정 원당 원흥 삼송 지축 구파발 연신내 불광 녹번 홍제 무악재 독립문 경복궁 안국 종로3가 을지로3가 충무로 동대입구 약수 금호 옥수 압구정 신사 잠원 고속터미널 교대 남부터미널 양재 매봉 도곡 대치 학여울 대청 일원 수서 가락시장 경찰병원 오금'],
    '5': ['방화 개화산 김포공항 송정 마곡 발산 우장산 화곡 까치산 신정 목동 오목교 양평 영등포구청 영등포시장 신길 여의도 여의나루 마포 공덕 애오개 충정로 서대문 광화문 종로3가 을지로4가 동대문역사문화공원 청구 신금호 행당 왕십리 마장 답십리 장한평 군자 아차산 광나루 천호 강동',
          '강동 길동 굽은다리 명일 고덕 상일동 강일 미사 하남풍산 하남시청 하남검단산',
          '강동 둔촌동 올림픽공원 방이 오금 개롱 거여 마천'],
    '6': ['응암 역촌 불광 독바위 연신내 구산 응암',  # 응암 순환 (한 방향 고리)
          '응암 새절 증산 디지털미디어시티 월드컵경기장 마포구청 망원 합정 상수 광흥창 대흥 공덕 효창공원앞 삼각지 녹사평 이태원 한강진 버티고개 약수 청구 신당 동묘앞 창신 보문 안암 고려대 월곡 상월곡 돌곶이 석계 태릉입구 화랑대 봉화산 신내'],
    '7': ['장암 도봉산 수락산 마들 노원 중계 하계 공릉 태릉입구 먹골 중화 상봉 면목 사가정 용마산 중곡 군자 어린이대공원 건대입구 뚝섬유원지 청담 강남구청 학동 논현 반포 고속터미널 내방 총신대입구 남성 숭실대입구 상도 장승배기 신대방삼거리 보라매 신풍 대림 남구로 가산디지털단지 철산 광명사거리 천왕 온수 까치울 부천종합운동장 춘의 신중동 부천시청 상동 삼산체육관 굴포천 부평구청 산곡 석남'],
    '4': ['진접 오남 별내별가람 불암산 상계 노원 창동 쌍문 수유 미아 미아사거리 길음 성신여대입구 한성대입구 혜화 동대문 동대문역사문화공원 충무로 명동 회현 서울역 숙대입구 삼각지 신용산 이촌 동작 총신대입구 사당 남태령 선바위 경마공원 대공원 과천 정부과천청사 인덕원 평촌 범계 금정 산본 수리산 대야미 반월 상록수 한대앞 중앙 고잔 초지 안산 신길온천 정왕 오이도'],
}
FIX = {'2': {'add': [('0211', '0244'), ('0234', '0247')], 'drop': [('0207', '0245'), ('0210', '0244'), ('0235', '0247'), ('0245', '0246')]},
       '8': {'add': [('2821', '2828'), ('2828', '2822')], 'drop': [('2827', '2828'), ('2821', '2822')]}}
try:
    import certifi
    SSL = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL = None

def get(path, data=None):
    req = urllib.request.Request(BASE + path, data=data, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60, context=SSL) as r:
        return r.read().decode('utf-8')

def main():
    css = get('/css/traininfo_user_v2.css') + get('/css/traininfo_user_korail_v2.css')
    pos, ang = {}, {}
    for m in re.finditer(r'([^{}]+)\{([^}]*)\}', css):
        names = re.findall(r'\.([A-Za-z0-9_]+)\s*(?:,|$)', m.group(1).strip())  # 묶음 선택자 '.T2827_0_1_v2, .T2826_2_1_v2 {…}' 도 전부
        l, t = re.search(r'left:\s*(-?\d+)px', m.group(2)), re.search(r'top:\s*(-?\d+)px', m.group(2))
        a = re.search(r'_(?:up|down)_(\d+)_default', m.group(2))
        for k in names:
            if l and t:
                pos[k] = (int(l.group(1)), int(t.group(1)))
            if a:
                ang[k] = int(a.group(1))
    trains = {}
    for k, a in ang.items():
        if k.startswith('T') and k in pos:
            x, y = pos[k]
            w, h = (37, 29) if a in (0, 180) else (29, 37)  # 열차 칸 그림 크기 (가로·세로 방향)
            trains[k] = [x + w / 2, y + h / 2, a]
    pages = {L: get('/traininfo/traininfoUserMap.do', urllib.parse.urlencode({'line': L, 'isCb': 'N'}).encode()) for L in COLORS}
    named, own = [], {}  # 역 칸 class → 이름. 환승역은 다른 호선 코드의 칸에 이름이 붙어 있다 → 그땐 좌표로 맞춘다
    for h in pages.values():
        for c, t in re.findall(r'class="t_way\d+ (t_way\d+_[0-9A-Z]+_v2)"\s*title="([^"]*)"', h):
            own[c] = t
            if c in pos:
                named.append((pos[c], t))
    lines = []
    for L, color in COLORS.items():
        st = sorted((m.group(1), xy) for k, xy in pos.items() if (m := re.fullmatch(rf't_way{L}_([0-9A-Z]+)_v2', k)))
        stations = []
        for code, (x, y) in st:
            d, name = (0, own[f't_way{L}_{code}_v2']) if f't_way{L}_{code}_v2' in own else min((math.dist((x, y), p), n) for p, n in named)
            if d > 30:
                raise SystemExit(f'{L}호선 {code} 이름을 못 찾음 (가장 가까운 {name} {d:.0f}px)')
            tp = [v for k, v in trains.items() if k.startswith(f'T{code}_')]
            if tp and math.dist((x + 7.5, y + 7.5), (sum(v[0] for v in tp) / len(tp), sum(v[1] for v in tp) / len(tp))) > 45:
                # 원본 CSS 실수: 역 칸 좌표가 엉뚱한 곳 (8호선 남위례=모란 복사, 5호선 올림픽공원이 명일–고덕 사이) → 그 역 열차 칸들의 가운데로
                x, y = sum(v[0] for v in tp) / len(tp) - 7.5, sum(v[1] for v in tp) / len(tp) - 7.5
            stations.append([code, name, x + 7.5, y + 7.5])  # 역 칸 15×15 → 중심
        n = len(stations)
        dist = lambda i, j: math.dist(stations[i][2:], stations[j][2:])
        if L in SEQ:  # 역 이름 경로대로 ('쌍용(나사렛대)' 처럼 괄호 붙은 이름은 앞부분으로 맞춘다)
            at = {re.sub(r'\(.*', '', st[1]): i for i, st in enumerate(stations)}
            edges = {tuple(sorted((at[a], at[b]))) for path in SEQ[L] for a, b in zip(path.split(), path.split()[1:])}
            lines.append({'id': L, 'color': color, 'stations': stations, 'edges': sorted(edges)})
            continue
        # 최소 신장 트리 (Prim, n ≤ 110 이라 O(n²) 로 충분)
        inT, best, edges = {0}, {j: (dist(0, j), 0) for j in range(1, n)}, set()
        while best:
            j = min(best, key=lambda k: best[k][0])
            edges.add(tuple(sorted((best.pop(j)[1], j))))
            inT.add(j)
            for k in best:
                if dist(j, k) < best[k][0]:
                    best[k] = (dist(j, k), j)
        for i in range(n - 1):  # 연속 역코드는 이웃 역 (지선·끊긴 구간으로 넘어가는 곳은 수백 px 튄다)
            if dist(i, i + 1) < 200:
                edges.add((i, i + 1))
        idx = {s[0]: i for i, s in enumerate(stations)}
        for a, b in RING.get(L, []) + FIX.get(L, {}).get('add', []):
            edges.add(tuple(sorted((idx[a], idx[b]))))
        for a, b in FIX.get(L, {}).get('drop', []):
            edges.discard(tuple(sorted((idx[a], idx[b]))))
        lines.append({'id': L, 'color': color, 'stations': stations, 'edges': sorted(edges)})
    json.dump({'source': {'page': BASE + '/traininfo/traininfoUserView.do', 'url': BASE + '/traininfo/traininfoUserMap.do'}, 'lines': lines, 'trains': trains},
              open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(OUT, {l['id']: len(l['stations']) for l in lines}, '열차 칸', len(trains))

if __name__ == '__main__':
    main()
