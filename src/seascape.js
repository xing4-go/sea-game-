// Real-time synthesis. All envelopes use the audio clock, independent of game speed.
export function createSeascape(ctx) {
  const gain = (out, level = 0) => {
    const g = ctx.createGain()
    g.gain.value = level
    g.connect(out)
    return g
  }
  const master = gain(ctx.destination, 0.85)
  const sea = gain(master), birds = gain(sea), breath = gain(sea)
  const direction = ctx.createStereoPanner()
  direction.connect(sea)
  const whales = gain(direction)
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

  // Curved pitch contours and a soft attack keep wildlife distinct from UI notes.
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
  function flock(stage) {
    const pan = Math.random() * 1.4 - 0.7
    const high = stage === 2
    const pitch = [1, 0.74, 1.65, 0.82][stage] * (0.94 + Math.random() * 0.12)
    for (let i = 0; i < (high ? 4 : 2); i++) {
      const f = pitch * (1 - 0.056*i)
      const contour = high ? [1040,1620,1340,1180] : [720,1100,1040,890,580,510]
      for (const h of [1,2,3]) {
        voice(birds, i*(high ? 0.23 : 0.69), high ? 0.24 : 0.85,
          contour.map(v => f*v*h), 0.046/(h*h), pan + i*0.06, 0.28)
      }
    }
  }
  function song() {
    const key = 0.87 + Math.random()*0.23
    for (const [delay, length, pitch] of [
      [0, 4.6, [103,126,171,196,193,182,147,113]],
      [2.8, 4.9, [220,207,152,136,132,105,92]]
    ]) {
      for (const h of [1,2,3,4]) {
        voice(whales, delay, length, pitch.map(f => f*h*key), 0.108/h, 0, 0.32)
      }
      voice(whales, delay+0.63, length+0.9, pitch.map(f => f*key*1.012), 0.035, -0.25, 0.36)
    }
  }
  function bubbles(count) {
    for (let i = 0; i < count; i++) {
      const f = 260 + Math.random()**2*1120
      voice(breath, Math.random()*0.82, 0.06 + Math.random()*0.13,
        [f, f*1.21, f*1.33], 0.017 + Math.random()*0.021, Math.random()-0.5, 0.05)
    }
  }
  const fade = (node, value, time = 0.12) => node.gain.setTargetAtTime(value, ctx.currentTime, time)
  let chapter, nextBird, nextSong, nextBreath, submerged = false, plunge = -10
  function update({stage, wet, speed, slam, swell, proximity, pan}) {
    const t = ctx.currentTime
    if (stage !== chapter) {
      chapter = stage
      nextBird = t + 2.2
      nextSong = nextBreath = t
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
    fade(surf, air*(0.16+0.19*tide)*swell + 0.32*surge)
    fade(foam, air*(0.015 + 0.055*tide*tide*swell + 0.043*flow + 0.21*slam), 0.055)
    fade(deep, wet*(0.27+0.08*tide))
    fade(current, wet*(0.027 + flow*0.12 + surge*0.38))
    fade(birds, stage === 4 ? 0 : air*air)
    fade(breath, wet)
    fade(whales, stage === 3 ? wet*proximity : 0, 0.4)
    direction.pan.setTargetAtTime(pan, t, 0.18)
    if (air > 0.8 && stage < 4 && t >= nextBird) {
      flock(stage)
      nextBird = t + 10 + Math.random()*15
    }
    if (submerged && stage !== 4 && t >= nextBreath) {
      bubbles(5 + Math.floor(flow*5))
      nextBreath = t + 4 + Math.random()*2.5
    }
    if (stage === 3 && wet > 0.6 && proximity > 0.05 && t >= nextSong) {
      song()
      nextSong = t + 12 + Math.random()*7
    }
  }
  return {
    master, update,
    quiet: () => fade(sea, 0),
    mute: value => fade(master, value ? 0 : 0.85, 0.025)
  }
}
