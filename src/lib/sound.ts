/**
 * The soft Rolodex "click" when a card flips.
 * Generated on the fly (a few milliseconds of filtered noise), so there is no
 * audio file to load. Only ever called from a key press or button click.
 */
let audioContext: AudioContext | null = null;

export function playFlipClick(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return;

    audioContext ??= new AudioCtor();
    if (audioContext.state === "suspended") void audioContext.resume();

    const length = Math.floor(audioContext.sampleRate * 0.035);
    const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      // White noise that fades out quickly = a short, dry click
      samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    }

    const source = audioContext.createBufferSource();
    source.buffer = buffer;

    const filter = audioContext.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1600;
    filter.Q.value = 0.8;

    const volume = audioContext.createGain();
    volume.gain.value = 0.16; // soft

    source.connect(filter);
    filter.connect(volume);
    volume.connect(audioContext.destination);
    source.start();
  } catch {
    // Sound is a nicety. If the browser blocks it, the flip still works.
  }
}
