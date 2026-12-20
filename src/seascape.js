// Relative to the published page, including GitHub Pages project subpaths.
const coasts = [
  { file: 'harbour', rate: 1, level: 0.70, cutoff: 11000 },
  { file: 'kelp', rate: 0.89, level: 0.26, cutoff: 3100 },
  { file: 'tide', rate: 1.08, level: 0.46, cutoff: 7900 },
  { file: 'ocean', rate: 0.94, level: 0.46, cutoff: 9500 },
  { file: 'ocean', rate: 0.69, level: 0.36, cutoff: 1350 }
]

function fieldRecordings(ctx, sea, birds, whales, gain) {
  const clips = new Map()
  function load(name) {
    if (clips.has(name)) return
    clips.set(name, null)
    fetch(new URL('audio/' + name + '.mp3', document.baseURI))
      .then(response => {
        if (!response.ok) throw Error(response.status)
        return response.arrayBuffer()
      })
      .then(data => ctx.decodeAudioData(data))
      .then(buffer => clips.set(name, buffer))
      .catch(() => console.warn('Recording unavailable:', name))
  }
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = -3
  filter.connect(sea)
  function source(name, rate) {
    const node = ctx.createBufferSource()
    node.buffer = clips.get(name)
    node.playbackRate.value = rate
    return node
  }
  let previous, loop, level, nextBird, nextSong, bird = 'gull', song
  return (stage, wet, tide, proximity) => {
    const coast = coasts[stage]
    const t = ctx.currentTime
    if (stage !== previous) {
      if (loop) {
        level.gain.setTargetAtTime(0, t, 0.22)
        loop.stop(t + 1.6)
        loop = null
      }
      if (song) { song.stop(t + 1.5); song = null }
      previous = stage
      load(coast.file)
      if (stage === 0) { load('gull'); load('tern') }
      if (stage === 3) load('whale')
      nextBird = t + 2
      nextSong = t
    }
    if (!loop && clips.get(coast.file)) {
      loop = source(coast.file, coast.rate)
      loop.loop = true
      level = gain(filter)
      loop.connect(level)
      loop.start()
    }
    // Water muffles treble first. Keep a faint wash below the surface.
    filter.frequency.setTargetAtTime(200 * Math.pow(coast.cutoff / 200, 1 - wet), t, 0.29)
    if (loop) {
      const ebb = stage === 2 ? 0.73 + 0.44*tide : 1
      level.gain.setTargetAtTime(coast.level * ebb * (1 - wet*0.91), t, 0.36)
    }
    if (stage === 0 && wet < 0.15 && t >= nextBird && clips.get(bird)) {
      const call = source(bird, 0.97 + 0.06*Math.random())
      const pan = ctx.createStereoPanner()
      pan.pan.value = Math.random()*1.4 - 0.7
      call.connect(pan).connect(birds)
      call.start()
      bird = bird === 'gull' ? 'tern' : 'gull'
      nextBird = t + 10 + 11*Math.random()
    }
    if (stage === 3 && wet > 0.4 && proximity > 0.05 && t >= nextSong && clips.get('whale')) {
      song = source('whale', 1)
      song.connect(whales)
      song.start()
      nextSong = t + song.buffer.duration + 4 + 6*Math.random()
    }
    return Boolean(loop)
  }
}

// Real-time synthesis. All envelopes use the audio clock, independent of game speed.
export function createSeascape(ctx) {
  const gain = (out, level = 0) => {
    const g = ctx.createGain()
    g.gain.value = level
    g.connect(out)
    return g
  }
  const master = gain(ctx.destination)
  const sea = gain(master), birds = gain(sea), breath = gain(sea)
  const direction = ctx.createStereoPanner()
  direction.connect(sea)
  const whales = gain(direction)
  const recordings = fieldRecordings(ctx, sea, birds, whales, gain)
  const buffer = ctx.createBuffer(2, ctx.sampleRate * 5, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  function wash(type, hz, rate) {
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
    src.buffer = buffer
    src.loop = true
    src.playbackRate.value = rate
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = 0.65
    const volume = gain(sea)
    src.connect(filter).connect(volume)
    src.start()
    return volume
  }
  const surf = wash('lowpass', 510, 0.91)
  const foam = wash('bandpass', 2150, 1.17)
  const deep = wash('lowpass', 170, 0.78)
  const current = wash('bandpass', 390, 1.04)

  function voice(bus, delay, length, pitches, level, pan, attack = 0.16) {
    const start = ctx.currentTime + delay
    const osc = ctx.createOscillator(), stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    const env = gain(stereo)
    stereo.connect(bus)
    osc.connect(env)
    const curve = new Float32Array(96)
    for (let i = 0; i < curve.length; i++) {
      const u = i / curve.length * (pitches.length - 1)
      const k = Math.floor(u), a = u - k
      curve[i] = pitches[k] + (pitches[k+1] - pitches[k]) * a*a*(3-2*a)
    }
    osc.frequency.setValueCurveAtTime(curve, start, length)
    env.gain.setValueAtTime(0, start)
    env.gain.linearRampToValueAtTime(level, start + length * attack)
    env.gain.linearRampToValueAtTime(level * 0.52, start + length * (attack + 0.24))
    env.gain.exponentialRampToValueAtTime(0.00001, start + length)
    osc.start(start)
    osc.stop(start + length)
  }
  function bubbles(count) {
    for (let i = 0; i < count; i++) {
      const f = 260 + Math.random()**2*1120
      voice(breath, Math.random()*0.82, 0.06 + Math.random()*0.13,
        [f, f*1.21, f*1.33], 0.017 + Math.random()*0.021, Math.random()-0.5, 0.05)
    }
  }
  const fade = (node, value, time = 0.12) => node.gain.setTargetAtTime(value, ctx.currentTime, time)
  let chapter, nextBreath, submerged = false, plunge = -10
  function update({stage, wet, speed, slam, swell, proximity, pan}) {
    const t = ctx.currentTime
    if (stage !== chapter) {
      chapter = stage
      nextBreath = t
      submerged = false
      plunge = -10
    }
    if (!submerged && wet > 0.68) {
      submerged = true
      plunge = t
      bubbles(18)
      nextBreath = t + 3.8
    } else if (wet < 0.25) submerged = false
    const flow = Math.min(1, speed / 7)
    const tide = 0.5 + 0.32*Math.sin(t*1.03) + 0.18*Math.sin(t*1.73)
    const air = 1-wet
    const surge = Math.exp(-(t-plunge)*3)
    fade(sea, 1, 0.3)
    const live = recordings(stage, wet, tide, proximity)
    const washLevel = live ? 0.16 : 1
    fade(surf, air*(0.16+0.19*tide)*swell*washLevel + 0.32*surge, 0.28)
    fade(foam, air*((0.015 + 0.055*tide*tide*swell)*washLevel + 0.028*flow + 0.16*slam), 0.085)
    fade(deep, wet*(0.27+0.08*tide), 0.31)
    fade(current, wet*(0.027 + flow*0.12 + surge*0.38))
    fade(birds, stage === 0 ? 0.48*air*air : 0, 0.15)
    fade(breath, wet)
    fade(whales, stage === 3 ? 0.69*wet*proximity : 0, 0.38)
    direction.pan.setTargetAtTime(pan, t, 0.18)
    if (submerged && stage !== 4 && t >= nextBreath) {
      bubbles(5 + Math.floor(flow*5))
      nextBreath = t + 4 + Math.random()*2.5
    }
  }
  return {
    master, update,
    quiet: () => fade(sea, 0),
    setVolume: value => fade(master, value, 0.035)
  }
}
