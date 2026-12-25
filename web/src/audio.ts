// Small synthesized control and alarm sounds. No audio files or background music.
let context: AudioContext | undefined
export function sound(kind: 'tap' | 'start' | 'send' | 'alarm' | 'end' | 'fail') {
  try {
    const c = (context ??= new AudioContext())
    if (c.state === 'suspended') void c.resume()
    const tones = {
      tap: [550],
      start: [360, 580],
      send: [650, 840],
      alarm: [510, 510, 425],
      end: [590, 440],
      fail: [215, 150],
    }[kind]
    tones.forEach((freq, index) => {
      const t = c.currentTime + 0.12 * index,
        d = kind === 'tap' ? 0.045 : 0.115
      const gain = c.createGain(),
        osc = c.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      osc.frequency.exponentialRampToValueAtTime(freq * (kind === 'tap' ? 0.68 : 0.98), t + d)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(kind === 'alarm' ? 0.065 : 0.038, t + 0.007)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + d)
      osc.connect(gain).connect(c.destination)
      osc.start(t)
      osc.stop(t + d + 0.01)
    })
  } catch {
    /* Browsers may require a user gesture. All sound cues have visual counterparts. */
  }
}
