'use client';
import { useState, useRef, useEffect } from 'react';

// Konversi frekuensi (Hz) -> nama nada + deviasi (cents)
function freqToNote(freq: number) {
  const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const midi = Math.round(69 + 12 * Math.log2(freq / 440));
  const note = names[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  const exact = 440 * Math.pow(2, (midi - 69) / 12);
  const cents = Math.round(1200 * Math.log2(freq / exact));
  return { name: `${note}${octave}`, cents };
}

// Deteksi pitch dengan Autocorrelation (metode tuner)
function detectPitch(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.01) return -1; // noise gate

  let r1 = 0, r2 = SIZE - 1;
  const thres = 0.2;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }

  const b = buf.slice(r1, r2);
  const S = b.length;
  const c = new Array(S).fill(0);
  for (let i = 0; i < S; i++)
    for (let j = 0; j < S - i; j++)
      c[i] += b[j] * b[j + i];

  let d = 0; while (c[d] > c[d + 1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i < S; i++) if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  let T0 = maxpos;
  const x1 = c[T0 - 1] || 0, x2 = c[T0], x3 = c[T0 + 1] || 0;
  const a = (x1 + x3 - 2 * x2) / 2, bb = (x3 - x1) / 2;
  if (a) T0 = T0 - bb / (2 * a);
  return sampleRate / T0;
}

export default function Home() {
  const [recording, setRecording] = useState(false);
  const [volume, setVolume] = useState(0);
  const [pitchHz, setPitchHz] = useState(0);
  const [note, setNote] = useState('-');
  const [cents, setCents] = useState(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      await ctx.resume();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      const data = new Float32Array(analyser.fftSize);

      const loop = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / data.length);
        setVolume(Math.min(100, Math.round(rms * 150)));

        const f = detectPitch(data, ctx.sampleRate);
        if (f > 60 && f < 1200) {
          setPitchHz(f);
          const n = freqToNote(f);
          setNote(n.name);
          setCents(n.cents);
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
      setRecording(true);
    } catch (e) {
      alert('Gagal akses mikrofon: ' + e);
    }
  };

  const stop = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    ctxRef.current?.close();
    setRecording(false); setVolume(0); setNote('-'); setPitchHz(0); setCents(0);
  };

  useEffect(() => () => stop(), []);

  // Skor pitch: 100 saat pas, turun tiap 1 sen meleset
  const skorPitch = Math.max(0, Math.round(100 - Math.abs(cents) * 2));

  const indicator = Math.abs(cents) < 10 ? '🟢 PAS' : Math.abs(cents) < 30 ? '🟡 MELESET' : '🔴 FALS';

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 bg-gray-900 text-white">
      <h1 className="text-4xl font-bold mb-2 text-blue-400">🎤 Juri Vokal AI</h1>
      <p className="text-lg mb-10 text-gray-400">Asisten Penilaian Real-Time untuk Lomba</p>

      <button onClick={recording ? stop : start}
        className={`${recording ? 'bg-red-600' : 'bg-blue-600'} text-white font-bold py-4 px-10 rounded-full text-xl shadow-lg transition transform hover:scale-105`}>
        {recording ? '⏹️ Stop Penilaian' : '🎙️ Mulai Penilaian'}
      </button>

      <div className="mt-12 p-8 bg-gray-800 rounded-2xl w-full max-w-md border border-gray-700 shadow-2xl">
        <h2 className="text-xl font-semibold mb-4 text-center text-gray-300">Skor Real-Time</h2>
        <div className="text-center">
          <div className="text-7xl font-mono font-bold text-green-400 mb-2">{skorPitch}</div>
          <p className="text-gray-500 text-sm">{recording ? '🔴 Merekam...' : 'Menunggu audio...'}</p>
        </div>

        <div className="mt-6">
          <div className="flex justify-between text-xs text-gray-400 mb-1"><span>Volume</span><span>{volume}%</span></div>
          <div className="w-full h-4 bg-gray-700 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-green-400 to-yellow-400" style={{ width: `${volume}%` }} />
          </div>
        </div>

        {/* PITCH LIVE */}
        <div className="mt-6 p-4 bg-gray-900 rounded-xl border border-gray-700 text-center">
          <p className="text-xs text-gray-500 mb-1">Nada Terdeteksi</p>
          <div className="text-5xl font-mono font-bold text-yellow-400">{note}</div>
          <p className="text-sm text-gray-400 mt-2">{pitchHz > 0 ? `${pitchHz.toFixed(1)} Hz` : '--'} · {cents > 0 ? '+' : ''}{cents} sen</p>
          <p className="text-lg mt-2">{indicator}</p>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 text-center text-xs text-gray-400">
          <div className="p-2 bg-gray-700 rounded">Pitch: {skorPitch}</div>
          <div className="p-2 bg-gray-700 rounded">Tonalitas: -</div>
          <div className="p-2 bg-gray-700 rounded">Artikulasi: -</div>
        </div>
      </div>
    </main>
  );
}