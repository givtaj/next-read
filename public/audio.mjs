// Short, synthesized court sounds. No samples, timers or autoplay.
export function createAudio() {
  let context, output, noise, muted = false, previous;

  function unlock() {
    if (muted || !globalThis.AudioContext) return;
    if (!context) {
      try {
        context = new AudioContext();
      } catch {
        return; // Gameplay also works in a restricted audio environment.
      }
      output = context.createGain();
      output.gain.value = .36;
      output.connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random()*2 - 1;
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function mute(isMuted) {
    muted = isMuted;
    if (output) output.gain.setTargetAtTime(muted ? 0 : .36, context.currentTime, .01);
  }

  // A sine sweep for resonances, or a moving band of noise for friction.
  function sound(from, to, duration, volume, delay = 0, bandwidth = 0, sustain = 0) {
    const start = context.currentTime + delay;
    const gain = context.createGain();
    let source, pitch;
    if (bandwidth) {
      source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = bandwidth;
      source.connect(filter).connect(gain);
      pitch = filter.frequency;
    } else {
      source = context.createOscillator();
      source.connect(gain);
      pitch = source.frequency;
    }
    pitch.setValueAtTime(from, start);
    pitch.exponentialRampToValueAtTime(to, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + .006);
    if (sustain) gain.gain.setValueAtTime(volume, start + sustain);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    gain.connect(output);
    source.start(start);
    source.stop(start + duration);
  }

  function bounce(strength) {
    sound(153, 66, .21, .78*strength);
    sound(324, 230, .11, .26*strength);
    sound(1600, 390, .095, .74*strength, 0, .8);
    sound(125, 68, .2, .12*strength, .056);
  }

  function catchBall(strength) {
    sound(212,119,.11,.44*strength);
    sound(2300,900,.14,.77*strength,0,.9);
  }

  function shoe(impact,side) {
    sound(115+side*7,62,.104,.18*impact);
    sound(750,255,.111,.24*impact,0,1.22);
    sound(2480+side*140,1530,.081,.21*impact,.013,1.82);
  }

  function slam() {
    // Palm impact, the breakaway spring, then the short metallic
    // decay. The net and landing sounds still come from the play.
    sound(183,64,.246,.81);
    sound(2580,487,.137,.8,0,.79);
    sound(328,176,.108,.26,.017);
    for (const [frequency,volume] of [[431,.224],[743,.162],[1143,.086]]) {
      sound(frequency,frequency*.98,.347,volume,.011);
    }
    sound(721,248,.15,.46,.082,1.33);
  }

  function update(g) {
    if (muted || !context || context.state !== 'running') return;
    const handler = g.players.find(p => p.id === g.owner);
    const speed = Math.hypot(handler.vx, handler.vy);
    const prev = previous?.game === g && previous.time <= g.time ? previous : null;
    const pass = (g.phase === 'pass' || g.phase === 'return') && !!g.flight;
    const floor = g.bounces;
    let lastStep = prev?.lastStep ?? -.5;
    const feet = handler.motion;
    const returned = g.phase === 'return';
    const catchTime = g.lastCatch;
    if (prev) {
      if (floor > prev.floor && !g.floorCross) bounce(.88+.026*speed);
      if (floor > prev.floor && g.floorCross) {
        bounce(1.22);
        sound(1620,1120,.14,.12,.02);
        sound(2850,1750,.12,.5,.04,4);
      }
      if (pass && !prev.pass && g.board?.id!==g.owner) sound(1100, 390, .21, .38, 0, .7);
      if (returned && !prev.returned && !pass) catchBall(.41);
      if (catchTime && catchTime!==prev.catchTime) catchBall(.88);
      // The motion planner owns ground contact. Use its strikes rather
      // than starting a repeating sound every time a key is pressed.
      if (handler.id===prev.id) {
        if (prev.feet.air && !feet.air) shoe(1.42,0);
        else if (!feet.air && speed>1.3) {
          for (const key of ['left','right']) {
            if (feet[key].contact && !prev.feet[key].contact) {
              shoe(.21+.106*speed,key==='left' ? -1 : 1);
            }
          }
        }
      }
      // A sharp cut or abrupt stop sets off a brief rubber chirp.
      const turn = handler.vx*prev.vx + handler.vy*prev.vy;
      if (prev.speed > 2.7 && (speed <= 2.7 || turn < prev.speed*speed*.88)
          && g.time-lastStep > .42 && prev.passes === g.passes) {
        sound(1340, 2110, .095, .09);
        sound(1890, 1570, .085, .06, .048);
        sound(2600, 1470, .15, .41, 0, 3.8);
        lastStep = g.time;
      }
      if (!prev.result && g.result) {
        if (g.clock === 0) {
          for (const frequency of [168, 172, 336, 504]) sound(frequency, frequency, .46, .11, 0, 0, .23);
        } else if (g.points) {
          if (g.dunk) slam();
          sound(2100, 530, .31, .87, 0, .85);
          sound(3900, 1300, .27, .73, .055, 1.2);
          sound(890, 550, .12, .37, .1, 1);
        } else {
          bounce(.48);
          for (const frequency of [506, 811, 1112]) sound(frequency, frequency*.99, .32, .19);
        }
      }
      if (g.result && prev.vz < 0 && g.flight?.vz >= 0) bounce(.6);
      if (g.flight?.glass && !prev.glass) {
        sound(237,103,.163,.34);
        sound(2660,1240,.091,.47,0,1.98);
      }
    }
    previous = { game:g, id:handler.id, feet, time:g.time, floor, pass, passes:g.passes,
      speed, catchTime, returned, glass:g.flight?.glass,
      vx:handler.vx, vy:handler.vy, result:g.result, vz:g.flight?.vz, lastStep };
  }

  // Only short one-shots are scheduled. Let tails (especially the horn) end.
  return { unlock, mute, update, stop() { previous = null; } };
}
