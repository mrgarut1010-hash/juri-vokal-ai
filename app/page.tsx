'use client';
import { useState, useRef, useEffect } from 'react';

function freqToNote(freq: number) {
  const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const midi = Math.round(69 + 12 * Math.log2(freq / 440));
  const note = names[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  const exact = 440 * Math.pow(2, (midi - 69) / 12);
  const cents = Math.round(1200 * Math.log2(freq / exact));
  return { name: `${note}${octave}`, cents };
}

function detectPitch(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.01) return -1;
  let r1 = 0, r2 = SIZE - 1;
  const thres = 0.2;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
  const b = buf.slice(r1, r2);
  const S = b.length;
  const c = new Array(S).fill(0);
  for (let i = 0; i < S; i++)
    for (let j = 0; j < S - i; j++) c[i] += b[j] * b[j + i];
  let d = 0; while (c[d] > c[d + 1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i < S; i++) if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  let T0 = maxpos;
  const x1 = c[T0 - 1] || 0, x2 = c[T0], x3 = c[T0 + 1] || 0;
  const a = (x1 + x3 - 2 * x2) / 2, bb = (x3 - x1) / 2;
  if (a) T0 = T0 - bb / (2 * a);
  return sampleRate / T0;
}

type Hasil = { nama: string; kategori: string; skor: number; waktu: string };

export default function Home() {
  const [recording, setRecording] = useState(false);
  const [volume, setVolume] = useState(0);
  const [note, setNote] = useState('-');
  const [cents, setCents] = useState(0);
  const [avgCents, setAvgCents] = useState(0);
  const [nama, setNama] = useState('');
  const [kategori, setKategori] = useState('Solo Vokal');
  const [hasil, setHasil] = useState<Hasil[]>([]);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const historyRef = useRef<number[]>([]);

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
      historyRef.current = [];
      const loop = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        setVolume(Math.min(100, Math.round(Math.sqrt(sum / data.length) * 150)));
        const f = detectPitch(data, ctx.sampleRate);
        if (f > 60 && f < 1200) {
          const n = freqToNote(f);
          setNote(n.name); setCents(n.cents);
          historyRef.current.push(n.cents);
          if (historyRef.current.length > 60) historyRef.current.shift();
          const avg = historyRef.current.reduce((a, b) => a + b, 0) / historyRef.current.length;
          setAvgCents(avg);
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
      setRecording(true);
    } catch (e) { alert('Gagal akses mikrofon: ' + e); }
  };

  const stop = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    ctxRef.current?.close();
    setRecording(false); setVolume(0); setNote('-'); setCents(0);
  };
  useEffect(() => () => stop(), []);

  const skorPitch = Math.max(0, Math.round(100 - Math.abs(avgCents) * 2));
  const simpan = () => {
    if (!nama.trim()) { alert('Isi nama peserta dulu'); return; }
    setHasil((h) => [...h, { nama, kategori, skor: skorPitch, waktu: new Date().toLocaleTimeString('id-ID') }]);
    setNama('');
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 bg-gray-900 text-white">
      <h1 className="text-3xl font-bold mb-1 text-blue-400">🎤 Juri Vokal AI</h1>
      <p className="mb-6 text-gray-400">Asisten Penilaian Real-Time untuk Lomba</p>

      <button onClick={recording ? stop : start}
        className={`${recording ? 'bg-red-600' : 'bg-blue-600'} text-white font-bold py-3 px-8 rounded-full text-lg shadow-lg`}>
        {recording ? '⏹️ Stop' : '🎙️ Mulai'}
      </button>

      <div className="mt-8 p-6 bg-gray-800 rounded-2xl w-full max-w-md border border-gray-700">
        <div className="text-center">
          <div className="text-6xl font-mono font-bold text-green-400">{skorPitch}</div>
          <p className="text-gray-500 text-sm mt-1">{recording ? '🔴 Merekam...' : 'Menunggu...'}</p>
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-xs text-gray-400 mb-1"><span>Volume</span><span>{volume}%</span></div>
          <div className="w-full h-3 bg-gray-700 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-green-400 to-yellow-400" style={{ width: `${volume}%` }} />
          </div>
        </div>
        <div className="mt-4 p-3 bg-gray-900 rounded-xl text-center">
          <p className="text-xs text-gray-500">Nada Terdeteksi</p>
          <div className="text-4xl font-mono font-bold text-yellow-400">{note}</div>
          <p className="text-sm text-gray-400">{cents > 0 ? '+' : ''}{cents} sen · rata2 {avgCents.toFixed(1)} sen</p>
          <p className="text-lg mt-1">{Math.abs(avgCents) < 10 ? '🟢 PAS' : Math.abs(avgCents) < 30 ? '🟡 MELESET' : '🔴 FALS'}</p>
        </div>
      </div>

      {/* FORM PESERTA */}
      <div className="mt-6 p-6 bg-gray-800 rounded-2xl w-full max-w-md border border-gray-700">
        <h3 className="font-semibold mb-3 text-gray-300">📋 Catat Hasil Peserta</h3>
        <input value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama peserta"
          className="w-full p-3 mb-2 bg-gray-900 rounded border border-gray-700 text-white" />
        <select value={kategori} onChange={(e) => setKategori(e.target.value)}
          className="w-full p-3 mb-3 bg-gray-900 rounded border border-gray-700 text-white">
          <option>Solo Vokal</option><option>Paduan Suara</option><option>Vokal Group</option>
        </select>
        <button onClick={simpan} className="w-full bg-green-600 hover:bg-green-700 py-3 rounded font-bold">
          💾 Simpan Skor: {skorPitch}
        </button>
      </div>

      {/* DAFTAR HASIL */}
      {hasil.length > 0 && (
        <div className="mt-6 w-full max-w-md">
          <h3 className="font-semibold mb-2 text-gray-300">🏆 Daftar Peserta Dinilai</h3>
          {hasil.map((h, i) => (
            <div key={i} className="flex justify-between bg-gray-800 rounded p-3 mb-2 border border-gray-700">
              <span>{i + 1}. {h.nama} <span className="text-gray-500 text-xs">({h.kategori})</span></span>
              <span className="font-mono text-green-400">{h.skor}</span>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}