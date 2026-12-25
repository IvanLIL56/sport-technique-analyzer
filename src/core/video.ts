// Browser-side video access. A seek is only accepted after a decodable frame is ready.
const HAVE_CURRENT_DATA = 2;
const timeoutError = (v: HTMLVideoElement, t?: number) =>
  new Error((t === undefined ? 'Не удалось подготовить видео' : 'Не удалось прочитать кадр на ' + t.toFixed(2) + ' с') +
    '. ' + (v.error ? describeVideoError(v) : 'Попробуйте воспроизвести видео вручную или сохранить копию в MP4 (H.264).'));

export function describeVideoError(v: HTMLVideoElement): string {
  switch (v.error?.code) {
    case 1: return 'Загрузка видео прервана.';
    case 2: return 'Не удалось прочитать видеофайл.';
    case 3: return 'Браузер не смог декодировать видео. Попробуйте MP4 (H.264).';
    case 4: return 'Этот формат или кодек не поддерживается браузером. Попробуйте MP4 (H.264).';
    default: return 'Пока нет доступного кадра.';
  }
}

function waitUntil(v: HTMLVideoElement, ready: () => boolean, timeout: number, error: () => Error): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      if (v.error) { reject(error()); return; }
      if (ready()) { resolve(); return; }
      if (performance.now() - started >= timeout) { reject(error()); return; }
      setTimeout(check, 35);
    };
    check();
  });
}

export async function prepareVideo(v: HTMLVideoElement): Promise<void> {
  const ready = () => v.readyState >= HAVE_CURRENT_DATA && v.videoWidth > 0 &&
    Number.isFinite(v.duration) && v.duration > 0 && !v.seeking;
  if (v.error) throw new Error(describeVideoError(v));
  if (ready()) { v.pause(); return; }
  // Calling play from the Analyze button primes the decoder on mobile browsers.
  // Playback is immediately paused once the first frame becomes available.
  const playing = v.play();
  playing.catch(() => { /* preload may still provide the first frame */ });
  try {
    await waitUntil(v, ready, 15000, () => timeoutError(v));
  } finally { v.pause(); }
}

export async function seekFrame(v: HTMLVideoElement, target: number): Promise<void> {
  const t = Math.max(0, Math.min(target, Math.max(0, v.duration - 0.001)));
  const ready = () => !v.seeking && v.readyState >= HAVE_CURRENT_DATA &&
    Math.abs(v.currentTime - t) <= 0.018;
  if (v.error) throw new Error(describeVideoError(v));
  if (ready()) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      v.currentTime = t;
      // Give WebKit time to update its seeking state before inspecting readiness.
      await new Promise<void>(resolve => setTimeout(resolve, 20));
      await waitUntil(v, ready, attempt === 0 ? 5000 : 8000, () => timeoutError(v, t));
      return;
    } catch (e) {
      if (v.error || attempt === 1) throw e;
      await new Promise<void>(resolve => setTimeout(resolve, 100));
    }
  }
}
