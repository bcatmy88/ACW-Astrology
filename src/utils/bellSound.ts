let cachedBellUrl: string | null = null;

function createBellWavUrl(): string {
  if (cachedBellUrl) return cachedBellUrl;

  const sampleRate = 22050;
  const durationSec = 1.25;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard 16-bit mono PCM WAV header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const twoPi = Math.PI * 2;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.004);
    const tailFade = t > durationSec - 0.08 ? Math.max(0, (durationSec - t) / 0.08) : 1;

    // Crisp single bell chime with natural harmonic overtones
    const sample =
      0.46 * Math.sin(twoPi * 1046.5 * t) * Math.exp(-t * 3.1) +
      0.22 * Math.sin(twoPi * 2093.0 * t) * Math.exp(-t * 4.8) +
      0.11 * Math.sin(twoPi * 1567.98 * t) * Math.exp(-t * 4.0) +
      0.09 * Math.sin(twoPi * 3135.96 * t) * Math.exp(-t * 7.5) +
      0.05 * Math.sin(twoPi * 4186.01 * t) * Math.exp(-t * 16.0);

    const clamped = Math.max(-1, Math.min(1, sample * attack * tailFade));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedBellUrl = URL.createObjectURL(blob);
  return cachedBellUrl;
}

/**
 * Plays a single crisp bell chime sound ("叮~").
 * Returns true if playback started immediately, or false if blocked by browser autoplay policy.
 */
export async function playReminderBellSound(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const audio = new Audio(createBellWavUrl());
    audio.volume = 0.85;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}
