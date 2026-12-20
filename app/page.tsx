'use client';
import { useState, useRef, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

// ============================================================
// KONFIGURASI SUPABASE
// ============================================================
const SUPABASE_URL = 'https://fbcfnqkuebmtnrsuwqkj.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TxyoMo5MNxnnP1i8xR78YA_X9Bt5Dic';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ============================================================
// KONSTANTA NADA
// ============================================================
const NADA_KROMATIK = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const SKALA_MAYOR = [0,2,4,5,7,9,11];
const SKALA_MINOR = [0,2,3,5,7,8,10];

// ============================================================
// DETEKSI PITCH (Autocorrelation)
// ============================================================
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

function freqToNote(freq: number) {
  const midi = 69 + 12 * Math.log2(freq / 440);
  const midiBulat = Math.round(midi);
  const pitchIndex = ((midiBulat % 12) + 12) % 12;
  const pitch = NADA_KROMATIK[pitchIndex];
  const oktaf = Math.floor(midiBulat / 12) - 1;
  const freqTepat = 440 * Math.pow(2, (midiBulat - 69) / 12);
  const cents = Math.round(1200 * Math.log2(freq / freqTepat));
  return { pitch, cents, oktaf, pitchIndex };
}

function getNadaDalamSkala(root: string, mode: 'mayor' | 'minor'): string[] {
  const rootIndex = NADA_KROMATIK.indexOf(root);
  const intervals = mode === 'mayor' ? SKALA_MAYOR : SKALA_MINOR;
  return intervals.map(i => NADA_KROMATIK[(rootIndex + i) % 12]);
}

function cariNadaTerdekat(pitchIndex: number, skalaIndexes: number[], toleransi: number) {
  let minDeviasi = 100, namaTerdekat = '';
  for (const idx of skalaIndexes) {
    let dev = Math.abs(pitchIndex - idx);
    if (dev > 6) dev = 12 - dev;
    if (dev < minDeviasi) { minDeviasi = dev; namaTerdekat = NADA_KROMATIK[idx]; }
  }
  return { nama: namaTerdekat, deviasiCents: minDeviasi * 100, dalamToleransi: minDeviasi * 100 <= toleransi };
}

// ============================================================
// ARTIKULASI (Fuzzy Matching)
// ============================================================
function normalizeText(text: string): string {
  return text.toLowerCase().replace(/-/g,' ').replace(/\n/g,' ').replace(/[^\w\s]/g,'').replace(/\s+/g,' ').trim();
}
function levenshtein(a: string, b: string): number {
  const m: number[][] = [];
  for (let i=0;i<=b.length;i++) m[i]=[i];
  for (let j=0;j<=a.length;j++) m[0][j]=j;
  for (let i=1;i<=b.length;i++) for (let j=1;j<=a.length;j++)
    m[i][j] = b[i-1]===a[j-1] ? m[i-1][j-1] : Math.min(m[i-1][j-1]+1, m[i][j-1]+1, m[i-1][j]+1);
  return m[b.length][a.length];
}
function similarity(a: string, b: string): number {
  const L = a.length>b.length?a:b, S = a.length>b.length?b:a;
  if (L.length===0) return 1;
  return (L.length - levenshtein(L,S)) / L.length;
}
function kataCocok(t: string, l: string): boolean {
  const a=t.toLowerCase(), b=l.toLowerCase();
  if (a===b) return true;
  if (a.length>=3 && b.length>=3 && (a.includes(b)||b.includes(a))) return true;
  return similarity(a,b) > 0.65;
}
function hitungArtikulasi(transkrip: string, lirik: string) {
  const lk = normalizeText(lirik).split(/\s+/).filter(k=>k.length>0);
  const tk = normalizeText(transkrip).split(/\s+/).filter(k=>k.length>0);
  const sudah = new Set<number>(); const cocok: string[]=[]; const meleset: string[]=[];
  for (const kt of tk) {
    let found=false;
    for (let i=0;i<lk.length;i++){ if(sudah.has(i)) continue; if(kataCocok(kt,lk[i])){sudah.add(i);cocok.push(kt);found=true;break;} }
    if(!found) meleset.push(kt);
  }
  return { skor: lk.length?Math.round((sudah.size/lk.length)*100):0, kataCocok:sudah.size, totalKata:lk.length, kataYangCocok:cocok, kataYangMeleset:meleset };
}

// ============================================================
// TIPE DATA
// ============================================================
type Hasil = { 
  id?: number; 
  nama: string; 
  kategori: string; 
  skorIntonasi: number; 
  skorArtikulasi: number; 
  skorTotal: number; 
  toleransi: number; 
  lomba_nama?: string; 
  waktu: string 
};

// ============================================================
// KOMPONEN UTAMA
// ============================================================
export default function Home() {
  // Konfigurasi dasar
  const [kunciNada, setKunciNada] = useState('E');
  const [modeSkala, setModeSkala] = useState<'mayor'|'minor'>('mayor');
  const [lirikInput, setLirikInput] = useState('Kala malam bersihkan wajahnya dari bintang-bintang\nDan mulai turun setetes air langit dari sisinya');
  const [toleransi, setToleransi] = useState(30);
  const [lombaNama, setLombaNama] = useState('Lomba Vokal 2026');

  // ⭐ KONFIGURASI FILTER BARU
  const [noiseGate, setNoiseGate] = useState(15); // threshold volume (0-100)
  const [freqMin, setFreqMin] = useState(80);   // Hz minimum (vokal bass)
  const [freqMax, setFreqMax] = useState(1000); // Hz maksimum (vokal tinggi)
  const [filterAktif, setFilterAktif] = useState(true);

  const lirikRef = useRef(lirikInput);
  useEffect(() => { lirikRef.current = lirikInput; }, [lirikInput]);

  // State penilaian
  const [recording, setRecording] = useState(false);
  const [volume, setVolume] = useState(0);
  const [volumeFiltered, setVolumeFiltered] = useState(0); // volume setelah filter
  const [noteInfo, setNoteInfo] = useState<{pitch:string;cents:number;oktaf:number;pitchIndex:number}|null>(null);
  const [nadaTerdekatInfo, setNadaTerdekatInfo] = useState<{nama:string;deviasiCents:number;dalamToleransi:boolean}|null>(null);
  const [totalNada, setTotalNada] = useState(0);
  const [nadaBenar, setNadaBenar] = useState(0);
  const [skorIntonasi, setSkorIntonasi] = useState(0);
  const [kataTerdeteksi, setKataTerdeteksi] = useState('');
  const [skorArtikulasi, setSkorArtikulasi] = useState(0);
  const [artikulasiDetail, setArtikulasiDetail] = useState<any>(null);
  const [finalIntonasi, setFinalIntonasi] = useState<number|null>(null);
  const [finalArtikulasi, setFinalArtikulasi] = useState<number|null>(null);

  // Form peserta
  const [nama, setNama] = useState('');
  const [kategori, setKategori] = useState('Solo Vokal');
  const [hasil, setHasil] = useState<Hasil[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  // Refs
  const ctxRef = useRef<AudioContext|null>(null);
  const streamRef = useRef<MediaStream|null>(null);
  const rafRef = useRef<number>(0);
  const seg = useRef({current:'',stable:0,committed:false});
  const counterIntonasi = useRef({total:0,benar:0});
  const recognitionRef = useRef<any>(null);
  
  // ⭐ Refs untuk filter audio
  const bandpassRef = useRef<BiquadFilterNode|null>(null);
  const highpassRef = useRef<BiquadFilterNode|null>(null);
  const lowpassRef = useRef<BiquadFilterNode|null>(null);

  const skalaAktif = getNadaDalamSkala(kunciNada, modeSkala);
  const skalaIndexes = skalaAktif.map(n => NADA_KROMATIK.indexOf(n));

  // ============================================================
  // LOAD DARI CLOUD
  // ============================================================
  const loadFromCloud = async () => {
    setLoading(true);
    const { data, error } = await supabase.from('peserta').select('*').order('id', { ascending: true });
    if (error) { setMsg('❌ Gagal muat: ' + error.message); }
    else if (data) {
      setHasil(data.map((r:any) => ({
        id: r.id, nama: r.nama, kategori: r.kategori,
        skorIntonasi: r.skor_intonasi, skorArtikulasi: r.skor_artikulasi,
        skorTotal: r.skor_total, toleransi: r.toleransi, lomba_nama: r.lomba_nama,
        waktu: new Date(r.created_at).toLocaleTimeString('id-ID')
      })));
      setMsg('✅ ' + data.length + ' peserta dimuat dari cloud');
    }
    setLoading(false);
  };
  useEffect(() => { loadFromCloud(); }, []);

  // ============================================================
  // MULAI PENILAIAN (dengan filter)
  // ============================================================
  const start = async () => {
    counterIntonasi.current = { total:0, benar:0 };
    setTotalNada(0); setNadaBenar(0); setSkorIntonasi(0);
    setKataTerdeteksi(''); setSkorArtikulasi(0); setArtikulasiDetail(null);
    setFinalIntonasi(null); setFinalArtikulasi(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext(); await ctx.resume(); ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;

      // ⭐ BUAT RANTAI FILTER
      if (filterAktif) {
        // Highpass: buang frekuensi di bawah freqMin
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = freqMin;
        highpass.Q.value = 0.7;
        highpassRef.current = highpass;

        // Lowpass: buang frekuensi di atas freqMax
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = freqMax;
        lowpass.Q.value = 0.7;
        lowpassRef.current = lowpass;

        // Rantai: src → highpass → lowpass → analyser
        src.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(analyser);
      } else {
        // Tanpa filter: src → analyser
        src.connect(analyser);
      }

      const data = new Float32Array(analyser.fftSize);
      const loop = () => {
        analyser.getFloatTimeDomainData(data);
        
        // Hitung volume RAW (sebelum filter) - untuk display
        let sumRaw = 0;
        for (let i = 0; i < data.length; i++) sumRaw += data[i] * data[i];
        const volRaw = Math.min(100, Math.round(Math.sqrt(sumRaw / data.length) * 150));
        setVolume(volRaw);

        // ⭐ NOISE GATE: jika volume di bawah threshold, skip pitch detection
        if (volRaw < noiseGate) {
          setVolumeFiltered(0);
          rafRef.current = requestAnimationFrame(loop);
          return;
        }

        setVolumeFiltered(volRaw);

        const f = detectPitch(data, ctx.sampleRate);
        if (f > 60 && f < 1200) {
          const info = freqToNote(f); setNoteInfo(info);
          const terdekat = cariNadaTerdekat(info.pitchIndex, skalaIndexes, toleransi);
          setNadaTerdekatInfo(terdekat);
          if (info.pitch !== seg.current.current) { seg.current.current=info.pitch; seg.current.stable=1; seg.current.committed=false; }
          else seg.current.stable++;
          if (!seg.current.committed && seg.current.stable>=12) {
            seg.current.committed=true; counterIntonasi.current.total++;
            if (terdekat.dalamToleransi) counterIntonasi.current.benar++;
            setTotalNada(counterIntonasi.current.total); setNadaBenar(counterIntonasi.current.benar);
            setSkorIntonasi(Math.round((counterIntonasi.current.benar/counterIntonasi.current.total)*100));
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      loop(); setRecording(true);
    } catch (e) { alert('Gagal mikrofon: '+e); }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR) {
      const rec = new SR(); rec.lang='id-ID'; rec.continuous=true; rec.interimResults=true;
      rec.onresult = (ev:any) => {
        let tr=''; for (let i=0;i<ev.results.length;i++) tr += ev.results[i][0].transcript+' ';
        setKataTerdeteksi(tr.trim());
        const d = hitungArtikulasi(tr, lirikRef.current);
        setSkorArtikulasi(d.skor); setArtikulasiDetail(d);
      };
      rec.onerror = (e:any) => console.warn('speech:', e.error);
      rec.start(); recognitionRef.current = rec;
    }
  };

  // ============================================================
  // STOP PENILAIAN
  // ============================================================
  const stop = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(t=>t.stop());
    ctxRef.current?.close();
    recognitionRef.current?.stop();
    setRecording(false); setVolume(0); setVolumeFiltered(0); setNoteInfo(null); setNadaTerdekatInfo(null);
    const fi = counterIntonasi.current.total>0 ? Math.round((counterIntonasi.current.benar/counterIntonasi.current.total)*100) : 0;
    setFinalIntonasi(fi); setFinalArtikulasi(skorArtikulasi);
  };
  useEffect(() => () => stop(), []);

  // ============================================================
  // HITUNG SKOR
  // ============================================================
  const intonasiTampil = finalIntonasi !== null ? finalIntonasi : skorIntonasi;
  const artikulasiTampil = finalArtikulasi !== null ? finalArtikulasi : skorArtikulasi;
  const skorTotal = Math.round((intonasiTampil + artikulasiTampil) / 2);

  // ============================================================
  // SIMPAN KE CLOUD
  // ============================================================
  const simpan = async () => {
    if (!nama.trim()) { alert('Isi nama peserta dulu'); return; }
    setSaving(true);
    const row = {
      nama, kategori,
      skor_intonasi: intonasiTampil,
      skor_artikulasi: artikulasiTampil,
      skor_total: skorTotal,
      toleransi,
      lomba_nama: lombaNama
    };
    const { data, error } = await supabase.from('peserta').insert([row]).select();
    if (error) { setMsg('❌ Gagal simpan: ' + error.message); }
    else if (data) {
      const hasilBaru: Hasil = {
        id: data[0].id, nama, kategori,
        skorIntonasi: intonasiTampil, skorArtikulasi: artikulasiTampil,
        skorTotal, toleransi, lomba_nama: lombaNama,
        waktu: new Date().toLocaleTimeString('id-ID')
      };
      setHasil(h => [...h, hasilBaru]);
      setMsg('✅ ' + nama + ' tersimpan di cloud!');
      setNama('');
    }
    setSaving(false);
  };

  const hapus = async (id?: number) => {
    if (!id) return;
    if (!confirm('Hapus peserta ini dari cloud?')) return;
    const { error } = await supabase.from('peserta').delete().eq('id', id);
    if (error) setMsg('❌ Gagal hapus: '+error.message);
    else { setHasil(h => h.filter(x => x.id !== id)); setMsg('🗑️ Peserta dihapus'); }
  };

  const exportCSV = () => {
    if (hasil.length === 0) { alert('Belum ada data'); return; }
    const header = 'No,Nama,Kategori,Intonasi,Artikulasi,SkorTotal,Toleransi,Lomba,Waktu\n';
    const rows = hasil.map((h,i) => `${i+1},"${h.nama}",${h.kategori},${h.skorIntonasi},${h.skorArtikulasi},${h.skorTotal},±${h.toleransi},"${h.lomba_nama||''}",${h.waktu}`).join('\n');
    const blob = new Blob([header+rows], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `hasil_${lombaNama.replace(/\s+/g,'_')}_${new Date().toISOString().slice(0,10)}.csv`;
    link.click();
    setMsg('📥 CSV terunduh!');
  };

  const indTotal = skorTotal>=90?'🟢 SANGAT BAIK':skorTotal>=70?'🟡 CUKUP':skorTotal>=50?'🟠 KURANG':'🔴 FALS';
  const labelTol = toleransi<=15?'Ketat':toleransi<=30?'Standar':toleransi<=50?'Longgar':'Sangat Longgar';

  return (
    <main className="min-h-screen bg-gray-900 text-white p-4">
      {/* HEADER */}
      <div className="flex justify-between items-center mb-4 pb-3 border-b border-gray-700">
        <div>
          <h1 className="text-2xl font-bold text-blue-400">🎤 Juri Vokal AI</h1>
          <p className="text-xs text-gray-400">☁️ Cloud · {lombaNama} · 🎚️ Filter Aktif</p>
        </div>
        {msg && <div className="text-sm px-3 py-1 bg-gray-800 rounded text-green-300">{msg}</div>}
      </div>

      {/* GRID 3 KOLOM */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        
        {/* KOLOM 1: KONFIGURASI */}
        <div className="space-y-4">
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
            <h3 className="font-semibold mb-3 text-gray-300 text-sm">⚙️ Konfigurasi</h3>
            
            <label className="text-xs text-gray-400 mb-1 block">🏆 Nama Lomba:</label>
            <input value={lombaNama} onChange={(e)=>setLombaNama(e.target.value)}
              className="w-full p-2 mb-2 bg-gray-900 rounded border border-gray-700 text-white text-sm" disabled={recording}/>
            
            <label className="text-xs text-gray-400 mb-1 block">🎼 Kunci Nada:</label>
            <div className="flex gap-2 mb-2">
              <select value={kunciNada} onChange={(e)=>setKunciNada(e.target.value)}
                className="flex-1 p-2 bg-gray-900 rounded border border-gray-700 text-white text-sm" disabled={recording}>
                {NADA_KROMATIK.map(n=><option key={n} value={n}>{n}</option>)}
              </select>
              <select value={modeSkala} onChange={(e)=>setModeSkala(e.target.value as 'mayor'|'minor')}
                className="flex-1 p-2 bg-gray-900 rounded border border-gray-700 text-white text-sm" disabled={recording}>
                <option value="mayor">Mayor</option><option value="minor">Minor</option>
              </select>
            </div>
            <p className="text-xs text-gray-500 mb-2">Skala: <b className="text-yellow-400">{skalaAktif.join(', ')}</b></p>
            
            <label className="text-xs text-gray-400 mb-1 block">🎯 Toleransi: <b className="text-yellow-400">±{toleransi} sen</b> ({labelTol})</label>
            <input type="range" min="5" max="100" value={toleransi} onChange={(e)=>setToleransi(Number(e.target.value))}
              className="w-full mb-3" disabled={recording}/>

            {/* ⭐ FILTER BARU */}
            <div className="border-t border-gray-700 pt-3 mt-3">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-cyan-400">🎚️ Filter Anti-Backing Track</h4>
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={filterAktif} onChange={(e)=>setFilterAktif(e.target.checked)}
                    disabled={recording} className="w-3 h-3"/>
                  <span className="text-gray-400">Aktif</span>
                </label>
              </div>

              <label className="text-xs text-gray-400 mb-1 block">🚪 Noise Gate: <b className="text-cyan-400">{noiseGate}%</b></label>
              <input type="range" min="0" max="50" value={noiseGate} onChange={(e)=>setNoiseGate(Number(e.target.value))}
                className="w-full mb-2" disabled={recording}/>
              <p className="text-xs text-gray-500 mb-2">Abaikan suara di bawah {noiseGate}% volume</p>

              <label className="text-xs text-gray-400 mb-1 block">🎛️ Frekuensi: <b className="text-cyan-400">{freqMin}-{freqMax} Hz</b></label>
              <div className="flex gap-2 mb-2">
                <div className="flex-1">
                  <span className="text-xs text-gray-500">Min: {freqMin}Hz</span>
                  <input type="range" min="20" max="200" value={freqMin} onChange={(e)=>setFreqMin(Number(e.target.value))}
                    className="w-full" disabled={recording}/>
                </div>
                <div className="flex-1">
                  <span className="text-xs text-gray-500">Max: {freqMax}Hz</span>
                  <input type="range" min="500" max="2000" value={freqMax} onChange={(e)=>setFreqMax(Number(e.target.value))}
                    className="w-full" disabled={recording}/>
                </div>
              </div>
              <p className="text-xs text-gray-500">Range vokal manusia (default: 80-1000 Hz)</p>
            </div>
            
            <label className="text-xs text-gray-400 mb-1 block mt-3">📝 Lirik:</label>
            <textarea value={lirikInput} onChange={(e)=>setLirikInput(e.target.value)}
              className="w-full p-2 bg-gray-900 rounded border border-gray-700 text-white text-xs h-16" disabled={recording}/>
          </div>

          {/* Form Peserta */}
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
            <h3 className="font-semibold mb-3 text-gray-300 text-sm">📋 Peserta</h3>
            <input value={nama} onChange={(e)=>setNama(e.target.value)} placeholder="Nama peserta"
              className="w-full p-2 mb-2 bg-gray-900 rounded border border-gray-700 text-white text-sm"/>
            <select value={kategori} onChange={(e)=>setKategori(e.target.value)}
              className="w-full p-2 mb-2 bg-gray-900 rounded border border-gray-700 text-white text-sm">
              <option>Solo Vokal</option><option>Paduan Suara</option><option>Vokal Group</option>
            </select>
            <button onClick={simpan} disabled={saving}
              className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50 py-2 rounded font-bold text-sm">
              {saving?'⏳ Menyimpan...':'☁️ Simpan: '+skorTotal}
            </button>
          </div>
        </div>

        {/* KOLOM 2: SKOR LIVE */}
        <div className="space-y-4">
          <button onClick={recording?stop:start}
            className={`w-full ${recording?'bg-red-600 hover:bg-red-700':'bg-blue-600 hover:bg-blue-700'} text-white font-bold py-4 rounded-xl text-xl shadow-lg transition`}>
            {recording?'⏹️ Stop Penilaian':'🎙️ Mulai Penilaian'}
          </button>

          <div className="bg-gray-800 rounded-xl border border-gray-700 p-4 text-center">
            <p className="text-xs text-gray-500 mb-1">SKOR TOTAL</p>
            <div className="text-6xl font-mono font-bold text-green-400">{skorTotal}</div>
            <p className="text-gray-300 mt-1 text-sm">{indTotal}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 bg-blue-900/30 rounded-xl border border-blue-700 text-center">
              <p className="text-xs text-blue-300 mb-1">🎵 Intonasi</p>
              <p className="text-2xl font-bold text-blue-400">{intonasiTampil}</p>
              <p className="text-xs text-gray-400 mt-1">{nadaBenar}/{totalNada}</p>
            </div>
            <div className="p-3 bg-purple-900/30 rounded-xl border border-purple-700 text-center">
              <p className="text-xs text-purple-300 mb-1">🗣️ Artikulasi</p>
              <p className="text-2xl font-bold text-purple-400">{artikulasiTampil}</p>
              <p className="text-xs text-gray-400 mt-1">{artikulasiDetail?`${artikulasiDetail.kataCocok}/${artikulasiDetail.totalKata}`:'-'}</p>
            </div>
          </div>

          {/* ⭐ 2 VOLUME: RAW vs FILTERED */}
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-3">
            <div className="flex justify-between text-xs text-gray-400 mb-1">
              <span>🎤 Volume Asli</span><span>{volume}%</span>
            </div>
            <div className="w-full h-2 bg-gray-700 rounded-full overflow-hidden mb-2">
              <div className="h-full bg-gray-500" style={{ width: `${volume}%` }} />
            </div>
            <div className="flex justify-between text-xs text-cyan-400 mb-1">
              <span>🎚️ Volume Filtered {filterAktif?'(aktif)':'(mati)'}</span><span>{volumeFiltered}%</span>
            </div>
            <div className="w-full h-2 bg-gray-700 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-green-400" style={{ width: `${volumeFiltered}%` }} />
            </div>
            {filterAktif && volume < noiseGate && (
              <p className="text-xs text-yellow-400 mt-1 text-center">🚪 Noise gate aktif — suara terlalu pelan</p>
            )}
          </div>

          {noteInfo && nadaTerdekatInfo && (
            <div className="bg-gray-800 rounded-xl border border-gray-700 p-3 text-center">
              <p className="text-xs text-gray-500 mb-1">Nada Saat Ini</p>
              <div className="text-3xl font-mono font-bold text-yellow-400">
                {noteInfo.pitch}<span className="text-sm text-gray-400 ml-1">({noteInfo.oktaf})</span>
              </div>
              <p className="text-sm text-gray-400 mt-1">
                Terdekat: <b className="text-white">{nadaTerdekatInfo.nama}</b> · {nadaTerdekatInfo.deviasiCents} sen
              </p>
              <p className="text-xs mt-1">
                {nadaTerdekatInfo.dalamToleransi?'✅ Dalam Toleransi':'❌ Di Luar Toleransi'}
              </p>
            </div>
          )}

          {kataTerdeteksi && (
            <div className="bg-gray-800 rounded-xl border border-gray-700 p-3">
              <p className="text-xs text-gray-500 mb-1">📝 Terdeteksi:</p>
              <p className="text-xs text-gray-300 italic truncate">{kataTerdeteksi}</p>
            </div>
          )}
        </div>

        {/* KOLOM 3: SHEET JURI */}
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-4 flex flex-col" style={{maxHeight: 'calc(100vh - 120px)'}}>
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-semibold text-gray-300 text-sm">🏆 Sheet Juri ({hasil.length})</h3>
            <div className="flex gap-1">
              <button onClick={loadFromCloud} disabled={loading} className="px-2 py-1 bg-gray-700 hover:bg-gray-600 rounded text-xs">🔄</button>
              <button onClick={exportCSV} className="px-2 py-1 bg-blue-700 hover:bg-blue-600 rounded text-xs">📥 CSV</button>
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto space-y-2 pr-1" style={{maxHeight: 'calc(100vh - 220px)'}}>
            {hasil.length === 0 ? (
              <p className="text-center text-gray-500 text-sm py-8">Belum ada peserta</p>
            ) : (
              hasil.map((h,i)=>(
                <div key={h.id||i} className="bg-gray-900 rounded p-2 border border-gray-700">
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-semibold text-sm">{i+1}. {h.nama}</span>
                        <span className="text-xs text-gray-500">({h.kategori})</span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1">
                        I:{h.skorIntonasi} · A:{h.skorArtikulasi} · ±{h.toleransi} sen
                      </p>
                      {h.lomba_nama && <p className="text-xs text-gray-500">🏆 {h.lomba_nama}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-green-400 text-xl font-bold">{h.skorTotal}</span>
                      <button onClick={()=>hapus(h.id)} className="text-red-400 hover:text-red-300 text-xs">✕</button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </main>
  );
}