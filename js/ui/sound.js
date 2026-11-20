// Sound, music, phone vibration, the frames-per-second counter and button "juice" (bible section 1).
//
// REAL SOUNDS since big job 3: docs/SOUND_LIST.md lists every file and where it came from. Each is fetched the
// first time it's needed, so nothing loads before the player taps. While one is on its way (or if it can't
// load) a short tone made by the browser stands in, so a press is never silent.
// Music and ambience are long, so they play from the file itself, which takes far less memory than a decoded
// sound. If the music can't load, the old quiet generated chords play instead.
// Sound only starts after the first tap, as phones require.
(function (PE) {
  // Job 24: Mute silences everything and stays on until it's switched off (the volume sliders keep their places).
  const settings = () => { const s = PE.App.state.settings; return s.muted ? { ...s, sound: 0, music: 0 } : s; };

  // The stand-in tones: [ [frequency Hz, start s, length s, wave], ... ]
  // Job 39: every sound has a file now (Aaron's, or an old one until he makes it): the tones only stand in while it loads.
  const TONE_ONLY = new Set();
  const TONES = {
    tap: [[660, 0, 0.05, 'triangle']],
    // Job 18: the pump's gurgle and the sprinklers' whoosh. Made from tones only: there are no sound files for them yet.
    pump: [[320, 0, 0.05, 'sine'], [230, 0.045, 0.06, 'sine'], [360, 0.1, 0.05, 'sine']],
    spray: [[880, 0, 0.08, 'sine'], [660, 0.06, 0.1, 'sine'], [990, 0.14, 0.12, 'sine']],
    button: [[660, 0, 0.05, 'triangle']],
    upgrade: [[523, 0, 0.07, 'triangle'], [784, 0.06, 0.1, 'triangle']],
    plant: [[440, 0, 0.06, 'sine']],
    harvest: [[392, 0, 0.06, 'sine'], [587, 0.05, 0.12, 'sine']],
    collect: [[784, 0, 0.06, 'triangle'], [1047, 0.05, 0.1, 'triangle']],
    celebrate: [[523, 0, 0.1, 'triangle'], [659, 0.09, 0.1, 'triangle'], [784, 0.18, 0.1, 'triangle'], [1047, 0.27, 0.22, 'triangle']],
    helper: [[880, 0, 0.05, 'sine'], [1175, 0.05, 0.08, 'sine']],
    error: [[196, 0, 0.12, 'square']],
  };
  // Job 39: how loud each plays, times the Sound slider. The files are all even (-18 LUFS), and these keep every sound
  // effect no louder than the music at the same slider setting (music plays at 0.45 of its slider, at -16 LUFS).
  const LOUDNESS = { tap: 0.3, button: 0.4, panelOpen: 0.35, panelClose: 0.3, reveal: 0.45, plant: 0.5, helper: 0.45, harvest: 0.5, harvestDrop: 0.45, matchPop: 0.45, matchSwap: 0.4, pump: 0.5, spray: 0.45 };
  const LOUD_DEFAULT = 0.55;
  // Loops (Aaron's, made seamless by the tool), played from memory so they never click where they go round. Quiet:
  // the map's town bed, customers murmuring near your shops, and the grow rooms' fan and light hum.
  const LOOP_LEVEL = { ambience: 0.3, chatter: 0.22, fan: 0.16, hum: 0.12 };
  const CHORDS = [[220, 277, 330], [196, 247, 294], [175, 220, 262], [196, 247, 330]];
  const FIRST_TO_FETCH = ['tap', 'button', 'plant', 'harvest', 'collect', 'error', 'panelOpen'];

  // ---- Job 35: Aaron's own music (data/music.js, made by tools/import_music.js) ---------------------------------------
  // Three moods: 'title' (the title screen), 'event' (the Event Hub and Bud Match) and 'play' (everything else: the map,
  // rooms and menus), which shuffles the playlist, never the same track twice in a row, with a 3 second crossfade from
  // one to the next. Each track is fetched the first time it plays (about 1 MB). Short sounds duck it for a moment.
  const FADE = 3;
  const Music = {
    bus: null,       // every track goes through this, so a short sound can duck them all
    cur: null,       // { id, el, gain, url }
    old: [],         // fading out
    mood: 'play',
    lastId: null,
    failed: new Set(),
    level: 0,
    log: [],         // what played, for the check and the tester
    data: () => PE.Data.music || null,
    ext() {
      if (Music._ext) return Music._ext;
      const a = document.createElement('audio');
      Music._ext = a.canPlayType && a.canPlayType('audio/ogg; codecs="opus"') ? 'ogg' : 'm4a';
      return Music._ext;
    },
    list(mood) {
      const D = Music.data();
      if (!D) return [];
      const want = mood === 'title' ? 'title' : mood === 'event' ? 'event' : 'playlist';
      return D.tracks.filter((t) => t.use === want && !Music.failed.has(t.id));
    },
    usable() { return !!Music.data() && location.protocol !== 'file:' && Music.list('play').length > 0; },   // (opened as a file, nothing can be fetched)
    pick(mood) {
      const all = Music.list(mood).length ? Music.list(mood) : Music.list('play');
      if (!all.length) return null;
      const fresh = all.filter((t) => t.id !== Music.lastId);
      const from = fresh.length ? fresh : all;
      return from[Math.floor(Math.random() * from.length)];
    },
    setMood(mood) {
      if (Music.mood === mood) return;
      Music.mood = mood;
      // Already playing something that belongs here: carry on.
      if (Music.cur && Music.list(mood).some((t) => t.id === Music.cur.id)) return;
      if (Music.cur) Music.next();
    },
    // Returns true while Aaron's music is in charge (false: use the old loop).
    sync(level) {
      if (!Music.usable() || !Sound.ctx) return false;
      const on = level > 0 && !document.hidden && !PE.Native.away;
      Music.level = level;
      if (!Music.bus) { Music.bus = Sound.ctx.createGain(); Music.bus.connect(Sound.ctx.destination); }
      Music.bus.gain.setTargetAtTime(on ? level : 0, Sound.ctx.currentTime, 0.25);
      if (on && !Music.cur && !Music.loading) Music.next();
      if (Music.cur) {
        if (on && Music.cur.el.paused) Music.cur.el.play().catch(() => {});
        else if (!on && !Music.cur.el.paused) Music.cur.el.pause();
      }
      return true;
    },
    // The next track, crossfading from the one playing.
    next() {
      const t = Music.pick(Music.mood);
      if (!t) return;
      Music.loading = t.id;
      fetch(`assets/music/${t.id}.${Music.ext()}`)
        .then((r) => { if (!r.ok) throw new Error('missing'); return r.blob(); })
        .then((blob) => {
          if (Music.loading !== t.id) return;
          Music.loading = null;
          const url = URL.createObjectURL(blob);
          const el = new Audio(url);
          const gain = Sound.ctx.createGain();
          gain.gain.value = 0;
          Sound.ctx.createMediaElementSource(el).connect(gain).connect(Music.bus);
          const prev = Music.cur;
          Music.cur = { id: t.id, el, gain, url };
          Music.lastId = t.id;
          Music.log.push(t.id);
          if (Music.log.length > 30) Music.log.shift();
          // The next one starts FADE seconds before this one ends.
          el.addEventListener('timeupdate', () => { if (Music.cur && Music.cur.el === el && el.duration && el.duration - el.currentTime < FADE && !Music.loading) Music.next(); });
          el.addEventListener('ended', () => { if (Music.cur && Music.cur.el === el) Music.next(); });
          const now = Sound.ctx.currentTime;
          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(1, now + (prev ? FADE : 1));
          if (Music.level > 0 && !document.hidden && !PE.Native.away) el.play().catch(() => {});
          if (prev) Music.fadeOut(prev);
        })
        .catch(() => { Music.failed.add(t.id); Music.loading = null; Sound.syncMusic(); });
    },
    fadeOut(tr) {
      const now = Sound.ctx.currentTime;
      tr.gain.gain.cancelScheduledValues(now);
      tr.gain.gain.setValueAtTime(tr.gain.gain.value, now);
      tr.gain.gain.linearRampToValueAtTime(0, now + FADE);
      Music.old.push(tr);
      setTimeout(() => { tr.el.pause(); URL.revokeObjectURL(tr.url); Music.old = Music.old.filter((x) => x !== tr); }, FADE * 1000 + 200);
    },
    // A short sound plays: the music dips under it for a moment.
    duck(seconds) {
      if (!Music.bus || !(Music.level > 0)) return;
      const now = Sound.ctx.currentTime;
      const g = Music.bus.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(Music.level * 0.55, now + 0.05);
      g.setTargetAtTime(Music.level, now + Math.min(1.2, seconds + 0.1), 0.25);
    },
  };

  const Sound = {
    ctx: null,
    last: {},
    buffers: {},
    fetching: {},
    musicTimer: null,
    chord: 0,
    onMap: false,
    tracks: {},    // music and ambience: { el, gain, failed }
    played: [],    // the last few, for the automatic check
    ext() {
      if (Sound._ext) return Sound._ext;
      const probe = document.createElement('audio');
      Sound._ext = probe.canPlayType && probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
      return Sound._ext;
    },
    unlock() {
      if (Sound.ctx) { if (Sound.ctx.state === 'suspended') Sound.ctx.resume().catch(() => {}); Sound.syncMusic(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { Sound.ctx = new AC(); } catch (e) { return; }
      FIRST_TO_FETCH.forEach((n) => Sound.fetchSound(n));
      Sound.syncMusic();
    },
    fetchSound(name) {
      if (Sound.buffers[name] || Sound.fetching[name] || !Sound.ctx || location.protocol === 'file:') return;
      Sound.fetching[name] = true;
      fetch(`assets/audio/${name}.${Sound.ext()}`)
        .then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
        .then((data) => Sound.ctx.decodeAudioData(data))
        .then((buffer) => { Sound.buffers[name] = buffer; })
        .catch(() => { /* the tone keeps standing in */ });
    },
    tone(freq, at, len, wave, vol) {
      const c = Sound.ctx;
      const o = c.createOscillator(), gn = c.createGain();
      o.type = wave; o.frequency.value = freq;
      const t0 = c.currentTime + at;
      gn.gain.setValueAtTime(0.0001, t0);
      gn.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.015, len / 3));
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(gn).connect(c.destination);
      o.start(t0); o.stop(t0 + len + 0.02);
    },
    gainOf: (name) => (LOUDNESS[name] !== undefined ? LOUDNESS[name] : LOUD_DEFAULT),
    loopLevel: (name) => LOOP_LEVEL[name] || 0,
    // opts.rate: a little higher or lower (Bud Match's pops vary per match).
    play(name, opts = {}) {
      const vol = settings().sound;
      if (!Sound.ctx || !(vol > 0) || document.hidden || PE.Native.away) return;
      const now = performance.now();
      if (now - (Sound.last[name] || 0) < 70) return;   // a burst of the same sound plays once
      Sound.last[name] = now;
      Sound.played.push(name);
      if (Sound.played.length > 40) Sound.played.shift();
      const buffer = Sound.buffers[name];
      if (buffer) {
        const src = Sound.ctx.createBufferSource(), gn = Sound.ctx.createGain();
        src.buffer = buffer;
        if (opts.rate) src.playbackRate.value = opts.rate;
        gn.gain.value = vol * Sound.gainOf(name);
        src.connect(gn).connect(Sound.ctx.destination);
        src.start();
        Music.duck(buffer.duration);
        return;
      }
      if (!TONE_ONLY.has(name)) Sound.fetchSound(name);
      for (const [f, at, len, wave] of TONES[name] || []) Sound.tone(f, at, len, wave, 0.12 * vol);
    },
    // A long looping file. Fetched whole first: that also makes it work from the offline copy.
    track(name) {
      if (Sound.tracks[name]) return Sound.tracks[name];
      const tr = Sound.tracks[name] = { el: null, gain: null, failed: location.protocol === 'file:' };
      if (tr.failed) return tr;
      fetch(`assets/audio/${name}.${Sound.ext()}`)
        .then((r) => { if (!r.ok) throw new Error('missing'); return r.blob(); })
        .then((blob) => {
          const el = new Audio(URL.createObjectURL(blob));
          el.loop = true;
          const gain = Sound.ctx.createGain();
          gain.gain.value = 0;
          Sound.ctx.createMediaElementSource(el).connect(gain).connect(Sound.ctx.destination);
          tr.el = el; tr.gain = gain;
          Sound.syncMusic();
        })
        .catch(() => { tr.failed = true; Sound.syncMusic(); });
      return tr;
    },
    setTrack(name, level) {
      const on = Sound.ctx && level > 0 && !document.hidden && !PE.Native.away;
      if (!on && !Sound.tracks[name]) return null;
      const tr = Sound.track(name);
      if (!tr.el) return tr;
      tr.gain.gain.setTargetAtTime(on ? level : 0, Sound.ctx.currentTime, 0.2);
      if (on && tr.el.paused) tr.el.play().catch(() => { /* phones may need one more tap: retried on the next one */ });
      else if (!on && !tr.el.paused) tr.el.pause();
      return tr;
    },
    // Called whenever a volume, the map or the screen changes, and on every tap.
    syncMusic() {
      if (!Sound.ctx) return;
      // Job 40: while a video plays (the opener has its own music), the game's music and loops wait.
      const s = Sound.hold ? { ...settings(), music: 0, sound: 0 } : settings();
      // Job 35: Aaron's own music first. The old loop (music.ogg) only if his tracks are missing or none will load.
      const own = Music.sync(s.music * 0.45);
      const tr = own ? null : Sound.setTrack('music', s.music * 0.45);
      if (own && Sound.tracks.music) Sound.setTrack('music', 0);
      // Job 39: the map's town bed and customers near your shops; the grow rooms' fan and hum.
      Sound.setLoop('ambience', Sound.onMap ? s.sound * LOOP_LEVEL.ambience : 0);
      Sound.setLoop('chatter', Sound.onMap ? s.sound * LOOP_LEVEL.chatter * Sound.shopsNear : 0);
      Sound.setLoop('fan', Sound.inGrowRoom ? s.sound * LOOP_LEVEL.fan : 0);
      Sound.setLoop('hum', Sound.inGrowRoom ? s.sound * LOOP_LEVEL.hum : 0);
      // The generated chords only if the real music file can't be had.
      const chords = !!(tr && tr.failed) && s.music > 0 && !document.hidden && !PE.Native.away;
      if (chords && !Sound.musicTimer) {
        const step = () => {
          const v = settings().music * 0.035;
          for (const f of CHORDS[Sound.chord % CHORDS.length]) Sound.tone(f, 0, 3.6, 'sine', v);
          Sound.chord++;
        };
        step();
        Sound.musicTimer = setInterval(step, 3800);
      } else if (!chords && Sound.musicTimer) { clearInterval(Sound.musicTimer); Sound.musicTimer = null; }
    },
    setOnMap(on) { Sound.onMap = on; Sound.syncMusic(); },
    setGrowRoom(on) { Sound.inGrowRoom = on; Sound.syncMusic(); },
    // How close the map's camera is to one of your shops (0 to 1): the customers' murmur follows it.
    setShopsNear(k) { if (Math.abs((Sound.shopsNear || 0) - k) < 0.04) return; Sound.shopsNear = k; Sound.syncMusic(); },
    shopsNear: 0,
    inGrowRoom: false,
    loops: {},     // name: { buffer, src, gain, level, failed, fetching }
    // A seamless loop from memory (job 39). level 0 fades it out and stops it.
    setLoop(name, level) {
      const on = Sound.ctx && level > 0 && !document.hidden && !PE.Native.away;
      const L = Sound.loops[name] || (Sound.loops[name] = { level: 0, failed: location.protocol === 'file:' });
      L.level = on ? level : 0;
      if (!Sound.ctx) return;
      if (on && !L.buffer && !L.fetching && !L.failed) {
        L.fetching = true;
        fetch(`assets/audio/${name}.${Sound.ext()}`)
          .then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
          .then((d) => Sound.ctx.decodeAudioData(d))
          .then((b) => { L.buffer = b; L.fetching = false; Sound.setLoop(name, L.level); })
          .catch(() => { L.failed = true; L.fetching = false; });
        return;
      }
      if (!L.buffer) return;
      if (on && !L.src) {
        L.gain = Sound.ctx.createGain();
        L.gain.gain.value = 0;
        L.gain.connect(Sound.ctx.destination);
        L.src = Sound.ctx.createBufferSource();
        L.src.buffer = L.buffer;
        L.src.loop = true;
        // Where the loop really ends (the file has a little more after it that's never played, job 39).
        const info = (PE.Data.sounds || []).find((x) => x.id === name);
        if (info && info.loopEnd && info.loopEnd < L.buffer.duration) { L.src.loopStart = info.loopStart || 0; L.src.loopEnd = info.loopEnd; }
        L.src.connect(L.gain);
        L.src.start();
      }
      if (L.gain) L.gain.gain.setTargetAtTime(L.level, Sound.ctx.currentTime, 0.4);
      if (!on && L.src) {
        const src = L.src, gain = L.gain;
        L.src = null; L.gain = null;
        setTimeout(() => { try { src.stop(); } catch (e) { /* already stopped */ } gain.disconnect(); }, 1500);
      }
    },
    loopPlaying: (name) => !!(Sound.loops[name] && Sound.loops[name].src && Sound.loops[name].level > 0),
    // The tester's sound list: plays one now, whatever the 70 ms rule says.
    preview(name) { Sound.unlock(); Sound.last[name] = 0; if (Sound.buffers[name]) Sound.play(name); else { Sound.fetchSound(name); setTimeout(() => { Sound.last[name] = 0; Sound.play(name); }, 500); } },
  };

  // ---- Phone vibration. Adapted from Aaron's canvas management series (core/Haptics.js). -----------------
  const Haptics = {
    count: 0,
    buzz(pattern) {
      if (settings().haptics === false) return;
      Haptics.count++;
      try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* not allowed here */ }
    },
    light() { Haptics.buzz(12); },
    medium() { Haptics.buzz(28); },
    strong() { Haptics.buzz([40, 50, 90]); },
  };
  PE.Haptics = Haptics;

  // ---- Frames per second, for checking speed on a phone (Settings) ------------------------------------
  const Fps = {
    timer: null,
    sync() {
      const el = document.getElementById('fps');
      const on = settings().showFps;
      el.hidden = !on;
      if (on && !Fps.timer && !PE.App.game) { setTimeout(Fps.sync, 300); return; }   // the game isn't made yet
      if (on && !Fps.timer) {
        // Counts pictures really drawn (the screen refresh rate can be higher when the room is idle).
        let frames = 0, last = performance.now(), worst = 0, prev = performance.now();
        Fps.count = () => { frames++; const n = performance.now(); worst = Math.max(worst, n - prev); prev = n; };
        PE.App.game.events.on('postrender', Fps.count);
        Fps.timer = setInterval(() => {
          const game = PE.App.game;
          const now = performance.now();
          const fps = (frames * 1000) / (now - last);
          frames = 0; last = now;
          const mem = performance.memory ? ` · ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : '';
          const active = game.scene.getScenes(true).length ? '' : ' (room paused)';
          el.textContent = `${Math.round(fps)} fps · slowest ${Math.round(worst)} ms${mem}${active}`;
          worst = 0;
        }, 1000);
      } else if (!on && Fps.timer) { clearInterval(Fps.timer); Fps.timer = null; PE.App.game.events.off('postrender', Fps.count); }
    },
  };

  // ---- Look and feel switches ---------------------------------------------------------------------------
  function applyLook() {
    const s = settings();
    const root = document.documentElement;
    root.classList.toggle('big-text', !!s.bigText);
    root.classList.toggle('calm', !!(s.reducedMotion || s.lowPower));
    root.classList.toggle('cb', !!s.colourBlind);
    Fps.sync();
    Sound.syncMusic();
  }

  PE.Sound = Sound;
  PE.Music = Music;
  PE.Fps = Fps;
  // Redraws the grow room (after a theme or colour-blind change), even while it waits behind a menu.
  function redrawRoom() {
    const sc = PE.App.game && PE.App.game.scene.getScene('garage');
    if (sc && (sc.scene.isActive() || sc.scene.isSleeping())) { const wasAsleep = sc.scene.isSleeping(); sc.scene.restart(sc.scene.settings.data); if (wasAsleep) sc.events.once('create', () => sc.scene.sleep()); }
  }
  PE.Look = { apply: applyLook, redrawRoom };

  PE.Look.init = () => {
    const g = PE.App.g;
    // Sounds and vibration from what happens in the game.
    let lastHarvestBuzz = 0;
    g.on((type, e) => {
      if (type === 'harvest') {
        Sound.play('harvest');
        if (performance.now() - lastHarvestBuzz > 150) { lastHarvestBuzz = performance.now(); Haptics.light(); }
      } else if (type === 'levelUp') { Sound.play('levelup'); Haptics.strong(); }
      else if (type === 'celebrate') { if (!e || e.kind !== 'station') Sound.play('celebrate'); }
      else if (type === 'helperSay') Sound.play('helper');
      else if (type === 'purchased') Sound.play('upgrade');
      else if (type === 'festivalStarted') Sound.play('festival');
      else if (type === 'offlineClaimed') { Sound.play('collect'); Haptics.medium(); }
      // Job 39: gems gained (a crystal chime), never on spending them.
      else if (type === 'currency' && e.cur === 'rainbowGems') {
        const now = BigInt(g.state.currencies.rainbowGems);
        if (Sound.lastGems !== undefined && now > Sound.lastGems) Sound.play('gem');
        Sound.lastGems = now;
      }
    });
    Sound.lastGems = BigInt(g.state.currencies.rainbowGems);
    const spend = g.spend;
    g.spend = (...a) => { const ok = spend(...a); if (ok) Sound.play('upgrade'); return ok; };
    // Collecting and planting aren't events of their own, so these listen in on the actions themselves.
    const after = (obj, key, fn) => { const was = obj[key]; obj[key] = (...a) => { const r = was.apply(obj, a); fn(r); return r; }; };
    const collected = (r) => { if (r && r.ok) { Sound.play('collect'); Haptics.medium(); } };
    after(g.grow, 'plant', (r) => { if (r) Sound.play('plant'); });
    after(g.map, 'collect', collected);
    after(g.map, 'claimGift', (r) => { if (r && r.ok) { Sound.play('gift'); Haptics.medium(); } });
    after(g.business, 'claimLine', collected);
    after(g.business, 'claimRoute', collected);
    after(g.calendar, 'claim', collected);
    // Job 24: the VIP order paid, the weekly event prizes, a Bud Match level won or lost, a free seed pack.
    if (g.meta.claimVip) after(g.meta, 'claimVip', (r) => { if (r && r.ok) { Sound.play('rare'); Haptics.medium(); } });
    if (g.eventHub) after(g.eventHub, 'claimMilestone', (r) => { if (r && r.ok) { Sound.play('chest'); Haptics.medium(); } });
    if (g.eventHub) after(g.eventHub, 'finish', (r) => { if (r && r.ok) Sound.play(r.newStars || r.text ? 'celebrate' : 'collect'); });
    if (g.lounge) after(g.lounge, 'place', (r) => { if (r && r.ok) Sound.play('upgrade'); });
    const toast = PE.Dom.toast.bind(PE.Dom);
    PE.Dom.toast = (text, kind, iconId) => { if (/^Not |^No more|switched off/.test(text)) Sound.play('error'); toast(text, kind, iconId); };

    // Every tap: unlock sound (phones need a tap first) and a click on buttons.
    window.addEventListener('pointerdown', (e) => {
      Sound.unlock();
      if (!e.target.closest) return;
      if (e.target.closest('#ui .btn, #ui .chest')) Sound.play('button');
      else if (e.target.closest('#ui button, #ui [data-act]')) Sound.play('tap');
    }, true);
    document.addEventListener('visibilitychange', () => Sound.syncMusic());
    applyLook();
  };
})(globalThis.PE = globalThis.PE || {});
