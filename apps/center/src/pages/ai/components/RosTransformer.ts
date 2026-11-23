import { addEventListener, elementDefine, onConnectedAfter, onConnectedBodyShadow } from '@dooboostore/simple-web-component';
import { markdownParse } from '@center-src/utils/markdown';

const tagName = 'center-ai-transformer';

type Pattern = 'token' | 'qkv' | 'attention' | 'causal' | 'multihead' | 'kvcache' | 'robot' | 'practice';

const F = '```';

const PATTERNS: Record<Pattern, { label: string; md: string }> = {
  token: { label: '토큰·임베딩', md: `<div class="rs-def">
<div><b>정의</b> 문장을 작은 조각(토큰)으로 나누고, 각 조각에 ID를 붙여 임베딩 벡터로 변환하는 과정.</div>
<div><b>언제</b> Transformer 입력의 첫 단계. 모든 후속 계산의 출발점.</div>
<div><b>예시</b> "빨간 컵을 집어" → [빨간, 컵, 을, 집, 어] → ID → 벡터.</div>
</div>

**토큰화(Tokenization).** 문장을 부분 단어나 기호로 나눕니다. 각 토큰에 고유 ID를 붙입니다. "컵"에 ID 12가 붙었다면 임베딩 행렬 E의 12번 행에서 벡터 [0.2, −0.1]을 꺼냅니다.

**임베딩(Embedding).** 토큰 ID를 숫자 벡터로 바꾸면 모델이 곱셈·덧셈으로 관계를 학습할 수 있습니다. 같은 토큰은 같은 임베딩에서 출발합니다.

**위치 정보(Positional Encoding).** 임베딩만으로는 순서를 알 수 없습니다. 위치 정보를 더하면 "A→B"와 "B→A"를 구별할 수 있습니다. A→B와 B→A는 같은 토큰이라도 다른 의미이기 때문입니다.

> 오른쪽의 두 행은 설명용 임베딩입니다. 여러 차원이 함께 토큰의 특징을 표현합니다.

### 예시: "빨간 컵을 집어" 한 문장이 처리되는 과정

<div class="tok-demo">
  <div class="tok-step">
    <div class="tok-label">① 원문</div>
    <div class="tok-box tok-text">빨간 컵을 집어</div>
  </div>
  <div class="tok-arrow">↓ 토크나이저</div>
  <div class="tok-step">
    <div class="tok-label">② 토큰 (부분 단어·기호)</div>
    <div class="tok-row">
      <span class="tok-chip">빨간</span>
      <span class="tok-chip">컵</span>
      <span class="tok-chip">을</span>
      <span class="tok-chip">집</span>
      <span class="tok-chip">어</span>
    </div>
  </div>
  <div class="tok-arrow">↓ 어휘 사전 (vocab)</div>
  <div class="tok-step">
    <div class="tok-label">③ 토큰 ID</div>
    <div class="tok-row">
      <span class="tok-id">빨간 → 482</span>
      <span class="tok-id">컵 → 12</span>
      <span class="tok-id">을 → 7</span>
      <span class="tok-id">집 → 903</span>
      <span class="tok-id">어 → 3</span>
    </div>
  </div>
  <div class="tok-arrow">↓ 임베딩 행렬 E (ID번 행을 꺼냄)</div>
  <div class="tok-step">
    <div class="tok-label">④ 임베딩 벡터 (예: 4차원)</div>
    <div class="tok-row tok-emb">
      <span class="tok-vec">빨간: [0.3, −0.2, 0.7, 0.1]</span>
      <span class="tok-vec">컵: [0.2, −0.1, 0.5, 0.8]</span>
      <span class="tok-vec">을: [−0.1, 0.4, 0.2, −0.3]</span>
      <span class="tok-vec">집: [0.6, 0.1, −0.4, 0.2]</span>
      <span class="tok-vec">어: [−0.2, 0.3, 0.1, −0.5]</span>
    </div>
  </div>
  <div class="tok-arrow">↓ 위치 정보(Positional Encoding) 추가</div>
  <div class="tok-step">
    <div class="tok-label">⑤ 최종 입력 X (임베딩 + 위치)</div>
    <div class="tok-row tok-emb">
      <span class="tok-vec">빨간: [0.3+0.0, −0.2+0.1, 0.7+0.0, 0.1+0.0]</span>
      <span class="tok-vec">컵: [0.2+0.1, −0.1+0.0, 0.5+0.1, 0.8+0.0]</span>
      <span class="tok-note">…같은 토큰이라도 위치가 다르면 다른 벡터가 됩니다</span>
    </div>
  </div>
</div>

> **핵심:** "빨간"과 "컵"은 각각 다른 임베딩에서 출발하지만, 위치 정보가 더해지면 "빨간 컵"과 "컵 빨간"은 서로 다른 입력이 됩니다. 모델은 이 차이를 학습합니다.

${F}mermaid
flowchart LR
    TEXT["문장"] --> TOK["토크나이저<br/>부분 단어·기호"]
    TOK --> ID["토큰 ID<br/>조각의 번호"]
    ID --> EMB["임베딩 행렬<br/>ID → 벡터"]
    EMB --> PE["위치 정보 추가"]
    PE --> X["입력 행렬 X<br/>T × d_model"]
${F}` },

  qkv: { label: 'Q·K·V', md: `<div class="rs-def">
<div><b>정의</b> 같은 입력 X에서 가중치 행렬 Wq·Wk·Wv를 곱해(=투영) 세 벡터를 만드는 과정. 투영 = 원래 벡터를 다른 각도에서 바라본 것.</div>
<div><b>언제</b> Attention 계산의 준비 단계. 각각 "찾는 것·비교할 것·전달할 것"을 담당.</div>
<div><b>예시</b> X의 한 행 [2,1]에 Wq=[3,−1]을 곱하면 Q=5. 이 5가 "찾는 단서"가 됩니다.</div>
</div>

### "투영(projection)"이란?

벡터 [2, 1]이 있을 때, 가중치 [3, −1]을 곱해 2×3 + 1×(−1) = 5를 만듭니다. 원래 2차원 벡터가 숫자 하나(1차원)로 "투영"된 것입니다. 마치 3D 물체를 2D 사진으로 찍는 것처럼, 고차원 정보를 필요한 방향으로 압축합니다.

Wq, Wk, Wv는 각각 다른 가중치 행렬입니다. 같은 입력 X라도 Wq를 곱하면 "찾는 단서(Q)", Wk를 곱하면 "비교할 특징(K)", Wv를 곱하면 "전달할 내용(V)"이 됩니다. **같은 정보를 세 가지 관점에서 바라보는 것**입니다.

**비유:** "빨간 컵을 집어"에서
- **Q (Query):** "컵"이라는 단어가 "나를 설명해 줄 말을 찾고 싶어"라고 물어보는 것
- **K (Key):** 각 단어가 "나는 이런 특징을 가진 단어야"라고 명함을 내미는 것
- **V (Value):** 각 단어가 "내가 전달할 내용은 이거야"라고 정보를 내놓는 것

"컵"의 Q가 "빨간"의 K와 잘 맞으면(내적이 크면), "빨간"의 V가 컵을 표현하는 데 더 많이 쓰입니다.

W는 학습으로 정한 가중치 행렬입니다. 처음에는 랜덤이고, 훈련하면서 "어떤 투영이 도움이 되는지" 스스로 배웁니다.

### 세 가지 역할 요약

| 투영 | 계산 | 역할 | 쓰이는 단계 |
| --- | --- | --- | --- |
| Query | Q = XWq | 현재 위치가 찾는 특징 | 점수 계산 |
| Key | K = XWk | 비교할 위치의 특징 | 점수 계산 |
| Value | V = XWv | 출력에 전달할 내용 | 가중합 |

### 아래에서 직접 해보세요

Query 토큰을 클릭하면 점수·가중치·출력이 어떻게 계산되는지 단계별로 보입니다. 가중치 합이 항상 1인지 확인하세요.

${F}mermaid
flowchart LR
    X["입력 X<br/>T × d_model"] --> WQ["Wq (학습)"]
    X --> WK["Wk (학습)"]
    X --> WV["Wv (학습)"]
    WQ --> Q["Q · 찾는 단서"]
    WK --> K["K · 비교할 특징"]
    WV --> V["V · 전달할 내용"]
    Q --> SCORE["점수 계산"]
    K --> SCORE
    V --> OUT["가중합"]
${F}` },

  attention: { label: 'Attention 계산', md: `<div class="rs-def">
<div><b>정의</b> Q와 K의 내적으로 유사도 점수를 구하고, softmax로 비율로 바꾼 뒤, V의 가중합으로 출력을 만드는 과정.</div>
<div><b>언제</b> 토큰 사이의 관계를 수치로 계산할 때. Transformer의 핵심.</div>
<div><b>예시</b> q=[1,0], k₁=[1,0], k₂=[0,1] → 내적 [1,0] → softmax [0.67, 0.33] → 출력 ≈ [1.34, 1.32].</div>
</div>

**Attention 공식**

$$\\text{Attention}(Q,K,V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V$$

**단계별 크기 추적**

| 단계 | 계산 | 출력 크기 | 한 행의 의미 |
| --- | --- | --- | --- |
| 점수 | QKᵀ / √d_k | T × T | 모든 Key와 비교 |
| 가중치 | 행별 softmax | T × T | 허용 위치의 합 = 1 |
| 출력 | 가중치 × V | T × d_v | Value의 가중합 |

T는 토큰 수, d_k는 Key의 차원, d_v는 Value의 차원입니다.

**왜 √d_k로 나눌까?** 내적 값이 커지면 softmax가 한 위치에 집중(포화)되어 기울기가 작아집니다. √d_k로 나눠 스케일을 조정합니다.

**왜 softmax로 비율로 바꿀까?** 점수가 큰 위치에 더 큰 비중을 주면서, 한 행의 비중 합을 1로 맞출 수 있습니다.

**손계산 예제:** q = [1, 0], k₁ = [1, 0], k₂ = [0, 1]. 두 내적은 1과 0. 각각 √2로 나누면 0.707과 0. softmax([0.707, 0]) ≈ [0.670, 0.330]. v₁ = [2, 0], v₂ = [0, 4]이므로 출력 = 0.670×[2,0] + 0.330×[0,4] ≈ [1.340, 1.321].

${F}mermaid
flowchart LR
    Q["Q"] --> SCORE["QKᵀ / √d_k<br/>점수 행렬 T×T"]
    K["K"] --> SCORE
    SCORE --> SM["softmax<br/>비율 T×T"]
    SM --> MUL["× V<br/>가중합"]
    V["V"] --> MUL
    MUL --> OUT["출력 T×d_v"]
${F}` },

  causal: { label: 'Causal Mask', md: `<div class="rs-def">
<div><b>정의</b> 미래 토큰을 참고할 비율을 0으로 만드는 마스크. 다음 토큰 생성과 동일 조건에서 학습하기 위해 사용.</div>
<div><b>언제</b> 언어 모델 학습 시. "컵을"까지 읽었을 때 "집어"를 참고하면 안 됩니다.</div>
<div><b>예시</b> 위치 정보는 순서를 담고, 마스크는 참고 범위를 정합니다.</div>
</div>

**세 가지 Attention 방식**

| 방식 | Query | Key·Value | 참고 범위 |
| --- | --- | --- | --- |
| 양방향 self | 입력 토큰 | 같은 입력 | 앞뒤 토큰 |
| Causal self | 생성 중 토큰 | 같은 시퀀스 | 현재와 과거 |
| Cross | 디코더 상태 | 인코더 출력 | 다른 입력의 위치 |

**왜 미래를 가릴까?** 학습할 때는 정답까지 한 문장에 들어 있습니다. 미래 위치를 가려야 실제로 다음 토큰을 생성할 때와 같은 조건에서 연습합니다. "빨간 컵을 집어"에서 "컵을"까지 읽었을 때 "집어"를 참고하면 정답을 미리 보는 셈입니다.

**위치 정보 vs 마스크:** 위치 정보(Positional Encoding)는 토큰의 순서를 담고, 마스크는 참고할 수 있는 범위를 정합니다. 둘은 다른 역할입니다.

${F}mermaid
flowchart LR
    subgraph MASK["Causal Mask"]
        direction TB
        R1["빨간: [1, 0, 0]"]
        R2["컵을: [1, 1, 0]"]
        R3["집어: [1, 1, 1]"]
    end
    SCORE["점수 행렬"] --> MASK
    MASK --> SM["softmax<br/>(가려진 위치 = 0)"]
${F}` },

  multihead: { label: 'Multi-Head + 블록', md: `<div class="rs-def">
<div><b>정의</b> 여러 헤드가 각자 고유한 Q·K·V 투영으로 Attention을 계산하고, 결과를 이어 붙여 선형층에 통과시키는 구조.</div>
<div><b>언제</b> 하나의 관계만으로는 부족할 때. 서로 다른 관계(문법·의미·위치)를 동시에 학습.</div>
<div><b>예시</b> 헤드 1은 "빨간→컵" 관계, 헤드 2는 "컵→집어" 순서 관계를 각자 학습.</div>
</div>

**헤드(head)**는 자기만의 Wq·Wk·Wv로 Attention을 한 번 계산하는 단위입니다. 여러 헤드는 같은 문장에서도 서로 다른 관계를 학습할 수 있습니다.

**블록(Block)**은 이런 계산을 한데 묶은 반복 단위입니다.

**블록 구성 (원 논문 Figure 1)**
- **Multi-Head Attention** — 토큰 사이의 정보 결합. 헤드별 가중합 → concat → 선형층.
- **FFN (Feed-Forward Network)** — 위치별 특징 변환. 같은 FFN을 각 위치에 적용.
- **잔차 연결(Residual Connection)** — 각 하위층의 입력을 출력에 다시 더해 이전 정보를 전달.
- **LayerNorm** — 특징값의 크기를 조절해 학습을 돕습니다.

**왜 잔차 연결인가?** 깊은 네트워크에서 정보가 사라지는 것을 막습니다. 입력을 결과에 다시 더해 이전 정보를 보존합니다.

**원 논문:** Vaswani 외, "Attention Is All You Need" (2017). Figure 1에서 인코더·디코더 구조와 잔차 경로를, Figure 2에서 한 헤드의 계산과 여러 헤드의 결합을 비교하세요.

${F}mermaid
flowchart TB
    IN["입력"] --> MHA["Multi-Head<br/>Attention"]
    IN --> ADD1["잔차 연결<br/>(입력 + 출력)"]
    MHA --> ADD1
    ADD1 --> LN1["LayerNorm"]
    LN1 --> FFN["FFN<br/>(위치별 변환)"]
    LN1 --> ADD2["잔차 연결"]
    FFN --> ADD2
    ADD2 --> LN2["LayerNorm"]
    LN2 --> OUT["출력"]
${F}` },

  kvcache: { label: 'KV Cache', md: `<div class="rs-def">
<div><b>정의</b> 이전 토큰의 Key·Value 계산을 캐시에 저장해 재사용하는 기법. 생성 시 매번 전체를 다시 계산하지 않음.</div>
<div><b>언제</b> 텍스트 생성(디코딩) 시. 토큰 수가 늘어날수록 효과가 커짐.</div>
<div><b>예시</b> 토큰 128개 → 256개일 때 점수 개수 16,384 → 65,536 (T²).</div>
</div>

**입력 전체의 비용.** 길이 T인 입력의 점수 행렬에는 T²개 원소가 있습니다. 토큰 수를 두 배로 늘리면 점수 개수는 네 배가 됩니다.

**KV cache 동작**
- **첫 입력 처리:** 과거 토큰의 K·V를 층별로 저장합니다.
- **다음 토큰 생성:** 새 Q로 기존 K와 비교하고, 새 K·V를 캐시에 추가합니다.

**재사용과 메모리.** KV cache는 이전 위치의 Key와 Value 계산을 재사용합니다. 새 토큰이 참고할 과거 위치와 캐시 메모리는 계속 늘어납니다.

> 토큰 128개 → 256개일 때 점수 개수는 16,384개 → 65,536개 (한 헤드가 전체 입력을 한 번에 비교하는 경우).

${F}mermaid
flowchart LR
    subgraph FIRST["첫 입력"]
        K1["K·V 계산"] --> CACHE["캐시 저장<br/>(층별)"]
    end
    subgraph GEN["다음 토큰 생성"]
        NEWQ["새 Q"] --> CMP["기존 K와 비교"]
        CMP --> NEWKV["새 K·V 추가"]
        NEWKV --> CACHE
    end
    CACHE --> CMP
${F}` },

  robot: { label: '로봇 정책 (RT-1)', md: `<div class="rs-def">
<div><b>정의</b> Transformer를 로봇 정책에 적용 — 카메라 영상·언어 지시를 입력으로 받아 로봇 행동(팔·베이스)을 출력.</div>
<div><b>언제</b> VLA(Vision-Language-Action) 모델 설계 시. RT-1이 대표 사례.</div>
<div><b>예시</b> "빨간 컵을 집어" → 영상 특징 + 언어 임베딩 → 행동 토큰 출력.</div>
</div>

**RT-1 (Brohan 외, 2022):** 여러 작업을 수행한 실제 로봇 데이터로 학습. 데이터 양·다양성·모델 크기를 바꾸며 새로운 조건에서도 작업 수행 여부를 평가.

**RT-1 구조 (Figure 3)**
1. **지시가 영상 특징 추출에 관여** — 언어 지시를 임베딩한 뒤 FiLM으로 카메라 영상에서 추출하는 특징을 조절.
2. **필요한 토큰을 추출** — TokenLearner가 시각·언어 특징을 적은 수의 토큰으로 압축.
3. **행동을 예측** — Transformer가 시간 순서로 묶인 관측을 받아 로봇 팔과 이동 베이스의 행동 토큰을 출력.

**정책 읽기 순서**
- 각 입력이 어느 인코더를 통과하는지 추적하세요.
- 인코더 출력의 차원과 정책이 받는 차원을 대조하세요.
- 특정 헤드가 '빨간색'이나 '순서'를 담당한다는 결론에는 가중치 관찰 외에도 입력을 바꾸어 비교하는 검증이 필요합니다.

${F}mermaid
flowchart LR
    IMG["카메라 영상"] --> VIS["시각 인코더"]
    LANG["언어 지시"] --> LEMB["언어 임베딩"]
    LEMB --> FILM["FiLM<br/>영상 특징 조절"]
    VIS --> FILM
    FILM --> TL["TokenLearner<br/>토큰 압축"]
    STATE["로봇 상태"] --> TL
    TL --> TR["Transformer<br/>시간 순서 관측"]
    TR --> ACT["행동 토큰<br/>팔·베이스"]
${F}` },

  practice: { label: '실습', md: `<div class="rs-def">
<div><b>정의</b> 손계산과 Python으로 Attention 가중치·출력을 직접 확인하는 실습.</div>
<div><b>언제</b> 개념 이해 후 직접 계산해 보기.</div>
<div><b>예시</b> Query 교체, Key 차단, 3토큰 causal Attention.</div>
</div>

**실습 ① Query와 마스크 바꿔 보기**

손계산 예제의 두 Key와 Value를 그대로 사용합니다 (q=[1,0], k₁=[1,0], k₂=[0,1], v₁=[2,0], v₂=[0,4], d_k=2).

| 조건 | 예상 결과 |
| --- | --- |
| 기본 Query q=[1,0] | 가중치 ≈ [0.670, 0.330], 출력 ≈ [1.34, 1.32] |
| Query 교체 q=[0,1] | 둘째 Value의 가중치 ≈ 0.670 |
| 둘째 Key 차단 (가중치 [1,0]) | 출력 = [2, 0] (첫째 Value만 남음) |

모든 조건에서 가중치 합이 1인지 확인하세요.

**실습 ② 세 토큰의 causal Attention**

입력: Q = K = [[1,0],[0,1],[1,1]], V = [[1,0],[0,2],[3,3]], d_k = 2.

| Query | 허용 Key | 예상 출력 |
| --- | --- | --- |
| 첫째 | Key 1만 | [1, 0] |
| 둘째 | Key 1, 2 | 계산 필요 |
| 셋째 | 모든 Key | 계산 필요 |

첫 토큰은 자기 자신만 참고하므로 출력이 [1, 0]입니다. 마스크를 풀고 첫 출력에 미래 Value가 섞이는지 비교하세요.

**미니 퀴즈**
- q=[1,0], 내적 점수=[1,0], d_k=2. 가중치 ≈ [0.670, 0.330], V=[2,0]과 [0,4].
- 가중치의 합이 1인 이유를 softmax 식으로 설명하세요.
- 둘째 위치를 가리기 전후의 출력 좌표를 비교하세요.

> 정답과 풀이는 발표자 노트에서 확인하세요. 질문할 때는 사용한 입력값과 막힌 계산 단계를 함께 제시하세요.

${F}mermaid
flowchart LR
    Q["Q"] --> SCORE["점수 계산"]
    K["K"] --> SCORE
    SCORE --> MASK["causal mask<br/>미래 = 0"]
    MASK --> SM["softmax"]
    SM --> MUL["× V"]
    V["V"] --> MUL
    MUL --> OUT["출력"]
${F}` },
};

const MD = `
## Transformer와 Attention — LLM · VLM · VLA의 기초

### 이 페이지를 처음 보는 분을 위해

Transformer는 **문장을 숫자로 바꾸고, 숫자들 사이의 관계를 계산하는 모델**입니다. 핵심은 **Attention(주의)**: "이 단어를 이해하려면 문장의 어느 부분을 봐야 하는가?"를 수치로 계산합니다.

**전체 흐름 (한 문장이 처리되는 순서):**
1. **토큰화** — 문장을 조각으로 나눔 ("빨간 컵을 집어" → [빨간, 컵, 을, 집, 어])
2. **임베딩** — 각 조각을 숫자 벡터로 변환
3. **위치 정보 추가** — 순서를 구별할 수 있게 함
4. **Q·K·V 투영** — 같은 입력을 세 가지 관점(찾는 것·비교할 것·전달할 것)으로 변환
5. **Attention 계산** — Q와 K로 점수 → softmax로 비율 → V의 가중합으로 출력
6. **Causal Mask** — 미래 토큰을 가려 다음 토큰 예측과 동일 조건에서 학습
7. **Multi-Head + 블록** — 여러 관계를 동시에 학습, FFN으로 특징 가공, 잔차+정규화
8. **KV Cache** — 생성 시 이전 계산을 재사용해 속도 향상

각 탭을 눌러 개념별로 학습하세요. Q·K·V 탭에는 직접 조작해 볼 수 있는 인터랙티브 데모가 있습니다.

- **토큰화 → 임베딩 → 위치 정보**로 입력을 만든다.
- **Q·K·V** 세 투영으로 토큰 사이 관계를 수치로 계산한다.
- **Attention = softmax(QKᵀ/√d_k) V** — 점수·비율·가중합.
- **Causal mask**로 미래를 가려 다음 토큰 생성과 동일 조건에서 학습.
- **Multi-Head + FFN + 잔차 + LayerNorm**이 하나의 블록. 여러 블록을 쌓는다.
- **KV cache**로 생성 시 이전 계산을 재사용한다.
- **RT-1**은 이 구조를 로봇 정책에 적용한 사례 (FiLM + TokenLearner + Transformer).
`;

export default (w: Window) => {
  const existing = w.customElements.get(tagName);
  if (existing) return tagName;

  @elementDefine(tagName, { window: w })
  class RosTransformer extends w.HTMLElement {
    private pattern: Pattern = 'token';
    private selectedQuery: number = 0;  // index of selected query token

    // Interactive QKV demo data
    private readonly qkvTokens = ['빨간', '컵', '을'];
    private readonly qkvK = [[1, 0], [0, 1], [1, 1]];  // Key vectors
    private readonly qkvV = [[1, 0], [0, 2], [3, 3]];  // Value vectors
    private readonly qkvQ = [[1, 0], [0, 1], [1, 1]];  // Query vectors (same as K for self-attention)

    private computeAttention(qIdx: number) {
      const q = this.qkvQ[qIdx];
      const dk = 2;
      const scores = this.qkvK.map(k => (q[0]*k[0] + q[1]*k[1]) / Math.sqrt(dk));
      const maxScore = Math.max(...scores);
      const exps = scores.map(s => Math.exp(s - maxScore));
      const sumExp = exps.reduce((a, b) => a + b, 0);
      const weights = exps.map(e => e / sumExp);
      const output = [0, 0];
      weights.forEach((w, i) => {
        output[0] += w * this.qkvV[i][0];
        output[1] += w * this.qkvV[i][1];
      });
      return { scores, weights, output };
    }

    private renderInteractive() {
      const el = this.shadowRoot?.querySelector('#rs-interactive') as HTMLElement;
      if (!el) return;
      if (this.pattern !== 'qkv') { el.innerHTML = ''; return; }

      const { scores, weights, output } = this.computeAttention(this.selectedQuery);
      const maxW = Math.max(...weights);

      el.innerHTML = `
        <div class="qkv-demo">
          <div class="qkv-title">🎯 인터랙티브: Query를 선택하면 Attention이 어떻게 계산되는지 봅니다</div>
          <div class="qkv-section">
            <div class="qkv-label">① Query 선택 (클릭)</div>
            <div class="qkv-tokens">
              ${this.qkvTokens.map((t, i) => `
                <button class="qkv-tok ${i === this.selectedQuery ? 'selected' : ''}" data-q="${i}">
                  ${t}<br/><span class="qkv-vec">Q=[${this.qkvQ[i].join(',')}]</span>
                </button>
              `).join('')}
            </div>
          </div>
          <div class="qkv-section">
            <div class="qkv-label">② 점수 계산: Q · K / √d_k (d_k=2)</div>
            <div class="qkv-scores">
              ${this.qkvTokens.map((t, i) => `
                <div class="qkv-score-row">
                  <span class="qkv-klabel">${t} K=[${this.qkvK[i].join(',')}]</span>
                  <span class="qkv-score">${scores[i].toFixed(3)}</span>
                  <div class="qkv-bar-bg"><div class="qkv-bar" style="width:${Math.max(0, (scores[i]+1)/3*100)}%"></div></div>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="qkv-section">
            <div class="qkv-label">③ Softmax → 가중치 (합 = 1)</div>
            <div class="qkv-weights">
              ${this.qkvTokens.map((t, i) => `
                <div class="qkv-w-row">
                  <span class="qkv-wlabel">${t}</span>
                  <div class="qkv-wbar-bg"><div class="qkv-wbar" style="width:${(weights[i]*100).toFixed(1)}%"></div></div>
                  <span class="qkv-wval">${(weights[i]*100).toFixed(1)}%</span>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="qkv-section">
            <div class="qkv-label">④ 출력 = 가중치 × V (가중합)</div>
            <div class="qkv-output">
              ${this.qkvTokens.map((t, i) => `
                <div class="qkv-v-row">
                  <span class="qkv-vlabel">${t} V=[${this.qkvV[i].join(',')}]</span>
                  <span class="qkv-vweight">× ${(weights[i]*100).toFixed(1)}%</span>
                </div>
              `).join('')}
              <div class="qkv-result">출력 = [${output[0].toFixed(3)}, ${output[1].toFixed(3)}]</div>
            </div>
          </div>
          <div class="qkv-hint">Query를 바꾸면 점수·가중치·출력이 모두 바뀝니다. 가중치 합이 항상 1인지 확인하세요.</div>
        </div>
        <div class="qkv-section">
          <div class="qkv-label">⑤ 벡터 공간에서 보기 — Q와 K의 각도가 작을수록 내적(점수)이 큽니다</div>
          <canvas id="qkv-canvas" width="320" height="320"></canvas>
          <div class="qkv-legend">
            <span class="qkv-leg qkv-leg-q">Q (Query)</span>
            <span class="qkv-leg qkv-leg-k">K (Key)</span>
            <span class="qkv-leg qkv-leg-v">V (Value)</span>
          </div>
        </div>
      `;
      requestAnimationFrame(() => this.drawVectorSpace());
    }
    private drawVectorSpace() {
      const canvas = this.shadowRoot?.querySelector('#qkv-canvas') as HTMLCanvasElement;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const W = canvas.width, H = canvas.height;
      const cx = W / 2, cy = H / 2;
      const scale = 60;
      ctx.clearRect(0, 0, W, H);

      // Background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      // Grid
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * scale, 0); ctx.lineTo(cx + i * scale, H);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, cy + i * scale); ctx.lineTo(W, cy + i * scale);
        ctx.stroke();
      }

      // Axes
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, cy); ctx.lineTo(W, cy);
      ctx.moveTo(cx, 0); ctx.lineTo(cx, H);
      ctx.stroke();

      // Axis labels
      ctx.fillStyle = '#64748b';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('x', W - 12, cy - 6);
      ctx.fillText('y', cx + 6, 12);

      const qIdx = this.selectedQuery;
      const q = this.qkvQ[qIdx];
      const k = this.qkvK[qIdx];  // show the matching K
      const v = this.qkvV[qIdx];

      // Draw all K vectors (light)
      this.qkvK.forEach((kv, i) => {
        if (i === qIdx) return;
        this.drawArrow(ctx, cx, cy, kv[0]*scale, -kv[1]*scale, '#93c5fd', 1.5, 0.5);
        ctx.fillStyle = '#93c5fd';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('K' + (i+1), cx + kv[0]*scale + 4, cy - kv[1]*scale - 4);
      });

      // Draw selected K vector
      this.drawArrow(ctx, cx, cy, k[0]*scale, -k[1]*scale, '#3b82c4', 3, 1);
      ctx.fillStyle = '#3b82c4';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('K (Key)', cx + k[0]*scale + 4, cy - k[1]*scale - 6);

      // Draw Q vector
      this.drawArrow(ctx, cx, cy, q[0]*scale, -q[1]*scale, '#e65100', 3, 1);
      ctx.fillStyle = '#e65100';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Q (Query)', cx + q[0]*scale + 4, cy - q[1]*scale + 14);

      // Draw V vector (dashed, scaled down)
      const vScale = 0.4;
      this.drawArrow(ctx, cx, cy, v[0]*scale*vScale, -v[1]*scale*vScale, '#16a34a', 2, 0.7, true);
      ctx.fillStyle = '#16a34a';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('V (Value)', cx + v[0]*scale*vScale + 4, cy - v[1]*scale*vScale - 4);

      // Dot product annotation
      const dot = q[0]*k[0] + q[1]*k[1];
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Q·K = ' + dot.toFixed(2), cx, H - 8);
    }

    private drawArrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, dx: number, dy: number, color: string, width: number, alpha: number, dashed: boolean = false) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + dx, y0 + dy);
      ctx.stroke();
      ctx.setLineDash([]);
      // Arrowhead
      const angle = Math.atan2(dy, dx);
      const headLen = 8;
      ctx.beginPath();
      ctx.moveTo(x0 + dx, y0 + dy);
      ctx.lineTo(x0 + dx - headLen * Math.cos(angle - Math.PI / 6), y0 + dy - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x0 + dx - headLen * Math.cos(angle + Math.PI / 6), y0 + dy - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    private get fixedPattern(): Pattern | null {
      const p = (this.getAttribute?.('pattern') ?? '') as string;
      return (Object.keys(PATTERNS) as Pattern[]).includes(p as Pattern) ? (p as Pattern) : null;
    }

    private refresh() {
      const fixed = this.fixedPattern;
      if (fixed) this.pattern = fixed;
      this.shadowRoot?.querySelectorAll('.rs-pat').forEach(el =>
        (el as HTMLElement).classList.toggle('active', (el as HTMLElement).dataset.pat === this.pattern));
      const el = this.shadowRoot?.querySelector('#rs-pat') as HTMLElement;
      if (el) markdownParse(el, PATTERNS[this.pattern].md);
      this.renderInteractive();
      requestAnimationFrame(() => this.drawVectorSpace());
    }

    @addEventListener('.rs-pat', 'click', { delegate: true })
    onPat(e: Event) {
      const btn = (e.target as HTMLElement).closest('.rs-pat') as HTMLElement;
      if (!btn) return;
      this.pattern = btn.dataset.pat as Pattern;
      this.refresh();
    }

    @addEventListener('.qkv-tok', 'click', { delegate: true })
    onQkvTok(e: Event) {
      const btn = (e.target as HTMLElement).closest('.qkv-tok') as HTMLElement;
      if (!btn) return;
      this.selectedQuery = Number(btn.dataset.q);
      this.renderInteractive();
    }

    @onConnectedAfter
    onReady() {
      this.refresh();
      markdownParse(this.shadowRoot?.querySelector('#rs-md') as HTMLElement, MD);
      this.renderInteractive();
    }

    @onConnectedBodyShadow
    render() {
      const fixed = this.fixedPattern;
      const nav = fixed ? '' : `
        <div class="rs-intro">
          <b>Transformer = Attention</b>이 핵심입니다. 토큰화 → Q·K·V → Attention → Multi-Head → 블록 → KV cache → 로봇 정책. 개념별로 눌러보세요.
        </div>
        <div class="rs-pats">
          ${(Object.keys(PATTERNS) as Pattern[]).map(k => `<button class="rs-pat" data-pat="${k}">${PATTERNS[k].label}</button>`).join('')}
        </div>`;
      return `
        <style>
          :host { display:block; }
          .rs-intro { font-size:13px; line-height:1.7; color:#334155; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px; margin-bottom:14px; }
          .rs-intro b { color:#22314e; }
          .rs-pats { display:flex; gap:6px; flex-wrap:wrap; justify-content:center; margin-top:10px; }
          .rs-pat { padding:6px 12px; border-radius:16px; border:1.5px solid #bae6fd; background:#f0f9ff; color:#22314e; font-size:12px; font-weight:700; cursor:pointer; }
          .rs-pat.active { background:linear-gradient(135deg,#22314e,#7dd3fc); color:#fff; border-color:transparent; }
          .rs-patdetail { background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; margin-top:8px; font-size:12.5px; color:#334155; line-height:1.7; }
          .rs-def { font-size:12.5px; line-height:1.8; color:#1e293b; background:#f0fdf4; border:1px solid #86efac; border-radius:10px; padding:10px 14px; margin-bottom:10px; }
          .rs-def b { color:#14532d; display:inline-block; min-width:36px; }
          .md { font-size:13px; color:#334155; line-height:1.7; margin-top:12px; border-top:1px solid #f1f5f9; padding-top:10px; }
          .md table { width:100%; border-collapse:collapse; font-size:12px; margin-top:8px; }
          .md th, .md td { border:1px solid #e2e8f0; padding:6px 8px; text-align:left; }
          .md th { background:#f0fdf4; color:#14532d; }
          .rs-patdetail table { width:100%; border-collapse:collapse; font-size:12px; margin-top:8px; }
          .rs-patdetail th, .rs-patdetail td { border:1px solid #e2e8f0; padding:6px 8px; text-align:left; }
          .rs-patdetail th { background:#f0fdf4; color:#14532d; }
          .md h2 { font-size:14px; font-weight:800; color:#1e293b; margin:0 0 6px; }
          .md code { background:#f1f5f9; border-radius:4px; padding:1px 5px; font-size:12px; }
          .md pre { background:#0f172a; color:#e2e8f0; border-radius:8px; padding:10px 12px; overflow-x:auto; font-size:12px; line-height:1.55; }
          .md pre code { background:none; padding:0; color:inherit; }
          .tok-demo { margin:12px 0; display:flex; flex-direction:column; gap:4px; }
          .tok-step { background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 12px; }
          .tok-label { font-size:11.5px; font-weight:800; color:#14532d; margin-bottom:4px; }
          .tok-box { font-size:15px; font-weight:700; color:#1e293b; text-align:center; padding:4px; }
          .tok-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
          .tok-chip { background:#dcfce7; color:#166534; border:1px solid #86efac; border-radius:6px; padding:3px 10px; font-size:13px; font-weight:700; }
          .tok-id { background:#dbeafe; color:#1e40af; border:1px solid #93c5fd; border-radius:6px; padding:3px 10px; font-size:12px; font-family:monospace; font-weight:700; }
          .tok-vec { background:#fef3c7; color:#92400e; border:1px solid #fcd34d; border-radius:6px; padding:3px 10px; font-size:11.5px; font-family:monospace; }
          .tok-note { font-size:11px; color:#64748b; font-style:italic; margin-top:4px; width:100%; }
          .tok-arrow { text-align:center; font-size:12px; color:#64748b; padding:2px 0; }
          .qkv-demo { margin:12px 0; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px; }
          .qkv-title { font-size:13px; font-weight:800; color:#1e293b; margin-bottom:10px; }
          .qkv-section { margin-bottom:12px; }
          .qkv-label { font-size:11.5px; font-weight:800; color:#14532d; margin-bottom:4px; }
          .qkv-tokens { display:flex; gap:8px; flex-wrap:wrap; }
          .qkv-tok { background:#fff; border:2px solid #e2e8f0; border-radius:8px; padding:6px 12px; cursor:pointer; font-size:13px; font-weight:700; color:#334155; transition:all .15s; text-align:center; line-height:1.4; }
          .qkv-tok:hover { border-color:#3b82c4; background:#eff6ff; }
          .qkv-tok.selected { border-color:#22314e; background:#22314e; color:#fff; }
          .qkv-vec { font-size:10px; font-family:monospace; opacity:0.8; }
          .qkv-scores, .qkv-weights, .qkv-output { display:flex; flex-direction:column; gap:4px; }
          .qkv-score-row, .qkv-w-row, .qkv-v-row { display:flex; align-items:center; gap:8px; font-size:12px; }
          .qkv-klabel, .qkv-wlabel, .qkv-vlabel { min-width:140px; font-family:monospace; font-size:11.5px; }
          .qkv-score { font-family:monospace; font-weight:700; min-width:50px; text-align:right; }
          .qkv-bar-bg, .qkv-wbar-bg { flex:1; height:14px; background:#e2e8f0; border-radius:7px; overflow:hidden; }
          .qkv-bar { height:100%; background:#3b82c4; border-radius:7px; transition:width .2s; }
          .qkv-wbar { height:100%; background:#16a34a; border-radius:7px; transition:width .2s; }
          .qkv-wval { font-family:monospace; font-weight:700; min-width:50px; text-align:right; }
          .qkv-v-row { color:#475569; }
          .qkv-vweight { font-family:monospace; color:#16a34a; font-weight:700; }
          .qkv-result { margin-top:8px; font-size:14px; font-weight:800; color:#1e293b; background:#dcfce7; border-radius:6px; padding:6px 12px; text-align:center; }
          .qkv-hint { font-size:11px; color:#64748b; font-style:italic; margin-top:8px; }
          #qkv-canvas { display:block; margin:8px auto; border-radius:8px; border:1px solid #e2e8f0; background:#f8fafc; }
          .qkv-legend { display:flex; gap:12px; justify-content:center; margin-top:6px; font-size:11.5px; font-weight:700; }
          .qkv-leg { padding:2px 10px; border-radius:10px; }
          .qkv-leg-q { background:#fff3e0; color:#e65100; border:1px solid #fdba74; }
          .qkv-leg-k { background:#eff6ff; color:#1e40af; border:1px solid #93c5fd; }
          .qkv-leg-v { background:#f0fdf4; color:#16a34a; border:1px solid #86efac; }
        </style>
        ${nav}
        <div class="rs-patdetail" id="rs-pat"></div>
        <div id="rs-interactive"></div>
        <div class="md" id="rs-md"></div>
      `;
    }
  }

  return tagName;
};