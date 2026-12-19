'use client';
import { useState, useRef, useEffect } from 'react';

export default function Home() {
  const [recording, setRecording] = useState(false);
  const [volume, setVolume] = useState(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const audioContext = new AudioContext();
await audioContext.resume(); // ← wajib untuk Android
audioContextRef.current = audioContext;
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const update = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setVolume(Math.min(100, Math.round(rms * 350)));
        rafRef.current = requestAnimationFrame(update);
      };
      update();
      setRecording(true);
    } catch (err) {
      alert('Gagal akses mikrofon. Pastikan klik "Izinkan".\nError: ' + err);
    }
  };

  const stopRecording = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioContextRef.current?.close();
    setRecording(false);
    setVolume(0);
  };

  useEffect(() => () => stopRecording(), []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 bg-gray-900 text-white">
      <h1 className="text-4xl font-bold mb-2 text-blue-400">🎤 Juri Vokal AI</h1>
      <p className="text-lg mb-10 text-gray-400">Asisten Penilaian Real-Time untuk Lomba</p>

      <button
        onClick={recording ? stopRecording : startRecording}
        className={`${
          recording ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
        } text-white font-bold py-4 px-10 rounded-full text-xl shadow-lg transition transform hover:scale-105 flex items-center gap-2`}
      >
        <span>{recording ? '⏹️' : '🎙️'}</span>
        {recording ? 'Stop Penilaian' : 'Mulai Penilaian'}
      </button>

      <div className="mt-12 p-8 bg-gray-800 rounded-2xl w-full max-w-md border border-gray-700 shadow-2xl">
        <h2 className="text-xl font-semibold mb-6 text-center text-gray-300">Skor Real-Time</h2>
        <div className="text-center">
          <div className="text-7xl font-mono font-bold text-green-400 mb-2">0</div>
          <p className="text-gray-500 text-sm">
            {recording ? '🔴 Merekam... silakan bernyanyi!' : 'Menunggu audio...'}
          </p>
        </div>

        {/* BAR VOLUME — bukti mikrofon hidup */}
        <div className="mt-6">
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>Volume</span>
            <span>{volume}%</span>
          </div>
          <div className="w-full h-4 bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-green-400 to-yellow-400 transition-all duration-75"
              style={{ width: `${volume}%` }}
            />
          </div>
        </div>

        <div className="mt-8 grid grid-cols-3 gap-2 text-center text-xs text-gray-400">
          <div className="p-2 bg-gray-700 rounded">Pitch: -</div>
          <div className="p-2 bg-gray-700 rounded">Tonalitas: -</div>
          <div className="p-2 bg-gray-700 rounded">Artikulasi: -</div>
        </div>
      </div>
    </main>
  );
}