// 🔊 개체 소리: 녹음 파일 없이 Web Audio API 로 그 자리에서 만든다. entities.json 의 voice 는 '만드는 재료'만 적는다.
//   voice = 겹(layer) 여럿을 동시에 튼다.
//   - 음 겹 { wave, notes, vibrato?, gain? }
//       wave: sine(맑음) · triangle(부드러움) · square(전자음) · sawtooth(거칢)
//       notes: [[음, 초]...] — 음은 'A4' · 'C#5' · 'Bb3' 또는 숫자(Hz). 'C4+E4+G4' 는 화음, '-' 는 쉼표, 'C4>G5' 는 미끄러지기(삐융)
//       vibrato: [빠르기 Hz, 깊이 cent]
//   - 잡음 겹 { noise, dur, filter?, q?, wobble?, gain? }
//       noise: white(쉬익) · brown(웅·파도·엔진). filter: 저역통과 Hz (작을수록 둔하게). wobble: [빠르기 Hz, 깊이 0~1] 크기 출렁임(헬기·파도)
//   끝은 늘 부드럽게 줄여 끝낸다 (힐링: 크지 않게, 딱 끊기지 않게)
import type { Win } from './entity';

export type ToneLayer = { wave?: OscillatorType; notes: [string | number, number][]; vibrato?: [number, number]; gain?: number };
export type NoiseLayer = { noise: 'white' | 'brown'; dur: number; filter?: number; q?: number; wobble?: [number, number]; gain?: number };
export type Voice = (ToneLayer | NoiseLayer)[];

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
export const voiceDur = (v: Voice) => Math.max(0, ...v.map((l) => ('noise' in l ? l.dur : l.notes.reduce((s, [, d]) => s + d, 0))));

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
