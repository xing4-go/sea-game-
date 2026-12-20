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
  function mix(stage, wet, tide, proximity) {
    const coast = coasts[stage]
    const t = ctx.currentTime
    if (stage !== previous) {
      if (stage !== 4) for (const name of ['regulator','exhale']) load(name)
      if (loop) {
        level.gain.setTargetAtTime(0, t, 0.22)
        loop.stop(t + 1.6)
        loop = null
      }
      if (song) { song.stop(t + 1.5); song = null }
      previous = stage
      load(coast.file)
      if (stage === 0) { load('gull'); load('tern') }
      if (stage === 3) load('humpback-echo')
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
      const transmission = stage === 3 ? 1-wet : 1-wet*0.91
      level.gain.setTargetAtTime(coast.level * ebb * transmission, t, 0.36)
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
    if (stage === 3 && wet > 0.4 && proximity > 0.05 && t >= nextSong && clips.get('humpback-echo')) {
      song = source('humpback-echo', 1)
      song.connect(whales)
      song.start()
      nextSong = t + song.buffer.duration + 6 + 7*Math.random()
    }
    return Boolean(loop)
  }
  return { mix, load, source, clips }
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
  const {mix,load,source,clips} = fieldRecordings(ctx, sea, birds, whales, gain)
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
  const wind = wash('bandpass', 840, 0.67)
  const motor = gain(sea), rigging = gain(sea)
  const motorNoise = wash('bandpass', 190, 0.81)
  const rotors = [1, 2.02, 3.96, 7.95].map((ratio,i) => {
    const osc = ctx.createOscillator()
    osc.connect(gain(motor,[0.029,0.014,0.007,0.003][i]))
    osc.start()
    return {osc,ratio}
  })
  function sonar(range = 12, bearing = 0) {
    const delay = 0.22 + Math.min(40,range)*0.024
    const amplitude = 0.046 / (1 + range*0.045)
    voice(motor,0,0.86,[960,955,949],0.085,0,0.012)
    voice(motor,0,0.31,[1920,1900],0.016,0,0.018)
    voice(motor,delay,1.35,[944,917,889],amplitude,bearing,0.035)
    voice(motor,delay+0.31,1.72,[478,459,430],amplitude*.52,-bearing,0.07)
  }

  function loopClip(name, bus) {
    const volume = gain(bus)
    let node
    return (value, rate) => {
      if (!node && value > 0) {
        load(name)
        if (!clips.get(name)) return
        node = source(name,rate)
        node.loop = true
        node.connect(volume)
        node.start()
      }
      if (node) {
        fade(volume,value,0.26)
        node.playbackRate.setTargetAtTime(rate,ctx.currentTime,0.55)
      }
    }
  }
  const hull = loopClip('wake',rigging)
  const lungs = loopClip('regulator',breath)
  function play(name, bus, rate, level, pan=0) {
    if (!clips.get(name)) return
    const clip = source(name,rate), stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    clip.connect(stereo).connect(gain(bus,level))
    clip.start()
  }

  // Short stick-slip pulses at two wooden resonances as the hull flexes.
  function creak(strain, side) {
    const base = 139 + 64*Math.random()
    let delay = 0
    for (let i=0;i<9;i++) {
      const f = base*(1 + 0.19*Math.sin(i*.56) + Math.random()*.075)
      const level = strain*.025*Math.sin((i+1)*Math.PI/10)
      voice(rigging,delay,.115,[f,f*.88,f*.87],level,side,.035)
      voice(rigging,delay,.069,[f*2.8,f*2.4],level*.43,side,.026)
      delay += .015+.036*Math.random()
    }
  }
  let lastRange, lastBearing
  let nextSplash=0, nextCreak=0, nextScan=0, cabin=false
  function movement({swim,stage,wet,speed,slam,swell,beat,roll,pitch,scenic,range,bearing}, t) {
    const boat = !swim && !scenic
    const diving = swim && !scenic
    const sub = diving && stage === 4
    const diver = diving && !sub
    const effort = Math.min(1,speed/3.8)
    const way = Math.min(1,speed/8)
    const loadFactor = Math.min(1,Math.abs(pitch)*2.6+Math.abs(roll)*2+slam*.82)
    fade(rigging,boat ? 1-wet : 0)
    fade(breath,diver ? wet : 0)
    fade(motor,sub ? wet : 0,0.24)
    hull(boat ? way*(.17+.11*swell)+.16*slam : 0,.78+.33*way)
    const flutter = .76+.13*Math.sin(6.3*t)+.11*Math.cos(10.4*t+Math.sin(t*4))
    fade(wind,boat ? (1-wet)*(.019*swell+.085*way+.029*loadFactor)*flutter : 0,.065)
    if (boat) {
      load('spray')
      if (slam>.23 && t>=nextSplash) {
        play('spray',rigging,.9+.21*Math.random(),.16+.25*slam,Math.sign(roll)*.29)
        nextSplash=t+.69
      }
      if (t>=nextCreak && loadFactor>.24) {
        creak(.42+.58*loadFactor,Math.sign(roll)*.36)
        nextCreak=t+3+Math.random()*4
      }
    }
    lungs(diver ? .39+.17*effort : 0,.9+.25*effort)
    if (diver) {
      load('exhale')
      if (wet>.55 && t>=nextBreath && clips.get('exhale')) {
        play('exhale',breath,.88+.18*effort,.105+.09*effort,.12)
        nextBreath=t+5.65-1.8*effort
      }
    }
    const thrust = Math.min(1,speed/4.8)
    fade(motorNoise,sub ? wet*(.06+.16*thrust) : 0)
    if (sub) {
      lastRange=range
      lastBearing=bearing
      for (const {osc,ratio} of rotors) {
        osc.frequency.setTargetAtTime((48+thrust*41+.4*Math.sin(t*3))*ratio,t,.28)
      }
      if (!cabin) nextScan=t+1.4
      if (wet>.6 && t>=nextScan) {
        sonar(range,bearing)
        nextScan=t+10
      }
    }
    cabin=sub
  }
  const fade = (node, value, time = 0.12) => node.gain.setTargetAtTime(value, ctx.currentTime, time)
  let chapter, nextBreath, submerged = false, plunge = -10
  function update(state) {
    const {stage, wet, speed, slam, swell, proximity, pan} = state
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
      if (stage !== 4 && state.swim) play('spray',breath,.76,.33)
      nextBreath = t + 3.8
    } else if (wet < 0.25) submerged = false
    const flow = Math.min(1, speed / 7)
    const tide = 0.5 + 0.32*Math.sin(t*1.03) + 0.18*Math.sin(t*1.73)
    const air = 1-wet
    const surge = Math.exp(-(t-plunge)*3)
    fade(sea, 1, 0.3)
    movement(state,t)
    const live = mix(stage, wet, tide, proximity)
    const washLevel = live ? 0.16 : 1
    fade(surf, air*(0.16+0.19*tide)*swell*washLevel + 0.32*surge, 0.28)
    fade(foam, air*((0.015 + 0.055*tide*tide*swell)*washLevel + 0.028*flow + 0.16*slam), 0.085)
    fade(deep, wet*(0.27+0.08*tide), 0.31)
    const scull = state.swim && stage !== 4 ? 0.034*Math.sin(state.beat*2) : 0
    fade(current, wet*(0.027 + flow*(0.12+scull) + surge*0.38),0.19)
    fade(birds, stage === 0 ? 0.48*air*air : 0, 0.15)
    const callLevel = stage === 3 ? 0.69*wet*proximity : 0
    const receding = stage === 3 && wet > .5 && callLevel < whales.gain.value
    fade(whales, callLevel, receding ? 1.45 : .38)
    direction.pan.setTargetAtTime(pan, t, 0.18)

  }
  return {
    master, update,
    ping: () => { sonar(lastRange,lastBearing); nextScan=ctx.currentTime+10 },
    quiet: () => fade(sea, 0),
    setVolume: value => fade(master, value, 0.035)
  }
}
