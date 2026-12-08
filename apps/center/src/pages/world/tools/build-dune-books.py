#!/usr/bin/env python3
"""듄 원작(프랭크 허버트 6권: 듄·듄 메시아·듄의 아이들·신황제·이단자·성전)에만 나오는 행성들의 지구본 (1회성 생성기)
지역 장면 없이 지구본 + 이름 있는 지형 도감만. 원작 묘사가 거의 없는 행성은 지어내지 않고, 그림은 '상상'이라고 도감에 밝힌다.
확장판(브라이언 허버트·케빈 J. 앤더슨) 설정은 넣지 않는다.
사용(레포 루트): python3 apps/center/src/pages/world/tools/build-dune-books.py
출력: datas/world/worlds/<id>/world.json · features.json  (worlds.json 색인 항목은 표준출력으로 — 손으로 붙인다)
features 형식은 build-bodies.mjs 와 같다: { name, kind, circle: [lon, lat, r°] } | { name, kind, line: [[lon,lat]…], width: ° }, drift(°/초), desc
"""
import json, math, os, random

N = lambda ko, en, zh: {'ko': ko, 'en': en, 'zh': zh}
C = lambda kind, lon, lat, r, name='', **kw: {**({'name': name} if name else {}), 'kind': kind, 'circle': [round(lon, 2), round(lat, 2), r], **kw}
L = lambda kind, pts, width, name='', **kw: {**({'name': name} if name else {}), 'kind': kind, 'line': [[round(a, 2), round(b, 2)] for a, b in pts], 'width': width, **kw}

def band(kind, lat, width, wave=0, waves=6, phase=0, step=6, **kw):
    return L(kind, [(lon, lat + wave * math.sin(math.radians((lon + phase) * waves))) for lon in range(-180, 181, step)], width, **kw)

def dots(kind, n, seed, rmin, rmax, latmax=70):
    r = random.Random(seed)
    return [C(kind, r.uniform(-180, 180), math.degrees(math.asin(r.uniform(-1, 1) * math.sin(math.radians(latmax)))), round(r.uniform(rmin, rmax), 2)) for _ in range(n)]

IMAGINED = N(' (원작에 겉모습 묘사가 거의 없어서, 그림은 상상으로 그렸어요.)', ' (The books barely describe how it looks, so this picture is imagined.)', '（原著几乎没有描写它的外观，所以这幅图是想象画的。）')
def honest(d):  # 겉모습을 지어낸 행성의 도감 끝에 붙인다
    return {k: d[k] + IMAGINED[k] for k in d}

P = {}

# ───── 익스: 기계 문명 (원작: 듄 용어집·신황제·이단자·성전) ─────
P['ix'] = dict(
    name=N('익스', 'Ix', '伊克斯'), icon='⚙️', radiusKm=6000, surface=['#c3d0d9', '#6c7d8b'], glow='#d6e4ee', spin=1.4,
    desc=honest(N('기계 문명으로 이름난 행성이에요. 원작 용어집에는 리체스와 함께 기계 문화의 으뜸으로 적혀 있고, 신황제의 하위 노리와 이단자·성전의 ‘무의 함선’이 여기서 나와요.',
                  'A planet famed for its machine culture. The original glossary ranks it with Richese as supreme in machine culture, and God Emperor\'s Hwi Noree and the no-ships of Heretics and Chapterhouse come from here.',
                  '以机器文明闻名的行星。原著术语表把它与里奇斯并列为机器文化的翘楚，《沙丘神帝》的惠·诺丽和《异端》《圣殿》中的无影飞船都来自这里。')),
    styles={'plate': {'fill': '#aebccb', 'stroke': '#e8f1f7', 'opacity': 0.55}, 'seam': {'stroke': '#e8f1f7', 'opacity': 0.5}, 'seam-dot': {'fill': '#5d6e7d', 'opacity': 0.5}, 'light': {'fill': '#fff2b0', 'opacity': 0.85}, 'core': {'fill': '#8fa3b5', 'opacity': 0.6}},
    features=[
        *dots('plate', 22, 11, 5, 11),
        *[band('seam', lat, 0.7, wave=1.5, waves=12, phase=lat * 3) for lat in (-38, 0, 38)],
        *dots('seam-dot', 30, 13, 0.8, 1.6),
        C('core', -20, 10, 16, name=N('익스의 기계 문명', 'Ixian machine culture', '伊克斯机器文明'),
          desc=N('익스 사람들은 우주 길드도 놀랄 만큼 정교한 기계를 만들어요. 신황제 시대에는 레토 2세를 속이려고 하위 노리를 보냈고, 이단자·성전에서는 탐지되지 않는 ‘무의 함선’을 만들어요.',
                 'Ixians build machines so intricate they impress even the Spacing Guild. In God Emperor they send Hwi Noree to Leto II, and in Heretics and Chapterhouse they build undetectable no-ships.',
                 '伊克斯人制造的机器精巧得连宇宙公会都惊叹。神帝时代他们派惠·诺丽去见雷托二世，在《异端》《圣殿》中则造出无法被探测的无影飞船。')),
        *dots('light', 40, 12, 0.5, 0.9),
    ])

# ───── 틀레이락스: 베네 틀레이락스의 고향 (원작: 듄 용어집·듄 메시아·이단자) ─────
P['tleilax'] = dict(
    name=N('틀레이락스', 'Tleilax', '特莱拉克斯'), icon='🧬', radiusKm=6000, surface=['#d9c7a4', '#7f6a4f'], glow='#e6d4b2', spin=1.3,
    desc=N('탈림 별의 하나뿐인 행성으로, 베네 틀레이락스의 고향이에요. 듄 용어집에는 비뚤어진 멘타트를 길러 내는 곳으로, 듄 메시아와 이단자에는 골라·얼굴 춤꾼을 만드는 이들의 고향으로 나와요.',
           'The sole planet of the star Thalim and home of the Bene Tleilax. The Dune glossary calls it a center for training "twisted" Mentats, and Dune Messiah and Heretics show it as the home of ghola and Face Dancer makers.',
           '塔利姆星唯一的行星，贝尼·特莱拉克斯的故乡。《沙丘》术语表称这里培养“扭曲的门泰特”，《沙丘救世主》和《异端》中它是制造死灵和变脸者之人的故乡。'),
    styles={'plain': {'fill': '#c8b38c', 'opacity': 0.6}, 'ridge': {'stroke': '#9c8463', 'opacity': 0.55}, 'city': {'fill': '#f2e3c4', 'stroke': '#8a7253', 'opacity': 0.95}, 'wall': {'fill': 'none', 'stroke': '#a88e68', 'opacity': 0.7}},
    features=[
        *dots('plain', 14, 21, 6, 14),
        *[band('ridge', lat, 1.2, wave=4, waves=5, phase=lat * 3) for lat in (-40, -15, 20, 45)],
        C('wall', 35, 12, 9), C('wall', 35, 12, 6.5),
        C('city', 35, 12, 4, name=N('반달롱', 'Bandalong', '班达隆'),
          desc=N('이단자에 나오는 틀레이락스의 성스러운 도시예요. 틀레이락스의 주인들이 오랫동안 감춰 온 계획을 이곳에서 꾸며요.',
                 'The holy Tleilaxu city that appears in Heretics, where the Tleilaxu Masters plot their long-hidden plans.',
                 '《异端》中出现的特莱拉克斯圣城，特莱拉克斯主人们在这里谋划他们隐藏已久的计划。')),
    ])

# ───── 왈라크 IX: 베네 게세리트 어머니 학교 (원작: 듄 용어집) ─────
P['wallach-ix'] = dict(
    name=N('왈라크 IX', 'Wallach IX', '瓦拉赫九号'), icon='🕯️', radiusKm=6000, surface=['#dcdcea', '#868aa6'], glow='#e6e6f4', spin=1.2,
    desc=honest(N('라오우진 별의 아홉째 행성으로, 베네 게세리트 어머니 학교가 있는 곳이에요. 듄의 제시카 부인이 바로 이곳에서 자매회의 가르침을 받았어요.',
                  'The ninth planet of the star Laoujin, site of the Bene Gesserit Mother School. Lady Jessica of Dune was trained by the sisterhood here.',
                  '劳乌金星的第九颗行星，贝尼·杰瑟里特母校所在地。《沙丘》中的杰西卡夫人正是在这里接受姐妹会的教导。')),
    styles={'mist': {'stroke': '#f2f2fb', 'opacity': 0.5}, 'school': {'fill': '#3d3550', 'stroke': '#f0e6ff', 'opacity': 0.9}, 'calm': {'fill': '#c6c7da', 'opacity': 0.55}},
    features=[
        *dots('calm', 12, 31, 7, 13),
        *[band('mist', lat, 2.2, wave=3, waves=3, phase=lat * 5, drift=0.25) for lat in (-45, -10, 30, 60)],
        C('school', -60, 25, 5, name=N('어머니 학교', 'Mother School', '母校'),
          desc=N('베네 게세리트 자매회가 소녀들을 가르치는 학교예요. 몸과 마음을 다스리는 법, ‘목소리’, 진실을 가려내는 법을 이곳에서 배워요.',
                 'The Bene Gesserit school where girls are trained. Here they learn to master body and mind, the Voice, and truthsaying.',
                 '贝尼·杰瑟里特姐妹会培养少女的学校。她们在这里学习掌控身心、“魔音”和辨别真伪的本领。')),
    ])

# ───── 에카즈: 조각가의 낙원, 안개나무 (원작: 듄 용어집) ─────
P['ecaz'] = dict(
    name=N('에카즈', 'Ecaz', '埃卡兹'), icon='🌫️', radiusKm=6000, surface=['#b5dca8', '#4f8a5e'], glow='#cfeac4', spin=1.2,
    desc=N('알파 켄타우리 B의 넷째 행성으로 ‘조각가의 낙원’이라 불려요. 사람의 생각만으로 자라는 모양을 바꿀 수 있는 안개나무가 자라는 곳이에요.',
           'The fourth planet of Alpha Centauri B, called "the sculptors\' paradise." It is home to fogwood, which can be shaped as it grows by human thought alone.',
           '半人马座α星B的第四颗行星，被称为“雕塑家的天堂”。这里生长着只凭人的意念就能塑造形状的雾木。'),
    styles={'forest': {'fill': '#6fa86a', 'opacity': 0.6}, 'fogwood': {'fill': '#e9f3ea', 'stroke': '#9cc69a', 'opacity': 0.85}, 'fog': {'stroke': '#f4faf2', 'opacity': 0.55}},
    features=[
        *dots('forest', 22, 41, 5, 12),
        C('fogwood', 40, -5, 7, name=N('안개나무 숲', 'Fogwood groves', '雾木林'),
          desc=N('에카즈의 안개나무는 사람이 바라는 모양을 생각하면 그대로 자라나요. 그래서 조각가들이 칼 대신 마음으로 나무를 빚는 곳이 되었어요.',
                 'Ecaz\'s fogwood grows into whatever shape a person holds in mind, so sculptors here shape trees with thought instead of knives.',
                 '埃卡兹的雾木会照着人心中想的样子生长，于是雕塑家在这里不用刀，而是用心去塑造树木。')),
        C('fogwood', 75, 18, 4.5), C('fogwood', 10, 22, 4), C('fogwood', -120, -20, 6), C('fogwood', 150, 30, 5),
        *[band('fog', lat, 2.6, wave=5, waves=4, phase=lat * 7, drift=0.35) for lat in (-35, 0, 35)],
    ])

# ───── 리체스: 소형화 기술 (원작: 듄 용어집) ─────
P['richese'] = dict(
    name=N('리체스', 'Richese', '里奇斯'), icon='🔧', radiusKm=6000, surface=['#d3d9e1', '#7d8796'], glow='#e3e8ee', spin=1.4,
    desc=honest(N('에리다니 A의 넷째 행성이에요. 원작 용어집에는 익스와 함께 기계 문화의 으뜸이고, 특히 물건을 아주 작게 만드는 기술로 이름났다고 적혀 있어요.',
                  'The fourth planet of Eridani A. The original glossary ranks it with Ix as supreme in machine culture, noted especially for miniaturization.',
                  '波江座A星的第四颗行星。原著术语表把它与伊克斯并列为机器文化的翘楚，尤以微型化技术著称。')),
    styles={'grid': {'stroke': '#eef2f7', 'opacity': 0.5}, 'chip': {'fill': '#9aa6b6', 'stroke': '#eef2f7', 'opacity': 0.7}, 'lab': {'fill': '#5f6c80', 'stroke': '#f4e9b8', 'opacity': 0.9}},
    features=[
        *[band('grid', lat, 0.6) for lat in range(-60, 61, 15)],
        *[L('grid', [(lon, -65), (lon, 65)], 0.5) for lon in range(-180, 180, 15)],
        *dots('chip', 26, 51, 1.6, 3.2),
        C('lab', 60, -10, 5, name=N('리체스의 소형화 기술', 'Richesian miniaturization', '里奇斯微型化技术'),
          desc=N('리체스 사람들은 기계를 손바닥만 하게 줄이는 솜씨로 이름났어요. 듄에서는 익스와 나란히 제국에서 가장 뛰어난 기계 장인으로 꼽혀요.',
                 'Richesians are famed for shrinking machines down to fit in your palm. In Dune they are counted alongside Ix as the Imperium\'s finest machine makers.',
                 '里奇斯人以把机器缩到掌心大小的手艺闻名。《沙丘》中他们与伊克斯并列为帝国最出色的机器工匠。')),
    ])

# ───── 지나즈: 검술사 (원작: 듄 — 던컨 아이다호, 지나즈 가문) ─────
P['ginaz'] = dict(
    name=N('지나즈', 'Ginaz', '吉纳兹'), icon='⚔️', radiusKm=6000, surface=['#a9d3dd', '#4d8aa0'], glow='#c6e3ea', spin=1.3,
    desc=honest(N('뛰어난 검술사를 길러 낸 지나즈 가문의 이름이에요. 듄에서 던컨 아이다호는 ‘지나즈의 검술사’로 소개되고, 지나즈 가문은 레토 공작의 옛 동맹으로 그루만 가문과 암살자 전쟁을 치렀다고 나와요.',
                  'The name of House Ginaz, famed for its swordmasters. In Dune, Duncan Idaho is introduced as a "Swordmaster of the Ginaz," and House Ginaz was Duke Leto\'s former ally, defeated by Grumman in the War of Assassins.',
                  '以培养剑术大师闻名的吉纳兹家族之名。《沙丘》中邓肯·艾达荷被介绍为“吉纳兹剑术大师”，吉纳兹家族曾是雷托公爵的盟友，在刺客战争中败给了格鲁曼家族。')),
    styles={'sea': {'fill': '#8cc3d4', 'opacity': 0.5}, 'blade': {'stroke': '#f4fbff', 'opacity': 0.6}, 'mark': {'fill': '#36667a', 'stroke': '#f4fbff', 'opacity': 0.85}},
    features=[
        *dots('sea', 14, 61, 8, 15),
        *[band('blade', lat, 1.1, wave=6, waves=2, phase=lat * 9, drift=0.2) for lat in (-30, 10, 45)],
        C('mark', -30, 5, 5, name=N('지나즈의 검술사', 'Swordmasters of the Ginaz', '吉纳兹剑术大师'),
          desc=N('듄의 던컨 아이다호가 바로 지나즈의 검술사예요. 원작은 지나즈가 어떤 곳인지보다, 그곳 출신 검술사들이 얼마나 뛰어난지를 이야기해요.',
                 'Duncan Idaho of Dune is a Swordmaster of the Ginaz. The books say less about what Ginaz looks like than about how skilled its swordmasters are.',
                 '《沙丘》中的邓肯·艾达荷正是吉纳兹剑术大师。原著与其说描写吉纳兹是什么地方，不如说讲述了那里出身的剑术大师有多么出色。')),
    ])

# ───── 랑키벨: 라반의 영지 (원작: 듄 — "랑키벨 백작" 라반) ─────
P['lankiveil'] = dict(
    name=N('랑키벨', 'Lankiveil', '兰基维尔'), icon='🐋', radiusKm=6000, surface=['#b7c8d4', '#4f6676'], glow='#cfdbe3', spin=1.3,
    desc=honest(N('하코넨 가문의 영지 중 하나예요. 듄에서 글로수 라반은 ‘랑키벨 백작’이라는 작위로 불려요.',
                  'One of House Harkonnen\'s holdings. In Dune, Glossu Rabban bears the title "Count of Lankiveil."',
                  '哈克南家族的领地之一。《沙丘》中格罗苏·拉班的爵位是“兰基维尔伯爵”。')),
    styles={'cold': {'fill': '#9fb4c3', 'opacity': 0.55}, 'ice': {'fill': '#eef4f8', 'opacity': 0.8}, 'swell': {'stroke': '#e4edf3', 'opacity': 0.5}, 'mark': {'fill': '#3f5566', 'stroke': '#e4edf3', 'opacity': 0.85}},
    features=[
        *dots('cold', 12, 71, 8, 15),
        C('ice', 0, 90, 22), C('ice', 0, -90, 18),
        *[band('swell', lat, 1.4, wave=3, waves=7, phase=lat * 4, drift=0.3) for lat in (-40, -15, 15, 40)],
        C('mark', 100, 20, 4.5, name=N('라반의 영지', 'Rabban\'s fief', '拉班的领地'),
          desc=N('하코넨 남작의 조카 글로수 라반이 다스리는 땅이에요. 원작에는 라반의 작위 ‘랑키벨 백작’으로만 짧게 나와요.',
                 'The land ruled by Glossu Rabban, the Baron Harkonnen\'s nephew. The books mention it only briefly, through Rabban\'s title "Count of Lankiveil."',
                 '由哈克南男爵的侄子格罗苏·拉班统治的土地。原著中只通过拉班的爵位“兰基维尔伯爵”简短提及。')),
    ])

# ───── 츄숙: 음악의 행성 (원작: 듄 용어집 — 바로타의 발리셋) ─────
P['chusuk'] = dict(
    name=N('츄숙', 'Chusuk', '丘苏克'), icon='🎵', radiusKm=6000, surface=['#f0d6a8', '#b0814c'], glow='#f6e2bc', spin=1.3,
    desc=honest(N('세타 샤오웨이 별의 넷째 행성으로 ‘음악의 행성’이라 불려요. 질 좋은 악기로 이름났고, 듄에서 거니 할렉이 아끼는 아홉 줄 발리셋도 츄숙의 장인 바로타가 만든 거예요.',
                  'The fourth planet of Theta Shaowei, called "the Music Planet" for its fine instruments. Gurney Halleck\'s beloved nine-string baliset in Dune was made by Varota of Chusuk.',
                  '西塔·少微星的第四颗行星，因出产优质乐器被称为“音乐星球”。《沙丘》中格尼·哈莱克珍爱的九弦巴厘琴就出自丘苏克的工匠瓦罗塔之手。')),
    styles={'warm': {'fill': '#e4c18e', 'opacity': 0.55}, 'string': {'stroke': '#fff6e2', 'opacity': 0.6}, 'workshop': {'fill': '#8a5a33', 'stroke': '#fff6e2', 'opacity': 0.9}},
    features=[
        *dots('warm', 14, 81, 7, 14),
        *[band('string', lat, 0.7, wave=2.5, waves=9, phase=i * 20, drift=0.4 + i * 0.05) for i, lat in enumerate((-36, -27, -18, -9, 0, 9, 18, 27, 36))],
        C('workshop', -45, 10, 4.5, name=N('바로타 (발리셋 장인)', 'Varota, the baliset maker', '巴厘琴工匠瓦罗塔'),
          desc=N('바로타는 츄숙 출신의 이름난 발리셋 장인이에요. 거니 할렉의 발리셋이 바로 바로타의 작품이라, 거니는 어디를 가든 그 악기를 품에 안고 다녀요.',
                 'Varota is a famous baliset maker from Chusuk. Gurney Halleck\'s baliset is one of Varota\'s, and he carries it wherever he goes.',
                 '瓦罗塔是丘苏克出身的著名巴厘琴工匠。格尼·哈莱克的巴厘琴正是瓦罗塔的作品，他走到哪里都抱着它。')),
    ])

# ───── 투필레: 망명 가문의 피난처 (원작: 듄 용어집) ─────
P['tupile'] = dict(
    name=N('투필레', 'Tupile', '图皮勒'), icon='🌀', radiusKm=6000, surface=['#c9c4d8', '#6f6a8a'], glow='#dcd8e8', spin=1.0,
    desc=honest(N('싸움에서 진 제국의 가문들이 숨어 사는 피난처 행성이에요. 원작 용어집에는 아마 여러 행성일 것이고, 그 위치는 우주 길드만 안다고 적혀 있어요.',
                  'A sanctuary planet where defeated Houses of the Imperium hide. The original glossary says it is probably several planets, and only the Spacing Guild knows where.',
                  '战败的帝国家族隐居的避难星球。原著术语表写道，它可能是好几颗行星，位置只有宇宙公会知道。')),
    styles={'veil': {'stroke': '#efedf6', 'opacity': 0.55}, 'haze': {'fill': '#b4aecb', 'opacity': 0.5}, 'refuge': {'fill': '#57507a', 'stroke': '#efedf6', 'opacity': 0.85}},
    features=[
        *dots('haze', 16, 91, 7, 16),
        *[band('veil', lat, 3.2, wave=6, waves=3, phase=lat * 6, drift=0.5) for lat in (-50, -20, 10, 40, 65)],
        C('refuge', 20, -5, 5, name=N('망명 가문들의 피난처', 'Refuge of the defeated Houses', '战败家族的避难所'),
          desc=N('대가문 사이 싸움에서 진 가문은 투필레로 몸을 피해요. 우주 길드만 길을 알기에, 아무도 그들을 쫓아갈 수 없어요.',
                 'Houses that lose a war of the Great Houses flee to Tupile. Only the Spacing Guild knows the way, so no one can follow them.',
                 '在大家族之间的战争中落败的家族会逃往图皮勒。只有宇宙公会知道路，所以谁也追不上他们。')),
    ])

# ───── 성전(챕터하우스): 베네 게세리트의 숨은 본거지, 사막이 되어 가는 초록 행성 (원작: 이단자·성전) ─────
P['chapterhouse'] = dict(
    name=N('성전 (챕터하우스)', 'Chapterhouse', '圣殿星（总部星）'), icon='🍎', radiusKm=6000, surface=['#b6dca4', '#5b8f55'], glow='#d2eac4', spin=1.2,
    desc=N('이단자와 성전에 나오는 베네 게세리트의 숨은 본거지 행성이에요. 자매회는 모래송어를 풀어 이 초록 행성을 일부러 사막으로 바꿔, 모래벌레가 살 수 있게 만들어요.',
           'The hidden home world of the Bene Gesserit in Heretics and Chapterhouse. The sisterhood releases sandtrout to turn this green planet into desert on purpose, so sandworms can live there.',
           '《异端》《圣殿》中贝尼·杰瑟里特隐秘的大本营星球。姐妹会放出沙鳟，刻意把这颗绿色行星变成沙漠，好让沙虫能在这里生存。'),
    styles={'meadow': {'fill': '#8cc47c', 'opacity': 0.55}, 'desert': {'stroke': '#ecd49a', 'opacity': 0.85}, 'dune': {'stroke': '#d6b87a', 'opacity': 0.6}, 'orchard': {'fill': '#e2574c', 'stroke': '#fff3e6', 'opacity': 0.9}, 'central': {'fill': '#3d3550', 'stroke': '#f0e6ff', 'opacity': 0.9}},
    features=[
        *dots('meadow', 16, 101, 6, 13),
        band('desert', 0, 22, wave=5, waves=3, phase=20, name=N('넓어지는 사막 띠', 'The spreading desert belt', '扩张的沙漠带'),
             desc=N('자매회가 아라키스에서 옮겨 온 모래송어가 물을 가두며 땅을 말려 가요. 해마다 사막 띠가 넓어지고, 마침내 모래벌레가 나타나요.',
                    'Sandtrout brought from Arrakis lock away the water and dry the land. Year by year the desert belt widens, until at last sandworms appear.',
                    '姐妹会从厄拉科斯带来的沙鳟锁住水分，让土地逐渐干涸。沙漠带一年年扩大，最终沙虫出现了。')),
        *[band('dune', lat, 0.8, wave=2, waves=10, phase=lat * 13, drift=0.15) for lat in (-12, -5, 3, 10)],
        C('central', -70, 38, 4.5, name=N('센트럴 (자매회 본부)', 'Central (the Keep)', '中央（姐妹会总部）'),
          desc=N('성전 행성에 있는 베네 게세리트의 본부예요. 대모 다르위 오드라데가 이곳에서 자매회의 앞날을 고민해요.',
                 'The Bene Gesserit headquarters on Chapterhouse, where Mother Superior Darwi Odrade weighs the sisterhood\'s future.',
                 '贝尼·杰瑟里特在圣殿星上的总部，大圣母达尔薇·奥德雷德在这里思考姐妹会的未来。')),
        *[C('orchard', -70 + dx, 38 + dy, 1.2) for dx, dy in ((7, 2), (9, -2), (5, -4), (11, 1), (8, 5))],
        C('orchard', -59, 42, 1.4, name=N('사과 과수원', 'Apple orchards', '苹果园'),
          desc=N('센트럴 둘레에 펼쳐진 과수원이에요. 오드라데는 사막이 다가오는 걸 알면서도 이 과수원을 거닐며 마음을 가다듬어요.',
                 'Orchards spread around Central. Odrade walks among them to calm her mind, even knowing the desert is coming.',
                 '环绕中央总部的果园。奥德雷德明知沙漠正在逼近，仍漫步其间平复心绪。')),
    ])

# ───── 정션: 우주 길드의 행성 (원작: 이단자·성전) ─────
P['junction'] = dict(
    name=N('정션', 'Junction', '交汇星'), icon='🛸', radiusKm=6000, surface=['#7d74b8', '#2e2860'], glow='#9f97d6', spin=1.0,
    desc=honest(N('이단자와 성전에 나오는 우주 길드의 행성이에요. 길드 항해사들과 관계된 곳으로 나오고, 성전에서는 존경받는 어머니들이 이곳을 차지해요.',
                  'A Spacing Guild planet that appears in Heretics and Chapterhouse, tied to the Guild Navigators. In Chapterhouse the Honored Matres take it over.',
                  '《异端》《圣殿》中出现的宇宙公会行星，与公会领航员有关。在《圣殿》中它被尊母们占领。')),
    styles={'deep': {'fill': '#5a5299', 'opacity': 0.55}, 'spice': {'fill': '#ffb35c', 'opacity': 0.45}, 'lane': {'stroke': '#ffd9a0', 'opacity': 0.55}, 'guild': {'fill': '#ff9a3c', 'stroke': '#fff0d6', 'opacity': 0.9}},
    features=[
        *dots('deep', 14, 111, 7, 15),
        *dots('spice', 10, 112, 3, 7),
        *[band('lane', lat, 0.8, wave=8, waves=2, phase=lat * 11, drift=0.6) for lat in (-30, 0, 30)],
        C('guild', 0, 15, 4.5, name=N('우주 길드', 'The Spacing Guild', '宇宙公会'),
          desc=N('스파이스를 먹고 미래의 안전한 길을 내다보는 항해사들이 하이라이너를 몰아요. 우주 길드 없이는 어떤 행성 사이도 오갈 수 없어요.',
                 'Navigators who take spice to foresee safe paths pilot the Heighliners. Without the Spacing Guild, no one could travel between planets.',
                 '服用香料、预见安全航道的领航员驾驶着巨型运输船。没有宇宙公会，任何行星之间都无法往来。')),
    ])

# 이름 있는 지점(원)마다 은은한 빛무리 두 겹 — 작은 점 하나로는 지구본에서 눈에 안 띈다
for p in P.values():
    p['styles']['halo'] = {'fill': '#ffffff', 'opacity': 0.16}
    out = []
    for f in p['features']:
        if f.get('name') and 'circle' in f:
            lon, lat, r = f['circle']
            out += [C('halo', lon, lat, round(r * 2.2, 2)), C('halo', lon, lat, round(r * 1.5, 2))]
        out.append(f)
    p['features'] = out

root = 'datas/world/worlds'
index = []
for pid, p in P.items():
    miss = [f['name']['ko'] for f in p['features'] if f.get('name') and not f.get('desc')]
    assert not miss, f'{pid}: 도감 설명 없는 지형 {miss}'
    os.makedirs(f'{root}/{pid}', exist_ok=True)
    world = {'radiusKm': p['radiusKm'], 'surface': p['surface'], 'glow': p['glow'], 'features': 'features.json', 'styles': p['styles'],
             'spin': p['spin'], 'graticule': False, 'radio': False, 'atmosphere': False, 'traffic': []}
    json.dump(world, open(f'{root}/{pid}/world.json', 'w'), ensure_ascii=False, indent=1)
    json.dump({'features': p['features']}, open(f'{root}/{pid}/features.json', 'w'), ensure_ascii=False)
    index.append({'id': pid, 'name': p['name'], 'icon': p['icon'], 'sectors': [], 'system': 'dune', 'desc': p['desc']})
    print(pid, len(p['features']), 'features', flush=True)
# 색인(worlds.json)에 붙인다: 같은 id 는 갈아끼우고, 없으면 듄 묶음 맨 뒤에. 다른 작업이 같은 파일을 고치고 있을 수 있어 쓰기 직전에 읽는다
ip = 'datas/world/worlds.json'
raw = open(ip).read()
d = json.loads(raw)
mine = {e['id']: e for e in index}
ws = [w for w in d['worlds'] if w['id'] not in mine]
last = max((i for i, w in enumerate(ws) if w.get('system') == 'dune'), default=len(ws) - 1)
d['worlds'] = ws[:last + 1] + index + ws[last + 1:]
open(ip, 'w').write(json.dumps(d, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
print('worlds.json:', len(index), '개 듄 원작 행성 반영')
