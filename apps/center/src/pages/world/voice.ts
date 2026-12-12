// 🔊 개체 소리: 녹음 파일 없이 Web Audio API 로 그 자리에서 만든다. entities.json 의 voice 는 '만드는 재료'만 적는다.
//   voice = 겹(layer) 여럿을 동시에 튼다.
//   - 음 겹 { wave, notes, vibrato?, gain? }
//       wave: sine(맑음) · triangle(부드러움) · square(전자음) · sawtooth(거칢)
//       notes: [[음, 초]...] — 음은 'A4' · 'C#5' · 'Bb3' 또는 숫자(Hz). 'C4+E4+G4' 는 화음, '-' 는 쉼표, 'C4>G5' 는 미끄러지기(삐융)
//       vibrato: [빠르기 Hz, 깊이 cent]
//   - 잡음 겹 { noise, dur, filter?, q?, wobble?, gain? }
//       noise: white(쉬익) · brown(웅·파도·엔진). filter: 저역통과 Hz (작을수록 둔하게). wobble: [빠르기 Hz, 깊이 0~1] 크기 출렁임(헬기·파도)
//   - 말 겹 { speech, pitch, size?, rate?, breath?, lilt?, gain? } — 뜻 없는 옹알이를 사람 목소리처럼 (동물의 숲 말투)
//       speech: 음절을 '-' 나 띄어쓰기로: 'a-ba-mi-yo?' · 모음 a e i o u (ə 는 'eo'), 자음 b d g m n l r h p t k s ʃ(sh) w y
//               끝에 ? 는 올려 묻기, ! 는 힘주기, ~ 는 길게 끌며 내리기, , 는 잠깐 쉬기
//       pitch: 목소리 높이(Hz 또는 'A3') — 남자 어른 ~110 · 여자 어른 ~210 · 아이 ~290
//       size: 목(성도) 크기 — 1 남자 어른 · 1.15 여자 · 1.3 아이 · 0.9 덩치 큰 사람 (모음 울림이 높아진다)
//       rate: 1초에 음절 수 (기본 7) · breath: 숨소리 섞기 0~1 (할머니·속삭임) · lilt: 말 높낮이 폭 0~1 (기본 0.35)
//   끝은 늘 부드럽게 줄여 끝낸다 (힐링: 크지 않게, 딱 끊기지 않게)
import type { Win } from './entity';

export type ToneLayer = { wave?: OscillatorType; notes: [string | number, number][]; vibrato?: [number, number]; gain?: number };
export type NoiseLayer = { noise: 'white' | 'brown'; dur: number; filter?: number; q?: number; wobble?: [number, number]; gain?: number };
export type SpeechLayer = { speech: string; pitch: string | number; size?: number; rate?: number; breath?: number; lilt?: number; gain?: number };
export type Voice = (ToneLayer | NoiseLayer | SpeechLayer)[];

// 모음 울림(포먼트, 남자 어른 기준 Hz): 목이 작을수록(size↑) 높아진다
const VOWEL: Record<string, [number, number, number]> = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [300, 2250, 3000], o: [570, 840, 2410], u: [320, 900, 2240], eo: [600, 1000, 2450] };
type Syl = { c: string; v: string; mark: string };
// 'a-ba-mi-yo?' → [{c:'',v:'a'},{c:'b',v:'a'}...]
const syllables = (text: string): Syl[] =>
  text
    .toLowerCase()
    .split(/[-\s]+/)
    .filter(Boolean)
    .map((w) => {
      const m = /^(sh|[bdgmnlrhptksʃwy]?)(eo|[aeiou])([?!~,]*)$/.exec(w);
      return m ? { c: m[1] === 'sh' ? 'ʃ' : m[1], v: m[2], mark: m[3] } : { c: '', v: 'eo', mark: '' };
    });

const SEMI: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
// 'A4' → 440 Hz. 숫자는 그대로
export const hz = (n: string | number): number => {
  if (typeof n === 'number') return n;
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(n.trim());
  if (!m) return NaN;
  const semi = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12;
  return 440 * Math.pow(2, semi / 12);
};

// 소리 길이 (초): 가장 긴 겹
const sylDur = (l: SpeechLayer, s: Syl) => (1 / (l.rate ?? 7)) * (s.mark.includes('~') ? 2 : s.mark.includes(',') ? 1.6 : 1);
export const voiceDur = (v: Voice) =>
  Math.max(0, ...v.map((l) => ('noise' in l ? l.dur : 'speech' in l ? syllables(l.speech).reduce((s, x) => s + sylDur(l, x), 0) + 0.12 : l.notes.reduce((s, [, d]) => s + d, 0))));

let ctx: AudioContext | undefined;
// 지금 나는 소리 (다시 누르면 멈춤)
let playing: { stop: () => void } | undefined;

// 재생: 분석기(음파 그리기용)와 멈추기를 돌려준다
export function playVoice(w: Win, v: Voice): { analyser: AnalyserNode; dur: number; stop: () => void } | undefined {
  const AC = (w as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (w as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return undefined;
  ctx ??= new AC();
  void ctx.resume(); // 모바일: 누른 순간에만 소리를 낼 수 있다
  playing?.stop();
  const c = ctx;
  const t0 = c.currentTime + 0.03;
  const dur = voiceDur(v);
  const master = c.createGain();
  master.gain.value = 0.22;
  const soft = c.createBiquadFilter(); // 귀를 찌르는 높은 소리를 살짝 깎는다
  soft.type = 'lowpass';
  soft.frequency.value = 5200;
  const analyser = c.createAnalyser();
  analyser.fftSize = 256;
  master.connect(soft).connect(analyser).connect(c.destination);
  const nodes: AudioScheduledSourceNode[] = [];

  for (const layer of v) {
    const g = c.createGain();
    g.gain.value = layer.gain ?? 1;
    g.connect(master);
    if ('speech' in layer) {
      nodes.push(...speak(c, layer, t0, g));
      continue;
    }
    if ('noise' in layer) {
      const len = Math.ceil(layer.dur * c.sampleRate);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const r = Math.random() * 2 - 1;
        d[i] = layer.noise === 'brown' ? (last = (last + 0.02 * r) / 1.02) * 3.5 : r * 0.5;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = layer.filter ?? 1200;
      f.Q.value = layer.q ?? 0.7;
      const env = c.createGain();
      env.gain.setValueAtTime(0, t0);
      env.gain.linearRampToValueAtTime(1, t0 + Math.min(0.25, layer.dur / 4));
      env.gain.setValueAtTime(1, t0 + layer.dur * 0.6);
      env.gain.linearRampToValueAtTime(0, t0 + layer.dur);
      src.connect(f).connect(env).connect(g);
      if (layer.wobble) {
        const lfo = c.createOscillator();
        const depth = c.createGain();
        lfo.frequency.value = layer.wobble[0];
        depth.gain.value = layer.wobble[1] / 2;
        const base = c.createGain();
        base.gain.value = 1 - layer.wobble[1] / 2;
        env.disconnect();
        env.connect(base).connect(g);
        lfo.connect(depth).connect(base.gain);
        lfo.start(t0);
        lfo.stop(t0 + layer.dur);
        nodes.push(lfo);
      }
      src.start(t0);
      src.stop(t0 + layer.dur);
      nodes.push(src);
      continue;
    }
    let t = t0;
    for (const [note, d] of layer.notes) {
      if (note !== '-') {
        // 화음은 '+' 로, 미끄러지기는 '>' 로
        const voices = String(note).split('+');
        for (const one of voices) {
          const [a, b] = String(one).split('>');
          const f0 = hz(isFinite(Number(a)) ? Number(a) : a), f1 = b != null ? hz(isFinite(Number(b)) ? Number(b) : b) : f0;
          if (!isFinite(f0)) continue;
          const o = c.createOscillator();
          o.type = layer.wave ?? 'triangle';
          o.frequency.setValueAtTime(f0, t);
          if (f1 !== f0 && isFinite(f1)) o.frequency.exponentialRampToValueAtTime(f1, t + d);
          if (layer.vibrato) {
            const lfo = c.createOscillator();
            const depth = c.createGain();
            lfo.frequency.value = layer.vibrato[0];
            depth.gain.value = layer.vibrato[1];
            lfo.connect(depth).connect(o.detune);
            lfo.start(t);
            lfo.stop(t + d + 0.05);
            nodes.push(lfo);
          }
          // 음 하나의 모양: 살짝 들어와서 부드럽게 사라진다. 화음은 음마다 작게
          const env = c.createGain();
          const peak = 1 / Math.sqrt(voices.length);
          env.gain.setValueAtTime(0, t);
          env.gain.linearRampToValueAtTime(peak, t + Math.min(0.03, d / 3));
          env.gain.setValueAtTime(peak, t + d * 0.55);
          env.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(env).connect(g);
          o.start(t);
          o.stop(t + d + 0.02);
          nodes.push(o);
        }
      }
      t += d;
    }
  }
  const stop = () => {
    nodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        /* 이미 끝남 */
      }
    });
    master.disconnect();
    if (playing?.stop === stop) playing = undefined;
  };
  playing = { stop };
  w.setTimeout(() => playing?.stop === stop && stop(), (dur + 0.3) * 1000);
  return { analyser, dur, stop };
}

export const stopVoice = () => playing?.stop();

// 말 겹: 성대(톱니파 + 숨소리) → 모음 울림 세 개(대역 필터) → 음절마다 크기. 자음은 짧은 잡음·코울림·입술 닫힘으로
function speak(c: AudioContext, l: SpeechLayer, t0: number, out: GainNode): AudioScheduledSourceNode[] {
  const syl = syllables(l.speech);
  const f0 = hz(typeof l.pitch === 'number' ? l.pitch : isFinite(Number(l.pitch)) ? Number(l.pitch) : l.pitch) || 180;
  const size = l.size ?? 1, lilt = l.lilt ?? 0.35, breath = l.breath ?? 0.08;
  const total = syl.reduce((s, x) => s + sylDur(l, x), 0);
  const end = t0 + total + 0.12;
  const nodes: AudioScheduledSourceNode[] = [];
  // 성대: 톱니파(배음이 많아 모음이 잘 만들어진다) + 아주 작은 떨림
  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  const vib = c.createOscillator(), vibD = c.createGain();
  vib.frequency.value = 5.2;
  vibD.gain.value = 12; // cent
  vib.connect(vibD).connect(osc.detune);
  // 숨소리: 흰 잡음
  const nb = c.createBuffer(1, Math.ceil((total + 0.2) * c.sampleRate), c.sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const noise = c.createBufferSource();
  noise.buffer = nb;
  const voiced = c.createGain(), airy = c.createGain(), burst = c.createGain();
  voiced.gain.value = 0;
  airy.gain.value = 0;
  burst.gain.value = 0;
  osc.connect(voiced);
  noise.connect(airy);
  // 모음 울림 세 개 (병렬 대역 필터) — 목소리 몸통
  const vt = c.createBiquadFilter(); // 성대 소리는 높을수록 약해서 높은 울림(2·3번)이 묻힌다 — 높은 쪽을 올려 둔다 (모음 '이'가 '우'처럼 들리지 않게)
  vt.type = 'highshelf';
  vt.frequency.value = 1100;
  vt.gain.value = 14;
  voiced.connect(vt);
  airy.connect(vt);
  const fs = [0, 1, 2].map((k) => {
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = [6, 9, 11][k];
    const gk = c.createGain();
    gk.gain.value = [1, 0.7, 0.35][k] * 1.3;
    vt.connect(f).connect(gk).connect(out);
    return f;
  });
  // 자음 잡음 (ㅅ·ㅍ·ㅌ·ㅋ): 높은 대역만
  const hiss = c.createBiquadFilter();
  hiss.type = 'bandpass';
  hiss.Q.value = 1.2;
  noise.connect(burst).connect(hiss).connect(out);

  let t = t0;
  syl.forEach((s, i) => {
    const d = sylDur(l, s);
    const last = i === syl.length - 1;
    const x = syl.length > 1 ? i / (syl.length - 1) : 0;
    // 말 높낮이: 문장 전체가 살짝 내려가며(평서) 음절마다 출렁 — 끝 ? 은 올리고 ~ 는 끌며 내리기, ! 는 위로
    let p = f0 * (1 + lilt * 0.35 * Math.sin(i * 2.1 + f0 * 0.01) - lilt * 0.2 * x);
    if (s.mark.includes('!')) p *= 1 + lilt * 0.5;
    const pEnd = s.mark.includes('?') ? p * (1 + lilt * 0.9) : s.mark.includes('~') ? p * (1 - lilt * 0.45) : p * (1 - lilt * 0.06);
    osc.frequency.setTargetAtTime(p, t, 0.012);
    osc.frequency.linearRampToValueAtTime(pEnd, t + d * 0.9);
    // 모음 울림으로 미끄러지듯 (앞 음절에서 이어진다)
    const vf = VOWEL[s.v] ?? VOWEL.eo;
    const on = s.c === 'w' ? VOWEL.u : s.c === 'y' ? VOWEL.i : s.c === 'm' || s.c === 'n' ? [260, 1200, 2400] : s.c === 'l' || s.c === 'r' ? [350, 1300, 2600] : undefined;
    fs.forEach((f, k) => {
      if (on) f.frequency.setTargetAtTime(on[k] * size, t, 0.006);
      f.frequency.setTargetAtTime(vf[k] * size, t + (on ? d * 0.18 : 0), 0.025);
    });
    // 크기: 자음 종류에 따라 시작 모양, 모음은 부드럽게 올라와 끝에서 살짝 줄어든다
    const amp = s.mark.includes('!') ? 1 : 0.8;
    const vStart = t + (s.c === 'p' || s.c === 't' || s.c === 'k' || s.c === 's' || s.c === 'ʃ' ? Math.min(0.045, d * 0.3) : 0);
    voiced.gain.setTargetAtTime(s.c === 'h' ? 0.05 : s.c === 'm' || s.c === 'n' || s.c === 'b' || s.c === 'd' || s.c === 'g' ? 0.25 : 0.0, t, 0.008);
    voiced.gain.setTargetAtTime(amp, vStart + 0.01, 0.018);
    voiced.gain.setTargetAtTime(amp * 0.55, t + d * 0.62, 0.03);
    voiced.gain.setTargetAtTime(s.mark.includes(',') || last ? 0 : amp * 0.12, t + d * 0.85, 0.012);
    airy.gain.setTargetAtTime(s.c === 'h' ? 0.9 : breath, t, 0.01);
    airy.gain.setTargetAtTime(breath, t + d * 0.25, 0.02);
    if (s.c === 'p' || s.c === 't' || s.c === 'k' || s.c === 's' || s.c === 'ʃ') {
      hiss.frequency.setValueAtTime(s.c === 's' ? 6000 : s.c === 'ʃ' ? 3200 : s.c === 'p' ? 1200 : s.c === 't' ? 4200 : 2400, t);
      const len = s.c === 's' || s.c === 'ʃ' ? Math.min(0.07, d * 0.35) : 0.018;
      burst.gain.setValueAtTime(0, t);
      burst.gain.linearRampToValueAtTime(s.c === 's' || s.c === 'ʃ' ? 0.22 : 0.35, t + 0.004);
      burst.gain.linearRampToValueAtTime(0, t + len);
    }
    t += d;
  });
  voiced.gain.setTargetAtTime(0, t, 0.04);
  airy.gain.setTargetAtTime(0, t, 0.04);
  [osc, vib, noise].forEach((n) => {
    n.start(t0);
    n.stop(end + 0.2);
    nodes.push(n);
  });
  return nodes;
}
