import { useEffect } from 'react';

/**
 * Plays a ring pattern for as long as the component is mounted.
 *
 * Synthesised with the Web Audio API rather than shipping an audio file, so
 * there is no asset to load before the first ring — and the delay on a
 * cold cache is exactly when a ringtone matters most.
 *
 * Browsers block audio until the user has interacted with the page. That is
 * acceptable here: by the time a call arrives the user has signed in, so the
 * gesture requirement is already satisfied.
 */
export function useRingtone(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return undefined;

    const AudioContextClass =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return undefined;

    const context = new AudioContextClass();
    let stopped = false;
    let timer: number | undefined;

    const ring = () => {
      if (stopped || context.state === 'closed') return;
      const now = context.currentTime;

      // Two short tones, the familiar "ring ring" cadence.
      for (const offset of [0, 0.45]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = 440;
        oscillator.connect(gain);
        gain.connect(context.destination);

        // Ramp instead of switching abruptly, which would click.
        gain.gain.setValueAtTime(0, now + offset);
        gain.gain.linearRampToValueAtTime(0.18, now + offset + 0.05);
        gain.gain.linearRampToValueAtTime(0, now + offset + 0.35);

        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.4);
      }
      timer = window.setTimeout(ring, 2000);
    };

    void context.resume().then(ring).catch(() => {
      // Autoplay still blocked: fall back to a silent incoming call.
    });

    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      void context.close().catch(() => {});
    };
  }, [enabled]);
}
