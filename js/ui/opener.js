// Job 40: Aaron's opener, and the first-shop video the first time a shop opens (once that video exists). Over the
// top, the game draws the headlines (data/opener.js). Job 55: the opener plays scene by scene (Opener.scenes, below) and
// replaces the old picture story; the first-shop video still plays as one video with a "Tap to skip" corner.
// Job 41: each plays once per NEW GAME. The save alone remembers it (state.ui.openerSeen / shopVideoSeen): a brand-new
// game starts with them set to false (js/ui/app.js), so after the save is wiped and a new game starts, it plays again.
// An older save without the flag counts as already seen. The opener plays when the player taps START on the title,
// before the guide begins. Settings has "Watch intro" to see it again any time.
// The video's sound follows Mute and the volume sliders; the game's music and loops wait while it plays. If it can't
// load or play (no file, low memory, the phone blocks it), the game simply carries on. It never blocks the game.
(function (PE) {
  // Job 40 kept a second copy in the phone's own storage that survived a wipe. Not used any more: tidied away once.
  try { localStorage.removeItem('potEmpire.videosSeen'); } catch (e) { /* no storage: nothing to tidy */ }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const Opener = {
    now: null,
    // Only a new game sets the flag to false; true, or missing (an old save), means seen.
    seen(flag) { const ui = PE.App.state.ui; return !ui || ui[flag] !== false; },
    // opts: file, lines, flag (the save's flag, null for a replay), done (called once, however it ends)
    play(opts) {
      const done = () => { if (opts.done) opts.done(); };
      if (!opts.file || Opener.now || window.__noOpener) { done(); return false; }
      const s = PE.App.state.settings;
      const el = document.createElement('div');
      el.id = 'opener';
      el.innerHTML = `<video playsinline preload="auto"></video><div class="op-line" hidden></div><button class="op-skip" hidden data-act="skip">Tap to skip</button>`;
      document.body.appendChild(el);
      const video = el.querySelector('video'), line = el.querySelector('.op-line'), skip = el.querySelector('.op-skip');
      const level = s.muted ? 0 : Math.max(s.music || 0, s.sound || 0);
      video.muted = level <= 0;
      video.volume = Math.min(1, Math.max(0, level));
      const run = Opener.now = { el, video, flag: opts.flag, shown: -1, ended: false, how: null, t0: performance.now(), skipAt: null };
      run.finish = (how) => finish(how);   // job 58b: the phone's Back ends it
      if (PE.Sound) { PE.Sound.hold = true; PE.Sound.syncMusic(); }
      let finished = false;
      const finish = (how) => {
        if (finished) return;
        finished = true;
        run.how = how;
        clearTimeout(stall);
        clearTimeout(skipT);
        if (opts.flag) { PE.App.state.ui[opts.flag] = true; if (PE.App.saveGame) PE.App.saveGame(); }
        el.classList.add('out');
        setTimeout(() => { video.pause(); video.removeAttribute('src'); video.load(); el.remove(); }, 250);
        Opener.now = null;
        Opener.last = { how, flag: opts.flag };
        if (PE.Sound) { PE.Sound.hold = false; PE.Sound.syncMusic(); }
        done();
      };
      // Never stuck: nothing playing within 5 seconds, or an error, and the game carries on.
      const stall = setTimeout(() => { if (video.readyState < 2 || video.paused) finish('stalled'); }, 5000);
      const skipT = setTimeout(() => { skip.hidden = false; run.skipAt = performance.now(); }, (PE.Data.opener.skipAfter || 1) * 1000);
      video.addEventListener('error', () => finish('error'));
      video.addEventListener('ended', () => finish('ended'));
      video.addEventListener('timeupdate', () => {
        const t = video.currentTime;
        const i = (opts.lines || []).findIndex((l) => t >= l.at && t < l.until);
        if (i === run.shown) return;
        run.shown = i;
        if (i < 0) { line.classList.remove('on'); return; }
        line.innerHTML = esc(opts.lines[i].text);
        line.hidden = false;
        line.classList.remove('on');
        void line.offsetWidth;
        line.classList.add('on');
      });
      const tap = (e) => { e.preventDefault(); e.stopPropagation(); if (!skip.hidden) finish('skipped'); };
      el.addEventListener('pointerdown', tap);
      video.src = opts.file;
      // With sound if the phone allows it; if not, silent; if not even that, carry on.
      video.play().catch(() => { video.muted = true; video.play().catch(() => finish('blocked')); });
      return true;
    },
    // Job 55: the opener, scene by scene. Each of Aaron's five clips plays a little slower (data/opener.js rate), then
    // holds on its last frame with its headline and a "Tap to continue" hint. A tap during a scene jumps to its end; a tap
    // on a held scene goes to the next. "Skip intro" (top corner, after a second) ends it all. One music track (MUS-14)
    // runs under every scene and fades at the end; the logo scene plays its sting. A clip that can't play shows its
    // picture instead (INTRO-01..04, the logo), so the story still works. It never hangs: every scene can be tapped on.
    scenes(opts) {
      const done = () => { if (opts.done) opts.done(); };
      const D = PE.Data.opener, list = (PE.Data.videos.opener && PE.Data.videos.opener.scenes) || [];
      if (!list.length || Opener.now || window.__noOpener) { done(); return false; }
      const s = PE.App.state.settings;
      const el = document.createElement('div');
      el.id = 'opener';
      el.className = 'scenes';
      el.innerHTML = '<div class="op-stage"></div><div class="op-line" hidden></div><div class="op-next" hidden>Tap to continue</div><button class="op-skip" hidden data-act="skip">Skip intro</button>';
      document.body.appendChild(el);
      const stage = el.querySelector('.op-stage'), line = el.querySelector('.op-line'), hint = el.querySelector('.op-next'), skip = el.querySelector('.op-skip');
      const run = Opener.now = { el, kind: 'scenes', video: null, at: -1, held: false, heldAt: 0, flag: opts.flag, how: null, t0: performance.now(), skipAt: null, log: [], music: null };
      const timers = [];
      const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
      let z = 0, finished = false, next = null;
      if (PE.Sound) { PE.Sound.hold = true; PE.Sound.syncMusic(); }
      // The music: one track under every scene, at the game's music level (Mute: none).
      const level = s.muted ? 0 : (s.music || 0) * 0.45;
      if (D.music && level > 0 && location.protocol !== 'file:') {
        const probe = document.createElement('audio');
        const ext = probe.canPlayType && probe.canPlayType('audio/ogg; codecs="opus"') ? 'ogg' : 'm4a';
        const a = run.music = new Audio(`assets/music/${D.music}.${ext}`);
        a.loop = true;
        a.volume = Math.min(1, level);
        a.play().catch(() => { /* no music allowed yet: the scenes still play */ });
      }
      // Away from the app: the music waits too.
      const away = () => { const m = run.music; if (!m || finished) return; if (document.hidden) m.pause(); else m.play().catch(() => {}); };
      document.addEventListener('visibilitychange', away);
      if (PE.Sound && PE.Sound.fetchSound) D.scenes.forEach((sc) => sc.sting && PE.Sound.fetchSound(sc.sting));
      // A clip, ready to play (silent: the music is the game's). Made one scene ahead, so the next one is already loading.
      const clip = (i) => {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.preload = 'auto';
        v.defaultPlaybackRate = v.playbackRate = D.rate || 1;
        v.src = list[i].file;
        v.style.zIndex = '0';
        stage.appendChild(v);
        return v;
      };
      const clearOld = (keep) => { [...stage.children].forEach((c) => { if (c !== keep && c !== next) { if (c.tagName === 'VIDEO') { c.pause(); c.removeAttribute('src'); c.load(); } c.remove(); } }); };
      const showLine = (i) => {
        const text = D.scenes[i] && D.scenes[i].line;
        if (!text || run.lineAt === i) return;
        run.lineAt = i;
        line.textContent = text;
        line.hidden = false;
        line.classList.remove('on');
        void line.offsetWidth;
        line.classList.add('on');
      };
      // The scene has reached its end: hold its last frame, its headline, and the hint.
      const hold = (how) => {
        if (run.held || finished) return;
        run.held = true;
        run.heldAt = performance.now();
        run.log.push({ scene: run.at + 1, how });
        showLine(run.at);
        hint.hidden = false;
      };
      // The clip can't play: its picture instead, held straight away.
      const picture = (i) => {
        if (finished || run.at !== i || run.held) return;
        const img = document.createElement('img');
        img.src = D.scenes[i].picture;
        img.alt = '';
        img.draggable = false;
        if (D.scenes[i].logo) img.className = 'logo';
        img.style.zIndex = String(++z);
        stage.appendChild(img);
        if (run.video) { run.video.pause(); run.video = null; }
        clearOld(img);
        hold('picture');
      };
      const show = (i) => {
        if (i >= list.length) { finish('ended'); return; }
        run.at = i;
        run.held = false;
        run.rush = null;
        run.lineAt = -1;
        hint.hidden = true;
        line.classList.remove('on');
        const v = next || clip(i);
        next = null;
        v.style.zIndex = String(++z);
        run.video = v;
        let started = false;
        // (Too late: its picture is already up instead, so the clip stays out of sight.)
        v.addEventListener('playing', () => { if (run.at !== i || run.video !== v) { v.pause(); return; } started = true; v.playbackRate = D.rate || 1; clearOld(v); }, { once: true });
        v.addEventListener('ended', () => { if (run.at === i && run.video === v) hold(run.rush === v ? 'tapped' : 'ended'); });
        const holdAt = D.scenes[i] && D.scenes[i].holdAt;
        if (holdAt) v.addEventListener('timeupdate', () => { if (run.at === i && run.video === v && !run.held && v.currentTime >= holdAt) { v.pause(); hold(run.rush === v ? 'tapped' : 'ended'); } });
        v.addEventListener('error', () => picture(i));
        v.playbackRate = D.rate || 1;
        v.play().catch(() => picture(i));
        later(() => { if (run.at === i && !started && !run.held) picture(i); }, 4000);
        later(() => { if (run.at === i) showLine(i); }, (D.lineAt || 0) * 1000);
        const sting = D.scenes[i] && D.scenes[i].sting;
        if (sting && PE.Sound) PE.Sound.play(sting);
        if (i + 1 < list.length) next = clip(i + 1);
      };
      const finish = (how) => {
        if (finished) return;
        finished = true;
        run.how = how;
        timers.forEach(clearTimeout);
        document.removeEventListener('visibilitychange', away);
        if (opts.flag) { PE.App.state.ui[opts.flag] = true; if (PE.App.saveGame) PE.App.saveGame(); }
        el.classList.add('out');
        setTimeout(() => { stage.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); el.remove(); }, 250);
        const a = run.music;
        if (a) {
          const from = a.volume, t0 = performance.now();
          const fade = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 900); a.volume = Math.max(0, from * (1 - k)); if (k >= 1) { clearInterval(fade); a.pause(); a.removeAttribute('src'); } }, 50);
        }
        Opener.now = null;
        Opener.last = { how, flag: opts.flag, scenes: run.log };
        if (PE.Sound) { PE.Sound.hold = false; PE.Sound.syncMusic(); }
        done();
      };
      run.finish = finish;
      later(() => { skip.hidden = false; run.skipAt = performance.now(); }, (D.skipAfter || 1) * 1000);
      const tap = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (finished) return;
        if (e.target === skip) { if (!skip.hidden) finish('skipped'); return; }
        if (!run.held) {
          // Mid-scene: straight to its last frame. Where the file can't be jumped about in (some web servers), it
          // races to its end instead (a fifth of a second).
          const v = run.video;
          if (run.rush) return;
          const sc = D.scenes[run.at] || {};
          const end = v && v.duration ? Math.max(0, Math.min(sc.holdAt || 99, v.duration - 0.05)) : 0;
          const seekable = !!(v && end && v.seekable && v.seekable.length && v.seekable.end(v.seekable.length - 1) >= end - 0.01);
          if (seekable) { v.pause(); v.currentTime = end; hold('tapped'); } else if (v && end && !v.paused) {
            run.rush = v;
            showLine(run.at);
            v.playbackRate = 16;
          } else { if (v) v.pause(); hold('tapped'); }
        } else if (performance.now() - run.heldAt > 250) show(run.at + 1);
      };
      el.addEventListener('pointerdown', tap);
      show(0);
      return true;
    },
    // A new game: when the player taps START on the title, before the guide. then() runs once it's over (or straight away
    // if it isn't due), so the game goes on into the first room.
    firstLaunch(then) {
      const V = PE.Data.videos;
      if (!V || !V.opener || Opener.seen('openerSeen')) { if (then) then(); return false; }
      return Opener.scenes({ flag: 'openerSeen', done: then });
    },
    // Settings: "Watch intro video" (doesn't change anything saved).
    replay() {
      const V = PE.Data.videos;
      if (!V || !V.opener) { PE.Dom.toast('The intro isn\'t in this build'); return false; }
      return Opener.scenes({ flag: null });
    },
    // The first time any shop opens: the first-customer video, if Aaron has made it. Missing: nothing at all.
    firstShop() {
      const V = PE.Data.videos;
      if (!V || !V.shop || Opener.seen('shopVideoSeen')) return false;
      return Opener.play({ file: V.shop.file, lines: PE.Data.opener.shopLines, flag: 'shopVideoSeen' });
    },
  };
  PE.Opener = Opener;
})(globalThis.PE = globalThis.PE || {});
