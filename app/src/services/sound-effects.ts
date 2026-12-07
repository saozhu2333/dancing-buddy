type Effect = 'letter' | 'complete' | 'space' | 'hit' | 'perfect' | 'select' | 'start'
type PlaybackEffect = Effect | 'critical'

const hitClips = { space: '01', hit: '02', perfect: '03', critical: '04' } as const

const sounds: Record<Effect, { seconds: number; peak: number; sample: (time: number, grit: number) => number }> = {
  letter: { seconds: .058, peak: .61, sample: (time, grit) => strike(time, grit, 620) },
  complete: { seconds: .082, peak: .68, sample: (time, grit) => strike(time, grit, 810) + ring(time, 1690, 66) * .32 },
  space: { seconds: .16, peak: .8, sample: (time, grit) => impact(time, grit, 72) },
  hit: { seconds: .19, peak: .91, sample: (time, grit) => impact(time, grit, 57) + ring(time, 1240, 45) * .36 },
  perfect: { seconds: .08, peak: .94, sample: perfectStrike },
  select: { seconds: .055, peak: .33, sample: (time, grit) =>
    grit * .32 * Math.exp(-270 * time) + ring(time, 1030, 100) + ring(time, 2040, 190) * .26 },
  start: { seconds: .15, peak: .55, sample: startChime },
}

function ring(time: number, hz: number, decay: number) {
  return Math.sin(2 * Math.PI * hz * time) * Math.exp(-decay * time)
}

function startChime(time: number, grit: number) {
  const second = Math.max(0, time - .049)
  return grit * .22 * Math.exp(-235 * time) + ring(time, 540, 33) + ring(time, 1080, 63) * .35
    + ring(second, 810, 34) * .85 + ring(second, 1620, 58) * .35
}

function strike(time: number, grit: number, housingHz: number) {
  return grit * .95 * Math.exp(-195 * time)
    + ring(time, housingHz, 80) * .78
    + ring(time, housingHz * 2.7, 128) * .48
    + ring(time, 3350, 218) * .30
}

function impact(time: number, grit: number, floorHz: number) {
  const phase = 2 * Math.PI * (floorHz * time + 2.8 * (1 - Math.exp(-92 * time)))
  const drum = Math.sin(phase) * Math.exp(-17 * time)
  const body = ring(time, 182, 43) * .57 + ring(time, 312, 63) * .30
  const slapOffset = (time - .012) / .0035
  const slap = grit * (.55 * Math.exp(-140 * time) + .24 * Math.exp(-slapOffset * slapOffset))
  return drum * 1.36 + body + slap + strike(time, grit, 930) * .43
}

function perfectStrike(time: number, grit: number) {
  const snap = grit * 1.7 * Math.exp(-640 * time) + ring(time, 1120, 185) * .52
  const ping = ring(time, 2090, 79) * .77 + ring(time, 3197, 113) * .45
  const shimmer = ring(time, 4711, 144) * .32 + ring(time, 6239, 185) * .19 + ring(time, 7160, 225) * .12
  const subPhase = 2 * Math.PI * (56 * time + .78 * (1 - Math.exp(-145 * time)))
  const sub = Math.sin(subPhase) * Math.exp(-84 * time) * 1.18
  return snap + ping + shimmer + sub + ring(time, 173, 101) * .43
}

export function synthesizeEffect(effect: Effect, rate: number) {
  const sound = sounds[effect]
  const samples = new Float32Array(Math.round(sound.seconds * rate))
  let seed = 19433
  let previousNoise = 0
  let peak = 0
  for (let index = 0; index < samples.length; index++) {
    const time = index / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    const grit = noise - previousNoise * .7
    previousNoise = noise
    const fade = effect === 'perfect'
      ? Math.max(0, Math.min(1, time / .0002, (.073 - time) / .008))
      : Math.min(1, time / .0004, (sound.seconds - time) / .014)
    const sample = Math.tanh(sound.sample(time, grit)) * fade
    samples[index] = sample
    peak = Math.max(peak, Math.abs(sample))
  }
  const normalize = sound.peak / peak
  for (let index = 0; index < samples.length; index++) samples[index] *= normalize
  return samples
}

export function makeSoundEffects(context: AudioContext, output: AudioNode, music: AudioParam) {
  const rate = context.sampleRate
  const buffers = new Map<PlaybackEffect, AudioBuffer>()
  for (const effect of Object.keys(sounds) as Effect[]) {
    const samples = synthesizeEffect(effect, rate)
    const buffer = context.createBuffer(1, samples.length, rate)
    buffer.getChannelData(0).set(samples)
    buffers.set(effect, buffer)
  }
  buffers.set('critical', buffers.get('perfect')!)
  const ready = Promise.all(Object.entries(hitClips).map(async ([effect, file]) => {
    try {
      const response = await fetch(`/sfx/nov30-PERFECT-${file}.wav`)
      if (!response.ok) return
      const buffer = await context.decodeAudioData(await response.arrayBuffer())
      buffers.set(effect as PlaybackEffect, buffer)
    } catch { /* Keep the synthesized sound if the recording cannot be decoded. */ }
  }))

  const play = (effect: PlaybackEffect) => {
    if (context.state !== 'running') return
    if (Object.hasOwn(hitClips, effect)) {
      const now = context.currentTime
      music.cancelScheduledValues(now)
      music.setValueAtTime(music.value, now)
      music.linearRampToValueAtTime(.45, now + .003)
      music.setValueAtTime(.45, now + .036)
      music.linearRampToValueAtTime(1, now + .14)
    }
    const source = context.createBufferSource()
    source.buffer = buffers.get(effect)!
    source.connect(output)
    source.onended = () => source.disconnect()
    source.start()
  }
  return { play, ready }
}
