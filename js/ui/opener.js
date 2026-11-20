// Job 40: Aaron's opener video on the very first launch, and the first-shop video the first time a shop opens (once
// that video exists). Over the top, the game draws the headlines (data/opener.js). A "Tap to skip" corner shows after a
// second. Each plays once: the save remembers it (state.ui.openerSeen / shopVideoSeen), and so does the phone's own
// storage, so clearing the settings can't bring it back. Settings has "Watch intro" to see the opener again any time.
// The video's sound follows Mute and the volume sliders; the game's music and loops wait while it plays. If it can't
// load or play (no file, low memory, the phone blocks it), the game simply carries on. It never blocks the game.
(function (PE) {
  const KEY = 'potEmpire.videosSeen';
  const seenLocal = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const markLocal = (flag) => { try { const s = seenLocal(); s[flag] = true; localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* no storage: the save still has it */ } };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const Opener = {
    now: null,
    seen(flag) { return !!(PE.App.state.ui && PE.App.state.ui[flag]) || !!seenLocal()[flag]; },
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
        if (opts.flag) { PE.App.state.ui[opts.flag] = true; markLocal(opts.flag); if (PE.App.saveGame) PE.App.saveGame(); }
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
    // The very first launch: right after the loading screen, before the guide.
    firstLaunch() {
      const V = PE.Data.videos;
      if (!V || !V.opener || Opener.seen('openerSeen')) return false;
      return Opener.play({ file: V.opener.file, lines: PE.Data.opener.lines, flag: 'openerSeen' });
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
