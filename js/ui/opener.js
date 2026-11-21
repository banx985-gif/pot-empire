// Job 40: Aaron's opener video, and the first-shop video the first time a shop opens (once that video exists). Over the
// top, the game draws the headlines (data/opener.js). A "Tap to skip" corner shows after a second.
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
    // A new game: when the player taps START on the title, before the guide. then() runs once it's over (or straight away
    // if it isn't due), so the game goes on into the first room.
    firstLaunch(then) {
      const V = PE.Data.videos;
      if (!V || !V.opener || Opener.seen('openerSeen')) { if (then) then(); return false; }
      return Opener.play({ file: V.opener.file, lines: PE.Data.opener.lines, flag: 'openerSeen', done: then });
    },
    // Settings: "Watch intro" (doesn't change anything saved).
    replay() {
      const V = PE.Data.videos;
      if (!V || !V.opener) { PE.Dom.toast('The intro isn\'t in this build'); return false; }
      return Opener.play({ file: V.opener.file, lines: PE.Data.opener.lines, flag: null });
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
