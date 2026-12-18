// The menus, top bar and pop-ups are ordinary web page elements laid over the canvas. Long
// scrolling lists are smooth and light this way, and text stays live UI (bible section 10).
//
// A panel is { title, sheet, live, render(params) -> html text, actions: { name(...args) } }.
//   sheet: true = slides up from the bottom over the game. false = fills the screen.
//   live:  true = redrawn each second (for timers)
// Buttons say what they do with data-act="name:arg1:arg2". Taps are read on the container, not
// the button, so a redraw while a finger is down can't lose the tap.
(function (PE) {
  const { Money } = PE;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v) => '$' + Money.format(v);
  // A piece of interface art (art/ui, listed in UI_ART.md). Not lazy-loaded: once a small icon has been fetched,
  // a redraw shows it again in the same instant, so a menu that refreshes each second never flickers.
  const icon = (id, size = 20, cls = '') => `<img class="ico ${cls}" src="assets/ui/${id}.webp" width="${size}" height="${size}" alt="" draggable="false">`;
  const RARITY_ICON = { Common: 'RAR-01', Uncommon: 'RAR-02', Rare: 'RAR-03', Epic: 'RAR-04', Legendary: 'RAR-05', Mythic: 'RAR-06' };
  const rarityIcon = (r, size = 14) => (RARITY_ICON[r] ? icon(RARITY_ICON[r], size, 'r-ico') : '');
  const qualityIcon = (grade, size = 18) => icon('QLT-0' + (Number(grade) + 1), size, 'q-ico');
  // What each kind of place looks like in a list.
  const MODE_ICON = { Grow: 'NAV-02', Retail: 'BIZ-01', Factory: 'BIZ-02', Research: 'BIZ-04', Logistics: 'BIZ-03', Prestige: 'GOL-04' };
  const modeIcon = (mode, size = 30) => icon(MODE_ICON[mode], size);

  function duration(seconds) {
    const s = Math.max(0, Math.round(seconds));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60 ? (s % 60) + 's' : ''}`.trim();
    if (s < 86400) { const m = Math.floor((s % 3600) / 60); return `${Math.floor(s / 3600)}h${m ? ' ' + m + 'm' : ''}`; }
    return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  }

  // A strain picture for menus, cut from the sheet with CSS.
  function strainThumb(strainId, stage = 5, size = 64) {
    const sheet = PE.Data.strainFrames.sheets[strainId];
    const f = sheet.frames[stage];
    const k = PE.UI.SHEET_SCALE;
    const zoom = size / (Math.max(f.w, f.h) * k);
    const w = f.w * k * zoom, h = f.h * k * zoom;
    return `<span class="thumb" style="width:${size}px;height:${size}px"><span style="width:${w}px;height:${h}px;background-image:url(${PE.UI.sheetUrl(strainId)});background-size:${sheet.sheetW * k * zoom}px ${sheet.sheetH * k * zoom}px;background-position:-${f.x * k * zoom}px -${f.y * k * zoom}px"></span></span>`;
  }

  // ---- Tap handling on a container ----------------------------------------------------------
  // A finger tap arrives as pointerdown, pointerup, then touchend, and the game acts on touchend. So for
  // fingers "a finger is down" only ends at touchend: if it ended at pointerup, a menu's once-a-second
  // redraw could slip in before touchend, replace the button, and the tap would be lost (the cause of
  // the two taps that failed in job 002; tools/browser_lost_tap.js shows it).
  // If the thing under the finger is removed while it's down (a pop-up closing by itself), that touchend never reaches
  // the page, so nothing would say the finger had gone, and the top bar and menus would stop redrawing until the next
  // touch. So a finger's pointerup also ends it, a moment later, well after any real touchend.
  let touching = false;
  let touchSeq = 0;
  window.addEventListener('pointerdown', () => { touchSeq += 1; }, true);
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch') { touching = false; return; }
    const seq = touchSeq;
    setTimeout(() => { if (seq === touchSeq) touching = false; }, 350);
  }, true);
  window.addEventListener('pointercancel', () => { touching = false; }, true);
  window.addEventListener('touchend', (e) => { if (!e.touches || !e.touches.length) setTimeout(() => { touching = false; }, 0); }, true);
  window.addEventListener('touchcancel', () => { touching = false; }, true);

  function attachTaps(el, handle) {
    let down = null;
    const finish = (x, y) => {
      if (!down) return;
      const d = down; down = null;
      if (Math.hypot(x - d.x, y - d.y) > 14) return;   // that was a scroll
      if (d.act) handle(d.act);
      else if (d.bare) handle('__backdrop');
    };
    el.addEventListener('pointerdown', (e) => {
      // While a finger is down nothing on screen is redrawn: a button replaced under a finger loses its tap.
      touching = true;
      const t = e.target.closest('[data-act]');
      down = t ? { act: t.dataset.act, x: e.clientX, y: e.clientY } : { act: null, x: e.clientX, y: e.clientY, bare: e.target === el };
    });
    // Fingers act on touchend, mice on pointerup. After a touch, browsers also send a pretend mouse
    // click. If this tap closes the menu, that click would land on the room underneath and tap a
    // plant. Cancelling touchend stops it, but only if done BEFORE the menu is removed, so the
    // action has to run here, after the cancel.
    el.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') finish(e.clientX, e.clientY); });
    // Heard on the whole window, not just this menu: if the button under the finger was replaced anyway,
    // its touchend would go to a button no longer on the page and never reach the menu.
    window.addEventListener('touchend', (e) => {
      if (!down) return;   // this tap didn't start here
      // A text box needs the browser's own touch handling to get the keyboard up.
      if (e.target.closest && e.target.closest('input, textarea, select, label')) { down = null; return; }
      if (e.cancelable) e.preventDefault();
      const c = e.changedTouches[0];
      if (c) finish(c.clientX, c.clientY);
    }, { passive: false });
    el.addEventListener('pointercancel', () => { down = null; });
  }

  const Dom = {
    esc, money, duration, strainThumb, attachTaps, icon, rarityIcon, qualityIcon, modeIcon,
    isTouching: () => touching,
    panelRoute: null,

    init() {
      attachTaps($('panel'), (act) => this.runAction(act));
      attachTaps($('modal'), (act) => this.runModal(act));
      attachTaps($('hud'), (act) => this.runBar(act));
      attachTaps($('actionbar'), (act) => this.runBar(act));
      attachTaps($('bottomnav'), (act) => this.runBar(act));
      setInterval(() => this.liveTick(), 1000);
      // Job 58l: the phone was folded, unfolded or turned with a menu open. (Watches the menu's own width: the page's resize
      // event comes before the new width is there.)
      if (globalThis.ResizeObserver) new ResizeObserver(() => this.fitTitle()).observe($('panel'));
    },

    // The once-a-second redraw of menus with timers. Never while a finger is on the screen.
    liveTick() {
      if (!touching && this.panelRoute && this.panelDef().live) this.renderPanel();
    },

    setBarsVisible(on) {
      ['hud', 'bottomnav', 'actionbar'].forEach((id) => { $(id).hidden = !on; });
      PE.Hud.refresh(true);
    },

    // ---- Panels --------------------------------------------------------------------------------
    panelDef() { return PE.Panels[this.panelRoute.name]; },
    showPanel(route) { const opening = !this.panelRoute || this.panelRoute.name !== route.name; this.panelRoute = route; this.renderPanel(true); if (opening && PE.Sound) PE.Sound.play('panelOpen'); },
    // Scrolls a menu row into view and makes it flash, so the thing you tapped is right there (job 18).
    spotlight(selector) {
      this.spotSel = selector;
      const el = document.querySelector(selector);
      const row = el && (el.closest('.item') || el);
      if (!row) return;
      row.scrollIntoView({ block: 'center', behavior: 'instant' });
      row.classList.remove('spot');
      void row.offsetWidth;
      row.classList.add('spot');
    },
    closePanel() { this.spotSel = null; this.panelRoute = null; $('panel').hidden = true; $('panel').innerHTML = ''; },

    renderPanel(fresh) {
      if (!this.panelRoute) return;
      const def = this.panelDef();
      const el = $('panel');
      const oldScroll = el.querySelector('.scroll');
      const top = !fresh && oldScroll ? oldScroll.scrollTop : 0;
      const body = def.render(this.panelRoute.params || {});
      const title = typeof def.title === 'function' ? def.title(this.panelRoute.params || {}) : def.title;
      el.className = `${def.sheet ? 'is-sheet' : 'is-full'}${fresh ? ' enter' : ''}`;
      // Job 36: the player's gems in every menu's header too (the top bar is under the menu); tap for the gem packs.
      const gemsBtn = this.panelRoute.name === 'shop' ? '' : `<button class="gem-hit hdr-gems" data-act="__gems" aria-label="Rainbow Gems: get more"><span class="gems">${icon('CUR-02', 22)}${PE.Money.format(PE.App.g.state.currencies.rainbowGems)}</span></button>`;
      el.innerHTML = `<div class="box"><header><button data-act="__close" class="closer ${def.sheet ? "" : "back"}" aria-label="${def.sheet ? "Close" : "Back"}">${icon(def.sheet ? "SYS-04" : "SYS-03", 30)}</button><h2>${esc(title)}</h2>${gemsBtn}</header><div class="scroll">${body}</div></div>`;
      el.hidden = false;
      this.fitTitle();
      const nowScroll = el.querySelector('.scroll');
      if (nowScroll) nowScroll.scrollTop = top;
      // Keeps the row you came for lit up when the menu redraws itself.
      if (this.spotSel && !fresh) { const sp = el.querySelector(this.spotSel); const row = sp && (sp.closest('.item') || sp); if (row) row.classList.add('spot'); } else if (fresh) this.spotSel = null;
    },

    // Job 58l: the title ribbon only ever uses the gap between the buttons at the two ends of a menu's top bar (Back or
    // Close, and the gem counter), so it can't cover them. It sits in the middle of the bar when it fits there and slides
    // over when it doesn't. A long title gets smaller letters first, then two lines: never cut off with dots.
    fitTitle() {
      const bar = $('panel').querySelector('header'), h2 = bar && bar.querySelector('h2');
      if (!h2) return;
      h2.style.cssText = '';
      h2.classList.remove('lines');
      bar.style.minHeight = '';
      if (getComputedStyle(h2).position !== 'absolute') return;   // no ribbon picture: a plain title, already in its own gap
      const W = bar.clientWidth, EDGE = 8, GAP = 6;
      if (!W) return;
      let left = EDGE, right = W - EDGE;
      for (const b of bar.querySelectorAll('button')) {
        if (b.offsetLeft + b.offsetWidth / 2 < W / 2) left = Math.max(left, b.offsetLeft + b.offsetWidth + GAP);
        else right = Math.min(right, b.offsetLeft - GAP);
      }
      const room = right - left, st = h2.style;
      st.maxWidth = 'none';
      st.minWidth = Math.min(150, room) + 'px';
      const look = (size, side) => { st.fontSize = size + 'px'; st.paddingLeft = st.paddingRight = side + 'px'; };
      const oneLine = [[18, 46], [17, 43], [16, 41], [15, 40], [14, 39]].some(([size, side]) => { look(size, side); return h2.offsetWidth <= room; });
      if (!oneLine) {
        h2.classList.add('lines');
        st.width = room + 'px';
        // Two lines, with no single word wider than the ribbon's flat middle. (On a fold's narrow cover: the smallest letters.)
        [[16, 41], [15, 39], [14, 36], [13, 34], [12, 31]].some(([size, side]) => { look(size, side); return h2.scrollWidth <= h2.clientWidth && h2.clientHeight - 17 <= size * 1.15 * 2 + 2; });
      }
      const half = h2.offsetWidth / 2;
      st.left = Math.max(left + half, Math.min(right - half, W / 2)) + 'px';
      if (h2.offsetHeight + 6 > bar.offsetHeight) bar.style.minHeight = h2.offsetHeight + 6 + 'px';
    },

    runAction(act) {
      if (act === '__close' || act === '__backdrop') { if (PE.Sound) PE.Sound.play('panelClose'); PE.App.back(); return; }
      if (act === '__gems') { this.gemShop(); return; }
      if (!this.panelRoute) return;
      const [name, ...args] = act.split(':');
      const def = this.panelDef();
      const fn = def.actions && def.actions[name];
      if (fn) fn(...args);
      if (this.panelRoute) this.renderPanel();
      PE.Hud.refresh(true);
    },

    // ---- Pop-ups (above everything). One at a time, others wait in line. -----------------------
    modalQueue: [],
    modalNow: null,
    modal(def) {
      this.modalQueue.push(def);
      if (!this.modalNow) this.nextModal();
    },
    nextModal() {
      const el = $('modal');
      this.modalNow = this.modalQueue.shift() || null;
      if (!this.modalNow) { el.hidden = true; el.innerHTML = ''; return; }
      const m = this.modalNow;
      const buttons = m.buttons.map((b, i) => `<button class="btn ${b.style || ''}" data-act="${i}">${b.icon ? icon(b.icon, 22) : ''}${esc(b.label)}</button>`).join('');
      // Job 36: the gems on a pop-up too (the top bar is dimmed behind it). Not on a purchase or a must-answer pop-up.
      const gems = m.noGems || /pretend/.test(m.cls || '') ? '' : `<button class="gem-hit card-gems" data-act="__gems" aria-label="Rainbow Gems: get more"><span class="gems">${icon('CUR-02', 20)}${PE.Money.format(PE.App.g.state.currencies.rainbowGems)}</span></button>`;
      el.innerHTML = `<div class="card ${m.cls || ''}">${gems}<h3>${m.titleHtml || esc(m.title)}</h3><div class="body">${m.html}</div><div class="row">${buttons}</div></div>`;
      el.hidden = false;
      // Job 57: a pop-up that waited behind another one starts its animation and typing now, when it's really on screen.
      if (m.onShow) m.onShow(el.querySelector('.card'));
    },
    // Job 57: pop-ups that belong to a menu (owner: its name), showing or waiting.
    // (One put aside for a trip to the gem shop isn't counted: it comes back when the shop closes.)
    ownedModals() { return [this.modalNow, ...this.modalQueue].filter((m) => m && m.owner); },
    // The menu was left: its pop-ups go with it. None of their buttons run.
    dropOwned(keepOwner) {
      const gone = (m) => m && m.owner && m.owner !== keepOwner;
      this.modalQueue = this.modalQueue.filter((m) => !gone(m));
      if (gone(this.modalNow)) { this.modalNow = null; this.nextModal(); }
    },
    // Job 58b: the title screen came up: ordinary pop-ups go (showing or waiting), none of their buttons run. One marked
    // "anywhere" stays. keep: still in the game, so nothing goes.
    dropPlain(keep) {
      if (keep) return;
      const gone = (m) => m && !m.owner && !m.anywhere;
      this.modalQueue = this.modalQueue.filter((m) => !gone(m));
      if (gone(this.modalNow)) { this.modalNow = null; this.nextModal(); }
    },
    // Job 58: the phone's own Back button on a pop-up. It presses the button marked back, or the quiet "no" button
    // (Cancel, Not now, Close), or a button that only closes. A pop-up with none of those must be answered: Back does nothing.
    backModal() {
      const m = this.modalNow;
      if (!m) return false;
      let i = m.buttons.findIndex((b) => b.back);
      if (i < 0) i = m.buttons.findIndex((b) => b.style === 'plain');
      if (i < 0) i = m.buttons.findIndex((b) => !b.onTap);
      if (i < 0) return false;
      this.runModal(String(i));
      return true;
    },
    runModal(act) {
      const m = this.modalNow;
      if (!m || act === '__backdrop') return;
      if (act === '__gems') { this.gemShop(); return; }
      const b = m.buttons[Number(act)];
      this.nextModal();
      if (b && b.onTap) b.onTap();
      if (this.panelRoute) this.renderPanel();
      PE.Hud.refresh(true);
    },
    // Job 36: to the Shop's gem packs. A pop-up showing is put aside (none of its buttons run) and comes back when the
    // shop is closed; a menu stays underneath, so Back returns to it. Already in the shop: just scroll to the packs.
    gemShop() {
      if (PE.Sound && PE.Sound.play) PE.Sound.play('tap');
      if (this.modalNow) { this.parkedModal = this.modalNow; this.modalNow = null; this.nextModal(); }
      const top = PE.App.router.current();
      if (top && top.name === 'shop') { this.spotlight('#gem-packs'); return; }
      PE.App.router.go('shop', { focus: 'gems' });
      setTimeout(() => this.spotlight('#gem-packs'), 60);
    },
    // The shop closed: a pop-up put aside for it comes back.
    unparkModal() {
      const top = PE.App.router.current();
      if (!this.parkedModal || (top && top.name === 'shop')) return;
      const m = this.parkedModal;
      this.parkedModal = null;
      this.modalQueue.unshift(m);
      if (!this.modalNow) this.nextModal();
    },
    // "Not enough gems": the message with a Get gems button.
    noGems(text = 'Not enough Rainbow Gems') {
      this.modal({ title: text, html: '<p>Get more in the Shop, or earn them from tasks, the daily calendar and events.</p>', noGems: true,
        buttons: [{ label: 'Not now', style: 'plain' }, { label: 'Get gems', style: 'go', icon: 'CUR-02', onTap: () => this.gemShop() }] });
    },
    confirm(title, html, yesLabel, onYes, opts = {}) {
      this.modal({ title, html, cls: opts.cls, buttons: [{ label: opts.noLabel || 'Cancel', style: 'plain' }, { label: yesLabel, style: 'go', onTap: onYes }] });
    },

    toast(text, kind = '', iconId = null) {
      const t = document.createElement('div');
      t.className = 'toast ' + kind;
      t.textContent = text;
      if (iconId) t.insertAdjacentHTML('afterbegin', icon(iconId, 24));
      const box = $('toasts');
      box.appendChild(t);
      while (box.children.length > 3) box.removeChild(box.firstChild);
      setTimeout(() => t.remove(), kind === 'big' ? 3200 : 2200);
    },

    // ---- Top bar, action buttons, bottom tabs -----------------------------------------------------
    runBar(act) {
      const [name, ...args] = act.split(':');
      const fn = PE.Hud.actions[name];
      if (fn) fn(...args);
      PE.Hud.refresh(true);
    },
  };

  const NAV = [
    { id: 'empire', label: 'Empire', icon: 'NAV-01' },
    { id: 'grow', label: 'Grow', icon: 'NAV-02' },
    { id: 'collection', label: 'Collection', icon: 'NAV-03' },
    { id: 'contracts', label: 'Contracts', icon: 'NAV-04' },
    { id: 'shop', label: 'Shop', icon: 'NAV-05' },
  ];

  const Hud = {
    last: {},
    set(id, html) {
      if (this.last[id] === html) return;
      this.last[id] = html;
      $(id).innerHTML = html;
      // The bar was rebuilt, so the number needs putting straight back.
      if (id === 'hud') { const c = PE.Juice.Counter; const el = $('cash-num'); if (el && c.shown !== null) el.textContent = c.text(c.shown); }
    },

    refresh() {
      const app = PE.App;
      if ($('hud').hidden || touching) return;
      const g = app.g, st = g.state;
      const need = g.progress.xpToNext(st.player.level);
      const pct = Math.min(100, (Money.toNumber(st.player.xp) / need) * 100);
      const chest = st.player.pendingChoices.length;
      const netDot = globalThis.navigator && navigator.onLine === false ? '<span class="off" title="Offline">offline</span>' : '';
      this.set('hud', `
        <div class="hud-top">
          <button class="lvl" data-act="profile"><b>${st.player.level}</b><i style="width:${pct.toFixed(1)}%"></i></button>
          <div class="cash">${icon('CUR-01', 28)}<span id="cash-num"></span></div>
          <button class="gem-hit" data-act="gemShop" aria-label="Rainbow Gems: get more"><span class="gems">${icon('CUR-02', 24)}${Money.format(st.currencies.rainbowGems)}</span></button>
          ${netDot}
          <button class="gear" data-act="settings" aria-label="Settings">${icon('SYS-01', 34)}</button>
        </div>
        ${chest ? `<button class="chest" data-act="chest">${icon('RWD-01', 26)}Choose your reward${chest > 1 ? ` (${chest})` : ''}</button>` : ''}${PE.MoneyUI ? PE.MoneyUI.chip() : ''}`);
      PE.Juice.Counter.sync();
      if (PE.Tips) PE.Tips.sync();

      const route = app.router.current();
      const inRoom = route && route.name === 'garage';
      const fid = inRoom ? route.params.fid : null;
      let bar = '';
      if (inRoom && !Dom.panelRoute) {
        const ready = g.grow.readyCount(fid);
        let canHarvestAll = false, canReplant = false;
        g.grow.eachStation((f, si, s) => { if (f !== fid) return; if (g.grow.hasStationFeature(s, 'harvestAll')) canHarvestAll = true; if (g.grow.hasStationFeature(s, 'preset')) canReplant = true; });
        if (canHarvestAll && ready > 0) bar += `<button class="btn harvest" data-act="harvestAll">${icon('ACT-03', 24)}Harvest All (${ready})</button>`;
        let empties = 0;
        g.grow.eachStation((f, si, s) => { if (f === fid) s.pots.forEach((p, pi) => { if (!p && s.lastStrains[pi]) empties++; }); });
        if (canReplant && empties > 0) bar += `<button class="btn replant" data-act="replantAll">${icon('ACT-06', 24)}Replant All (${empties})</button>`;
        if (g.facilities.rows.filter((r) => g.facilities.isOwned(r.id)).length > 1) bar += `<button class="btn rooms" data-act="rooms">${icon('BIZ-06', 24)}Rooms</button>`;
        // Job 26: the gaming lounge (a room picture is needed for it).
        const gs = PE.App.game && PE.App.game.scene.getScene('garage');
        if (!g.tutorial.active() && gs && gs.loungeFits) bar += `<button class="btn rooms lounge-btn" data-act="lounge" aria-label="Lounge">${icon('COL-06', 24)}Lounge</button>`;
        if (g.facilities.canBuyStation(fid)) bar += `<button class="btn buy" data-act="buyStation">+ Station ${money(g.facilities.nextStationCost(fid))}</button>`;
      }
      if (route && route.name === 'empire' && !Dom.panelRoute && PE.MapBar) bar = PE.MapBar.html();
      // Job 53: in an outdoor field, the upgrades: one more row and column, and the next sprinkler.
      if (route && route.name === 'field' && !Dom.panelRoute && g.fields.get(route.params.fid)) {
        const fid = route.params.fid, f = g.fields.get(fid);
        const grow = g.fields.nextSizeCost(fid), spr = g.fields.nextSprinklerCost(fid);
        if (grow !== null) bar += `<button class="btn buy" data-act="fieldGrow">+ Row ${f.size + 1}x${f.size + 1} ${money(grow)}</button>`;
        if (spr !== null) bar += `<button class="btn go" data-act="fieldSprinkler">${icon('ACT-04', 24)}Sprinkler ${f.sprinkler + 1} ${money(spr)}</button>`;
      }
      if (route && (route.name === 'bizroom' || route.name === 'depot' || route.name === 'office') && !Dom.panelRoute) bar = `<button class="btn go" data-act="manage">${icon('BIZ-06', 24)}Manage</button>`;
      this.set('actionbar', bar);
      if (PE.GrowTools) PE.GrowTools.sync();

      const tab = app.currentTab();
      // Job 58b: a red dot on Shop while today's free gift is waiting (it was only marked inside the Shop).
      const navDot = (id) => (id === 'shop' && !g.tutorial.active() && g.offers && g.offers.freeGiftReady() ? icon('STA-03', 16, 'side-alert nav-dot') : '');
      this.set('bottomnav', NAV.map((n) => `<button data-act="nav:${n.id}" class="${tab === n.id ? 'on' : ''}"><span>${icon(n.icon, 32)}</span>${n.label}${navDot(n.id)}</button>`).join(''));
    },

    actions: {
      nav(id) { PE.App.navTo(id); },
      profile() { PE.App.openPanel('profile'); },
      settings() { PE.App.openPanel('settings'); },
      // Job 36: the gems at the top open the Shop on its gem packs, from anywhere.
      gemShop() { Dom.gemShop(); },
      chest() { PE.Hud.showChoice(); },
      harvestAll() {
        const r = PE.App.g.grow.harvestAll(PE.App.router.current().params.fid);
        if (r.length) PE.Dom.toast(`Harvested ${r.length}: +${money(r.reduce((a, b) => a + b.cash, 0))}`, '', 'ACT-03');
      },
      replantAll() { PE.App.g.grow.replantAll(PE.App.router.current().params.fid); },
      lounge() { PE.App.openPanel('lounge', { fid: PE.App.router.current().params.fid }); },
      manage() { PE.App.openPanel('business', { fid: PE.App.router.current().params.fid }); },
      fieldGrow() {
        const r = PE.App.g.fields.grow(PE.App.router.current().params.fid);
        if (!r.ok) PE.Dom.toast(r.why === 'cash' ? 'Not enough cash yet' : 'As big as it gets');
        else { PE.Sound.play('upgrade'); PE.Dom.toast(`Your field is ${r.size} x ${r.size} now`, '', 'ACT-06'); PE.App.saveGame(); }
      },
      fieldSprinkler() {
        const r = PE.App.g.fields.upgradeSprinkler(PE.App.router.current().params.fid);
        if (!r.ok) PE.Dom.toast(r.why === 'cash' ? 'Not enough cash yet' : 'The best sprinkler there is');
        else { PE.Sound.play('upgrade'); PE.Dom.toast(`Sprinkler level ${r.level}: it waters for you while you play and ${PE.App.g.B.fields.sprinklerAwayHours[r.level - 1]} h after you leave`, '', 'ACT-04'); PE.App.saveGame(); }
      },
      buyStation() {
        const r = PE.App.g.facilities.buyStation(PE.App.router.current().params.fid);
        if (!r.ok) PE.Dom.toast(r.why === 'cash' ? 'Not enough cash yet' : 'Not available yet');
      },
    },

    showChoice() {
      const g = PE.App.g;
      const c = g.state.player.pendingChoices[0];
      if (!c) return;
      const opts = g.progress.choiceOptions(c.level);
      Dom.modal({
        title: `Level ${c.level} milestone chest`,
        html: '<p>Pick one reward.</p>',
        buttons: opts.map((o) => ({ label: o.text, style: 'go', onTap: () => { g.progress.claimChoice(c.id, o.id); } })),
        cls: 'stack',
      });
    },
  };

  // A character portrait (manager, rival or VIP). Hides itself if it can't load.
  Dom.portrait = (id, name, cls = '') => `<img class="portrait ${cls}" src="assets/characters/${id}.webp" alt="${esc(name)}" loading="lazy" draggable="false" onerror="this.style.visibility='hidden'">`;

  // The faces of whoever works somewhere: used on station, shop, factory and depot manager rows.
  Dom.managerFaces = (ids) => (ids.length ? `<span class="face-row">${ids.map((id) => { const m = PE.App.g.collections.item(id); return Dom.portrait(id, m.name, `small r-bg-${m.rarity}`).replace('loading="lazy" ', ''); }).join('')}</span>` : '');

  // A small picture of a hydro model built from its real pieces, for the model upgrade preview.
  Dom.hydroPreview = (m) => {
    // Job 19: a redrawn straight-on bench brings its own measured holes, rail and badge spot.
    const S = (PE.Data.hydroStraight || {})[m];
    const A = S ? S.front : PE.Data.hydroAnchors[m], [fw, fh] = PE.Data.hydroArt[`M${m}-FRAME`];
    const pct = (x, y) => `left:${(x / fw) * 100}%;top:${(y / fh) * 100}%`;
    const url = (part) => `assets/hydro/M${m}/HY-M${m}-${part}.webp`;
    const [[x0, y0], [x1, y1]] = S ? [A.holes[0], A.holes[6]] : A.holes;
    const pots = [2, 3].map((k) => `<img class="hy-pot" style="${pct(x0 + ((x1 - x0) * k) / 6, y0 + ((y1 - y0) * k) / 6)}" src="${url('POT-1')}" alt="">`).join('');
    return `<div class="hy-preview" style="aspect-ratio:${fw}/${fh}"><img class="hy-frame" src="${url('FRAME')}" alt="">${pots}
      <img class="hy-light" style="${pct(A.hangX, A.railY - 6)}" src="${url('LGT-1')}" alt="">
      <img class="hy-badge" style="${pct(A.badge[0], A.badge[1])}" src="${url('BADGE')}" alt=""></div>`;
  };

  // A strain's neon logo, always on its dark backing (they're neon linework drawn for dark).
  Dom.logo = (strainId, size = 30) => `<span class="logo-badge" style="width:${size}px;height:${size}px"><img src="assets/logos/${strainId}.webp" alt="" draggable="false" loading="lazy"></span>`;
  // A strain's graffiti name badge for the profile. All 60 are drawn; one missing from the list would show the logo instead.
  Dom.avatarDrawn = (strainId) => PE.Data.uiArt.avatarsDrawn.includes(strainId);
  Dom.avatarPic = (strainId, size = 44) => (Dom.avatarDrawn(strainId)
    ? `<span class="logo-badge" style="width:${size}px;height:${size}px"><img src="assets/avatars/${strainId}.webp" alt="" draggable="false" loading="lazy"></span>`
    : Dom.logo(strainId, size));

  // Job 44: a sideways row of things to pick (the seed stash, the shelf stash) with big arrows at both ends.
  //   - Tapping an arrow glides the row along by about a row's width; holding it keeps going. An arrow dims at the end.
  //   - "5-8 of 37" under the row says where you are, and the ends fade while there's more that way.
  //   - A finger on an item: moving mostly sideways scrolls the row (it never picks the item up). Moving up or down,
  //     leaving the pop-up, or a short press-and-hold picks it up (opts.pick). A plain tap is opts.tap.
  // row: the row element (already in the page). opts.items: what counts as an item. opts.instant: items that act at
  // once on touch (like the Upgrade button). Returns { update, page }.
  Dom.stashScroller = (box, row, opts) => {
    const HOLD_MS = 420, MOVE = 10;
    const wrap = document.createElement('div');
    wrap.className = 'stash-scroll';
    row.parentNode.insertBefore(wrap, row);
    const arrow = (dir) => {
      const b = document.createElement('button');
      b.className = `stash-arrow ${dir < 0 ? 'left' : 'right'}`;
      b.setAttribute('aria-label', dir < 0 ? 'Scroll left' : 'Scroll right');
      b.innerHTML = `<span>${dir < 0 ? '&#9664;' : '&#9654;'}</span>`;
      b.dataset.dir = String(dir);
      return b;
    };
    const L = arrow(-1), R = arrow(1);
    const fade = document.createElement('div');
    fade.className = 'stash-fade';
    fade.appendChild(row);
    wrap.append(L, fade, R);
    const pos = document.createElement('div');
    pos.className = 'stash-pos';
    wrap.after(pos);
    const items = () => [...row.querySelectorAll(opts.items)].filter((b) => b.style.display !== 'none');
    const calm = () => !!(PE.App && PE.App.calm && PE.App.calm());
    function update() {
      const list = items();
      const n = list.length;
      const rr = row.getBoundingClientRect();
      let a = -1, z = -1;
      list.forEach((b, i) => {
        const r = b.getBoundingClientRect();
        const mid = r.left + r.width / 2;
        if (mid >= rr.left - 1 && mid <= rr.right + 1) { if (a < 0) a = i; z = i; }
      });
      pos.textContent = !n ? 'Nothing here yet' : a < 0 ? `${n} in all` : a === z ? `${a + 1} of ${n}` : `${a + 1}-${z + 1} of ${n}`;
      const max = row.scrollWidth - row.clientWidth;
      const atStart = row.scrollLeft <= 1, atEnd = row.scrollLeft >= max - 1;
      L.classList.toggle('dim', atStart);
      R.classList.toggle('dim', atEnd);
      fade.classList.toggle('more-left', !atStart);
      fade.classList.toggle('more-right', !atEnd);
    }
    function page(dir) {
      const step = Math.max(80, row.clientWidth * 0.85);
      row.scrollBy({ left: dir * step, behavior: calm() ? 'auto' : 'smooth' });
      setTimeout(update, calm() ? 0 : 320);
    }
    row.addEventListener('scroll', update, { passive: true });
    // The arrows: one glide per tap, and again and again while held.
    for (const b of [L, R]) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const dir = Number(b.dataset.dir);
        page(dir);
        let rep = null;
        const hold = setTimeout(() => { rep = setInterval(() => page(dir), 300); }, 380);
        const stop = () => { clearTimeout(hold); clearInterval(rep); window.removeEventListener('pointerup', stop, true); window.removeEventListener('pointercancel', stop, true); };
        window.addEventListener('pointerup', stop, true);
        window.addEventListener('pointercancel', stop, true);
      });
    }
    // A finger on an item: scroll, pick up, or tap.
    row.addEventListener('pointerdown', (e) => {
      const b = e.target.closest(opts.items + (opts.instant ? ',' + opts.instant : ''));
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      if (opts.instant && b.matches(opts.instant)) { opts.tap(b); return; }
      const start = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY };
      const s0 = row.scrollLeft;
      let mode = null;
      const done = () => {
        clearTimeout(hold);
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', cancel, true);
      };
      const pick = (ev) => { mode = 'pick'; done(); opts.pick(start, b, ev); };
      const hold = setTimeout(() => { if (!mode) pick(null); }, HOLD_MS);
      const move = (ev) => {
        if (ev.pointerId !== start.pointerId) return;
        const dx = ev.clientX - start.clientX, dy = ev.clientY - start.clientY;
        if (!mode) {
          if (Math.hypot(dx, dy) < MOVE) return;
          clearTimeout(hold);
          if (Math.abs(dy) > Math.abs(dx) * 0.7) { pick(ev); return; }
          mode = 'scroll';
        }
        if (mode === 'scroll') {
          row.scrollLeft = s0 - dx;
          // Dragged right off the pop-up after all: that's taking the seed to a pot.
          const r = box.getBoundingClientRect();
          if (ev.clientY < r.top - 24 || ev.clientY > r.bottom + 24 || ev.clientX < r.left - 24 || ev.clientX > r.right + 24) pick(ev);
        }
      };
      const up = (ev) => { if (ev.pointerId !== start.pointerId) return; done(); if (!mode) opts.tap(b); else update(); };
      const cancel = (ev) => { if (ev.pointerId !== start.pointerId) return; done(); };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', cancel, true);
    });
    requestAnimationFrame(update);
    return { update, page, arrows: [L, R], pos };
  };

  PE.Dom = Dom;
  PE.Hud = Hud;
  PE.Panels = {};
})(globalThis.PE = globalThis.PE || {});

// A long press on a phone must not open the browser's own menu: that would cancel the touch.
document.addEventListener('contextmenu', (e) => e.preventDefault());
