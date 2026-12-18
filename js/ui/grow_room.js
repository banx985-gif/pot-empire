// The grow room: one open floor, pan and pinch-zoom, fixed setups. Each upgrade makes it bigger, with more spots.
// The hydro stations are real art, built from pieces (data/hydro_anchors.js says where they attach). The room is Aaron's
// picture for this building at its size (art/rooms/ROOM-Fnn-1..3, js/ui/room_art.js), and the setups stand at the spots
// worked out for that picture (data/room_spots.js). No pads are painted. This file only draws and passes taps along.
// (An outdoor grow, if Aaron wants one, would be another screen like this: soil plots and water, no lights.)
(function (PE) {
  // Job 19C: the soft light round every pot (warm white-lime) and how strong it is on a planted pot.
  const POT_LIGHT = 0xf2ffc4, POT_LIGHT_ALPHA = 0.2;
  // Job 37: the most screen pixels one pixel of a bench picture may cover before it looks blurry.
  const SHARP = 2.6;
  // Job 21: how much brighter the grow room is drawn, and the warm light on the floor under each station (on, and off).
  const ROOM_BRIGHT = 1.14, POOL_COLOUR = 0xffd896, POOL_ON = 0.42, POOL_OFF = 0.22;
  const { WORLD } = PE.Layout;
  const FONT = 'system-ui, sans-serif';
  const SEE_THROUGH = 0.35;   // job 47: how see-through the benches in front of the one you're working on go
  const { Layout } = PE;
  const LOOK = Math.sin((WORLD.lookDown * Math.PI) / 180);

  const lighten = (c, f) => {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const mix = (v) => Math.round(v + (255 - v) * f);
    return (mix(r) << 16) | (mix(g) << 8) | mix(b);
  };
  const darken = (c, f) => {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    return (Math.round(r * (1 - f)) << 16) | (Math.round(g * (1 - f)) << 8) | Math.round(b * (1 - f));
  };

  class GrowRoom extends Phaser.Scene {
    constructor() { super('garage'); }

    init(params) {
      this.fid = params.fid || 'F01';
      this.testOverride = params.test || null;
    }

    create() {
      const app = PE.App;
      this.g = app.g;
      this.bal = this.g.B;
      const row = this.g.facilities.row(this.fid);
      // Which of the room's 3 sizes it's at: its picture, and the spots on its floor. Spots beyond those you can use aren't shown.
      this.roomSize = this.testOverride ? (this.testOverride.size || 3) : this.g.facilities.roomSize(this.fid);
      this.room = PE.Layout.roomAt(PE.Data, this.fid, this.roomSize, PE.RoomSpots.local());
      if (!this.room) {
        // No room picture for this building: the plain stand-in floor, as before job 16.
        this.room = PE.Layout.room(PE.Data, row.stations);
        this.room.spots = this.room.stations.map((q) => ({ ...q, type: 'setup' }));
        this.room.foot = PE.Layout.FOOT.setup;
      }
      this.open = this.testOverride ? Math.min(row.stations, this.room.spots.length) : this.g.facilities.roomSpots(this.fid, this.roomSize);
      this.view = this.room.picture ? { w: this.room.w, h: this.room.h } : this.testOverride ? this.room : PE.Layout.roomView(this.room, this.open, this.roomSize);
      this.harvestAnims = [];
      this.stationViews = new Map();
      this.floaters = [];
      this.roomSig = null;
      this.knocking = false;   // a restarted room is the same object: start each time with no knock-through going
      this.lastRefresh = 0;
      this.ready = false;
      this.cameras.main.setBackgroundColor('#140a24');
      // Job 22: the first time ever in this room (the rare phone call never plays then).
      const seen = app.state.ui.roomsSeen = app.state.ui.roomsSeen || [];
      this.firstVisit = !this.testOverride && !seen.includes(this.fid);
      if (this.firstVisit) seen.push(this.fid);
      this.showAnchorMarks = !!(PE.App.debugAnchors);

      this.drawRoom();
      this.bars = this.add.graphics().setDepth(100000);
      this.setUpCamera();
      this.setUpInput();

      this.unsub = this.g.on((type, e) => this.onGameEvent(type, e));
      // Any touch, anywhere, skips a harvest animation.
      const skip = () => this.finishHarvestAnims();
      window.addEventListener('pointerdown', skip, true);
      // Job 39: the room tone (the fan and the lights' hum), very quiet, only while a grow room is showing.
      PE.Sound.setGrowRoom(true);
      const onWake = () => PE.Sound.setGrowRoom(true);
      this.events.on('wake', onWake);
      // Job 58: what the room remembered from the last visit is cleared (close-up, tap timer, faded benches, counts).
      this.closeSi = null; this.tapWait = null; this.fadeK = null; this.seenRipe = 0; this.seenWilted = 0;
      // Job 47: the see-through benches (applyFade), just around the drawing of each frame.
      const fadeOn = () => this.applyFade(true), fadeOff = () => this.applyFade(false);
      this.game.events.on('prerender', fadeOn);
      this.game.events.on('postrender', fadeOff);
      this.events.once('shutdown', () => {
        this.game.events.off('prerender', fadeOn);
        this.game.events.off('postrender', fadeOff);
        PE.Sound.setGrowRoom(false);
        this.events.off('wake', onWake);
        this.events.off('sleep', onSleep);
        window.removeEventListener('pointerdown', skip, true);
        this.unsub();
        this.stationViews.forEach((v) => { v.gone = true; });
        PE.EdgeArrows.clear();
        this.tidyAway();
        for (const k of this.textures.getTextureKeys()) if (k.startsWith('buds-')) this.textures.remove(k);
      });
      const onSleep = () => { PE.EdgeArrows.clear(); PE.Sound.setGrowRoom(false); this.tidyAway(); };
      this.events.on('sleep', onSleep);
      // Job 57: closing or going to sleep, the room takes its own pop-ups with it: the seed pop-up, a seed or tool in the
      // hand, and the stash jar. (It used to leave this to the top bar's refresh, which is off on the title screen.)
      this.tidyAway = () => {
        const T = PE.GrowTools;
        if (!T) return;
        T.closeStash();
        T.cancel();
        const top = PE.App.router.current();
        const stays = !!top && (top.name === 'garage' || top.name === 'field') && this.scene.isActive();
        if (!stays) T.syncJar(false);
      };

      this.makeRoomTextures();
      // Job 21: a brighter room. The whole room's picture is lifted a little (on phones with the graphics-card mode),
      // and each station throws a warm pool of light on the floor (drawStation).
      this.brighten();
      PE.UI.loadIcons(this, ['ACT-01', 'ACT-04'], () => {});
      this.lastCull = '';
      this.helperLife = null;
      this.refresh(true);
      this.ready = true;
      if (!PE.App.calm() && !this.testOverride) this.cameras.main.fadeIn(170, 20, 10, 36);
    }

    calm() { return PE.App.calm() || this.testOverride; }

    brighten() {
      const cam = this.cameras.main;
      if (this.sys.game.renderer.type !== Phaser.WEBGL || !cam.postFX) return;
      this.brightFx = cam.postFX.addColorMatrix();
      this.brightFx.brightness(ROOM_BRIGHT);
      this.brightFx.saturate(0.06, true);
    }

    makeRoomTextures() {
      const once = (key, w, h, draw) => {
        if (this.textures.exists(key)) return;
        const G = this.make.graphics({ x: 0, y: 0, add: false });
        draw(G);
        G.generateTexture(key, w, h);
        G.destroy();
      };
      // The light's cone: brightest at the top, fading out sideways and down.
      once('room-cone', 400, 600, (G) => {
        for (let i = 0; i < 12; i++) {
          const k = 1 - i / 12;
          G.fillStyle(0xfff4c0, 0.035).fillTriangle(200, 0, 200 - 190 * k, 600, 200 + 190 * k, 600);
        }
      });
      // Aaron's art (job 17): the mood faces (MOOD-01 happy, 02 okay, 03 sad), the ripe ring (ACT-11) and the loose bud
      // that flies to the stash jar when the strain's own bud pieces aren't ready (BUD-01).
      PE.UI.loadIcons(this, ['MOOD-01', 'MOOD-02', 'MOOD-03', 'ACT-11', 'BUD-01'], () => {
        // A ripe plant shown before the ring arrived gets its ring now.
        this.stationViews.forEach((v) => v.pots.forEach((pv) => { if (pv && pv.glow && !pv.glow.ripeRing) pv.key = undefined; }));
      });
    }
    // The mood face's picture for the game's mood number (0 sad, 1 okay, 2 happy).
    moodKey(mood) { return 'ui-MOOD-0' + (3 - mood); }

    // ---- The room itself ----------------------------------------------------------
    drawRoom() {
      const { w, h } = this.view;
      // Aaron's room picture. If it's missing, the plain stand-in floor shows instead.
      this.roomArt = this.room.picture ? PE.RoomArt.show(this, this.room) : null;
      this.glows = [];
      this.ghostSig = null;
      if (this.roomArt) {
        // Job 21: props from the art already in the game on the bare floor round the edges.
        this.haloTexture();
        // Job 26: the gaming lounge, if this room has one. Worked out first, so the props keep out of its way.
        PE.Lounge.prepare(this);
        PE.RoomProps.attach(this, this.room);
        PE.Lounge.attach(this);
        // Bought decorations go in the room's fixed sockets (job 17).
        if (!this.testOverride) PE.DecorArt.attach(this, this.fid, { room: this.room });
        // A bought room theme: a soft colour tint over the room's light. Faint, so the art always shows through.
        const theme = PE.App.g.purchases ? PE.App.g.purchases.theme() : null;
        if (theme && theme.tint) {
          this.themeTint = this.add.rectangle(0, 0, w, h, theme.tint, 0.13).setOrigin(0, 0).setDepth(-994).setBlendMode(Phaser.BlendModes.ADD);
          this.themeTint.themeName = theme.name;
        }
        return;
      }
      const wall = WORLD.wallHeight;
      const f = this.g.facilities.get(this.fid);
      const reno = f ? f.renovation : 0;
      const G = this.add.graphics().setDepth(-1000);
      this.roomG = G;
      // A bought or earned room theme (Shop) swaps the base colours; renovations still lighten them.
      const theme = PE.App.g.purchases ? PE.App.g.purchases.theme() : null;
      const custom = theme && theme.name !== 'Classic';
      const wallColor = custom ? lighten(theme.wall, reno * 0.06) : [0x2c1a4d, 0x33205a, 0x3a2666, 0x452d78][reno];
      const floorColor = custom ? lighten(theme.floor, reno * 0.06) : [0x3a3346, 0x41394f, 0x4a4159, 0x544a66][reno];

      G.fillStyle(wallColor, 1).fillRect(0, 0, w, wall);
      G.fillStyle(floorColor, 1).fillRect(0, wall, w, h - wall);

      // Floor tiles, squashed to the ~44 degree look-down angle.
      const tile = 180;
      G.lineStyle(2, 0xffffff, 0.05);
      for (let x = 0; x <= w; x += tile) G.lineBetween(x, wall, x, h);
      for (let y = wall; y <= h; y += tile * LOOK) G.lineBetween(0, y, w, y);

      // Thin plain structural borders: bottom of back wall, thin side walls, roofless top edge.
      G.lineStyle(4, 0xffffff, 0.25).lineBetween(0, wall, w, wall);
      G.fillStyle(darken(wallColor, 0.25), 1).fillRect(0, 0, 14, h).fillRect(w - 14, 0, 14, h);
      G.lineStyle(2, 0xffffff, 0.2).lineBetween(0, 1, w, 1);

      // Renovations visibly add aligned floor and wall sections.
      for (let i = 0; i < reno; i++) {
        const secW = w / 3;
        G.fillStyle([0xff4fa3, 0x52e6ff, 0xc6ff3d][i], 0.12).fillRect(secW * i, 0, secW, wall);
        G.fillStyle([0xff4fa3, 0x52e6ff, 0xc6ff3d][i], 0.05).fillRect(secW * i, wall, secW, h - wall);
      }

      const row = this.g.facilities.row(this.fid);
      this.add.text(w / 2, wall * 0.5, row.name.toUpperCase(), {
        fontFamily: FONT, fontStyle: '900', fontSize: '74px', color: '#ff4fa3', stroke: '#c6ff3d', strokeThickness: 4,
      }).setOrigin(0.5).setAlpha(0.55).setDepth(-999);

      if (!this.testOverride) PE.DecorArt.attach(this, this.fid, { w, wall });
    }
    // Empty spots you can use: a soft glowing outline with a "+". The next one says its price (or when it opens).
    // Spots the room doesn't have yet at this size aren't shown at all.
    drawGhost() {
      const owned = this.stationCount();
      const last = Math.min(this.open, this.room.spots.length);
      const next = owned < last ? owned : null;
      const canBuy = next !== null && !this.testOverride && this.g.facilities.canBuyStation(this.fid);
      const sig = this.testOverride ? 'test' : `${owned}|${last}|${canBuy}|${canBuy ? this.g.facilities.nextStationCost(this.fid) : ''}|${PE.RoomSpots.editing}`;
      if (sig === this.ghostSig) return;
      this.ghostSig = sig;
      this.glows.forEach((x) => x.destroy());
      this.glows = [];
      this.ghost = this.testOverride ? null : next;
      if (this.testOverride) return;
      for (let i = owned; i < last; i++) {
        const label = i !== next ? null : canBuy ? `Station ${PE.Dom.money(this.g.facilities.nextStationCost(this.fid))}` : 'Opens as this place grows';
        this.glows.push(PE.RoomArt.spotGlow(this, this.room, i, { strong: i === next && canBuy, label, calm: this.calm() }));
      }
      PE.RoomSpots.drawMarks(this, this.room);
    }

    // ---- Camera: pan, pinch, limits -------------------------------------------------------------
    zoomLimits() {
      const dpr = PE.App.dpr;
      const W = this.scale.width, H = this.scale.height;
      const { box } = this.room;
      const { w, h } = this.view;
      const fitRoom = Math.min(W / w, H / h);
      const fitSetup = W / (box.halfW * 2 + 24);
      // cover: as close as needed for the room picture to fill the whole screen, with no dark bands (job 17).
      // Job 37: never so close that the bench pictures go blurry. Aaron's first benches are small pictures (about 480
      // pixels across, shown 1,250 wide), so the camera stops where one of their pixels covers SHARP screen pixels.
      let artScale = 0;
      for (let si = 0; si < this.stationCount(); si++) {
        const st = this.stationData(si);
        if (st) artScale = Math.max(artScale, Layout.model(PE.Data, st.model, this.faceOf(si)).frame.s);
      }
      const sharp = artScale ? SHARP / artScale : Infinity;
      const max = Math.max(Math.min(1.7 * dpr, sharp), fitSetup, Math.max(W / w, H / h));
      return { min: Math.min(fitRoom, fitSetup) * 0.96, fitSetup, cover: Math.max(W / w, H / h), max };
    }

    // Default: as close as the pots you own allow, so early plants aren't tiny and are easy to tap.
    defaultZoom() {
      const lim = this.zoomLimits();
      let cap = 2;
      this.g.grow.eachStation((f, si, st) => { if (f === this.fid) cap = Math.max(cap, st.pots.length); });
      if (this.testOverride) cap = 7;
      const width = cap >= 7 ? this.room.box.halfW * 2 + 24 : Math.max(1050, (cap + 2) * WORLD.potSpacing + 260);
      // Never so far back that the room leaves dark bands on a tall phone: the room fills the screen and you pan round it.
      return Phaser.Math.Clamp(Math.max(this.scale.width / width, lim.cover), lim.fitSetup, lim.max);
    }

    setUpCamera() {
      const cam = this.cameras.main;
      const memory = (PE.App.cameraMemory || {})[this.fid];
      // The room grew: the camera pulls back to show it, rather than staying where it was.
      const saved = memory && memory.size === this.roomSize ? memory : null;
      this.stageOn = !this.testOverride && this.wantsStage();
      if (this.stageOn) {
        // First play: right in on one pot under one bulb, filling the screen.
        const s0 = this.room.stations[0];
        cam.setZoom(this.stageZoom());
        cam.centerOn(s0.x, s0.y - 200);
      } else if (saved) {
        cam.setZoom(saved.zoom);
        cam.centerOn(saved.x, saved.y);
      } else {
        cam.setZoom(this.defaultZoom());
        const s0 = this.room.stations[0];
        cam.centerOn(s0.x - (this.testOverride ? 0 : WORLD.potSpacing / 2), s0.y - WORLD.railHeight * 0.3);
      }
      cam.preRender();
      this.clampCamera(!saved && !this.stageOn);
    }

    wantsStage() {
      const s = this.g.tutorial.active() && this.fid === 'F01' ? this.g.tutorial.step() : null;
      return !!(s && s.camera === 'close');
    }
    stageZoom() { return Phaser.Math.Clamp(this.scale.width / 580, this.zoomLimits().min, this.zoomLimits().max); }
    // A smooth move of the camera. Reduced motion just goes there.
    glide(zoom, x, y, ms = 650) {
      const cam = this.cameras.main;
      const stop = () => { cam.setZoom(zoom); cam.centerOn(x, y); cam.preRender(); this.clampCamera(); };
      if (this.glideTween) this.glideTween.stop();
      if (this.calm()) { stop(); return; }
      const z0 = cam.zoom, x0 = cam.midPoint.x, y0 = cam.midPoint.y;
      this.glideTween = this.tweens.addCounter({
        from: 0, to: 1, duration: ms, ease: 'Sine.easeInOut',
        onUpdate: (tw) => { const t = tw.getValue(); cam.setZoom(z0 + (zoom - z0) * t); cam.centerOn(x0 + (x - x0) * t, y0 + (y - y0) * t); cam.preRender(); },
        onComplete: stop,
      });
    }
    // The guide's close-up ends: the camera pulls back to show more of the room.
    checkStage() {
      if (!this.stageOn || this.wantsStage()) return;
      this.stageOn = false;
      const s0 = this.room.stations[0];
      this.glide(this.defaultZoom(), s0.x - WORLD.potSpacing / 2, s0.y - WORLD.railHeight * 0.3, 900);
    }
    // ---- Close-up: double-tap a station to go right in, swipe sideways for the next one -----------------
    closeZoom() { return Phaser.Math.Clamp(this.scale.width / 1100, this.zoomLimits().min, this.zoomLimits().max); }
    enterCloseUp(si) {
      this.closeSi = si;
      const p = this.room.stations[si];
      this.glide(this.closeZoom(), p.x, p.y - 240, 320);
    }
    leaveCloseUp() {
      if (this.closeSi === undefined || this.closeSi === null) return;
      this.closeSi = null;
      const p = this.cameras.main.midPoint;
      this.glide(this.defaultZoom(), p.x, p.y, 320);
    }
    swipeCloseUp(dir) {
      const next = this.closeSi + dir;
      if (next < 0 || next >= this.stationCount()) return false;
      this.enterCloseUp(next);
      return true;
    }

    // strict: no extra travel past the picture's edges (how a room opens: filling the screen, job 17).
    clampCamera(strict = false) {
      const cam = this.cameras.main;
      const { w, h } = this.view;
      const vw = cam.width / cam.zoom, vh = cam.height / cam.zoom;
      const mid = cam.midPoint;
      // Room stays reachable behind the top bar and bottom tabs: allow some extra travel.
      const extraY = strict ? 0 : 130 * PE.App.dpr / cam.zoom;
      const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
      cam.centerOn(clamp(mid.x, vw / 2, w - vw / 2), clamp(mid.y, vh / 2 - extraY, h - vh / 2 + extraY));
      (PE.App.cameraMemory = PE.App.cameraMemory || {})[this.fid] = { zoom: cam.zoom, x: cam.midPoint.x, y: cam.midPoint.y, size: this.roomSize };
    }

    setZoomAround(zoom, sx, sy) {
      const cam = this.cameras.main;
      const lim = this.zoomLimits();
      const before = cam.getWorldPoint(sx, sy);
      cam.setZoom(Phaser.Math.Clamp(zoom, lim.min, lim.max));
      cam.preRender();
      const after = cam.getWorldPoint(sx, sy);
      cam.scrollX += before.x - after.x;
      cam.scrollY += before.y - after.y;
      cam.preRender();
      this.clampCamera();
    }

    setUpInput() {
      const input = this.input;
      input.addPointer(2);
      const moved = 12 * PE.App.dpr;
      let drag = null, pinch = null;

      // A touch that started on a menu is the menu's, never the room's.
      const onCanvas = (p) => !p.event || p.event.target === this.game.canvas;
      const menuOpen = () => !!PE.Dom.panelRoute || !!PE.Dom.modalNow;

      input.on('pointerdown', (p) => {
        if (!onCanvas(p) || menuOpen()) { drag = null; return; }
        if (PE.RoomSpots.down(this, p)) { drag = null; return; }
        const a = input.pointer1, b = input.pointer2;
        if (a.isDown && b.isDown) {
          this.closeSi = null;
          pinch = { dist: Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y), zoom: this.cameras.main.zoom };
          drag = null;
        } else {
          // A finger down on a station with something ripe: a flick of the harvest tool (job 18, js/ui/grow_tools.js),
          // not a pan. A plain tap there still does what a tap does.
          if (!this.testOverride && this.ripeUnder(p.x, p.y)) {
            const r = this.game.canvas.getBoundingClientRect();
            if (PE.GrowTools.flickStart(r.left + (p.x * r.width) / this.scale.width, r.top + (p.y * r.height) / this.scale.height)) { drag = null; return; }
          }
          drag = { id: p.id, sx: p.x, sy: p.y, lastX: p.x, lastY: p.y, moved: false };
        }
      });
      input.on('pointermove', (p) => {
        const cam = this.cameras.main;
        if (PE.RoomSpots.drag(this, p)) return;
        if (pinch && input.pointer1.isDown && input.pointer2.isDown) {
          const a = input.pointer1, b = input.pointer2;
          const d = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
          this.setZoomAround((pinch.zoom * d) / pinch.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
          return;
        }
        if (!drag || p.id !== drag.id || !p.isDown) return;
        if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > moved) drag.moved = true;
        if (drag.moved) {
          // In a close-up, sideways is for the next station.
          if (this.closeSi === null || this.closeSi === undefined) cam.scrollX -= (p.x - drag.lastX) / cam.zoom;
          cam.scrollY -= (p.y - drag.lastY) / cam.zoom;
          cam.preRender();
          this.clampCamera();
        }
        drag.lastX = p.x; drag.lastY = p.y;
      });
      input.on('pointerup', (p) => {
        if (PE.RoomSpots.up(this, p)) return;
        if (pinch) { if (!input.pointer1.isDown && !input.pointer2.isDown) pinch = null; drag = null; return; }
        if (drag && p.id === drag.id) {
          if (!drag.moved) this.tapAt(p.x, p.y);
          else if (this.closeSi !== null && this.closeSi !== undefined && Math.abs(p.x - drag.sx) > 70 * PE.App.dpr && Math.abs(p.x - drag.sx) > Math.abs(p.y - drag.sy)) this.swipeCloseUp(p.x < drag.sx ? 1 : -1);
        }
        drag = null;
      });
      input.on('wheel', (p, over, dx, dy) => this.setZoomAround(this.cameras.main.zoom * (dy > 0 ? 0.9 : 1.1), p.x, p.y));
    }

    // ---- Tapping ----------------------------------------------------------------------------------
    // Is this canvas point on a station that has a ripe plant? (Then a swipe there is a flick, job 18.)
    ripeUnder(sx, sy) {
      const pt = this.cameras.main.getWorldPoint(sx, sy);
      const hit = this.hitAt(pt.x, pt.y);
      if (!hit || hit.ghost || hit.pump || hit.spray || hit.si === undefined) return false;
      const now = this.g.now();
      return this.stationData(hit.si).pots.some((q) => q && now >= q.readyMs);
    }
    hitAt(wx, wy) {
      const pump = this.hitPump(wx, wy);
      if (pump) return pump;
      const owned = this.stationCount();
      const box = this.room.box;
      if (this.ghost !== null && this.ghost !== undefined) {
        const q = this.room.stations[this.ghost], F = this.room.foot;
        if (wx > q.x + F.l && wx < q.x + F.r && wy > q.y + F.t - 200 && wy < q.y + F.b) return { ghost: true };
      }
      // Job 47: benches stand in rows, so a bench's tall outline reaches up over the row behind it. Pots come first, front
      // bench first, so a pot on a back bench can be touched through the frame in front; then a bench's frame, light etc.
      const inBox = (si) => { const pos = this.room.stations[si]; return Math.abs(wx - pos.x) <= box.halfW && wy >= pos.y - box.up && wy <= pos.y + box.down; };
      const order = [...Array(owned).keys()].sort((a, b) => this.room.stations[b].y - this.room.stations[a].y || b - a);
      for (const si of order) {
        if (!inBox(si)) continue;
        const pos = this.room.stations[si];
        const st = this.stationData(si);
        // Front pots are nearest the camera, so they're checked first.
        const face = this.faceOf(si);
        const pots = st.pots.map((_, pi) => pi).sort((a, b) => Layout.slotY(PE.Data, st.model, b, face) - Layout.slotY(PE.Data, st.model, a, face));
        for (const pi of pots) {
          const at = Layout.potAt(PE.Data, st.model, pi, face);
          const ax = pos.x + at.x, ay = pos.y + at.y;
          // A far pot on a sideways bench is smaller and closer to its neighbours, so its touch area is too.
          const half = at.k < 1 ? 70 * at.k : WORLD.potSpacing / 2;
          if (Math.abs(wx - ax) <= half && wy <= ay + 56 * at.k && wy >= ay - (at.k < 1 ? 60 : 240) * at.k) return { si, pi };
        }
      }
      for (const si of order) {
        if (!inBox(si)) continue;
        const pos = this.room.stations[si];
        const st = this.stationData(si);
        const face = this.faceOf(si);
        // Above a bench's beam it's only its light and cables: anything else there belongs to the bench behind.
        const part = this.partAt(st, pos, wx, wy, face);
        if (!part && wy < pos.y - WORLD.bodyUp && order.some((b) => b !== si && inBox(b) && this.room.stations[b].y < pos.y)) continue;
        return { si, pi: null, part };
      }
      return null;
    }
    // Which piece of a station a point is on (job 18: touch the thing to upgrade it): the light, the sprinkler or the
    // computer. Null for the rest of it.
    partAt(st, pos, wx, wy, face) {
      const M = Layout.model(PE.Data, st.model, face);
      const O = Layout.overhead(PE.Data, st.model, st.levels.lights, st.levels.sprinkler, face);
      const x = wx - pos.x, y = wy - pos.y;
      if (Math.abs(x - M.computer.x) < 130 && y > M.computer.y - 380 && y < M.computer.y + 20) return 'computer';
      if (Math.abs(x - O.x) < O.L.w / 2 + 20 && y >= O.lightTop - 20 && y < O.lightBottom) return 'lights';
      if (Math.abs(x - O.x) < O.S.w / 2 + 40 && y >= O.sprTop && y < O.sprBottom + 40) return 'sprinkler';
      return null;
    }

    tapAt(sx, sy) {
      const pt = this.cameras.main.getWorldPoint(sx, sy);
      const hit = this.hitAt(pt.x, pt.y);
      if (this.testOverride) return;
      if (PE.GrowTools.swallowTap()) return;
      if (PE.Tutorial.blocksTap(sx / PE.App.dpr, sy / PE.App.dpr)) return;   // job 58b: outside the guide's spotlight
      const g = this.g;
      // Job 47: whatever bench was touched is the one being worked on, for a moment (the ones in front go see-through).
      if (hit && hit.si !== undefined && !hit.ghost) this.working(hit.si);
      // The pump and Spray! work at once: you tap the pump again and again.
      if (hit && (hit.pump || hit.spray)) { this.tapPump(hit); return; }
      // A ripe plant is picked at once. Anything else waits a moment, in case it's the first of a double-tap.
      const ripe = hit && !hit.ghost && hit.pi !== null && (() => { const p = this.stationData(hit.si).pots[hit.pi]; return p && g.now() >= p.readyMs; })();
      if (ripe) { g.grow.harvest(this.fid, hit.si, hit.pi); return; }
      // A helper in the gaps between setups: tap for a tip or a joke.
      if (!hit && this.helperLife) {
        const e = this.helperLife.tap(pt.x, pt.y);
        if (e) { g.helpers.chat(e.id); return; }
      }
      // Job 26: the lounge's TV or seat: its menu (change the TV or the seat).
      if (!hit && PE.Lounge.hit(this, pt.x, pt.y)) { PE.App.openPanel('lounge', { fid: this.fid }); return; }
      if (this.tapWait) {
        this.tapWait.remove();
        this.tapWait = null;
        if (this.closeSi !== null && this.closeSi !== undefined) this.leaveCloseUp();
        else if (hit && !hit.ghost) this.enterCloseUp(hit.si);
        return;
      }
      if (!hit) { this.tapWait = this.time.delayedCall(240, () => { this.tapWait = null; }); return; }
      if (g.tutorial.active()) { this.actOnTap(hit); return; }
      this.tapWait = this.time.delayedCall(240, () => { this.tapWait = null; this.actOnTap(hit); });
    }
    actOnTap(hit) {
      if (PE.Dom.panelRoute || PE.Dom.modalNow) return;
      const g = this.g;
      if (hit.ghost) {
        const r = g.facilities.buyStation(this.fid);
        if (!r.ok) { PE.Dom.toast(r.why === 'cash' ? 'Not enough cash yet' : 'This one opens as the place grows'); g.emit('lockedTap', {}); } else PE.App.saveGame();
        return;
      }
      const { si, pi } = hit;
      if (pi === null) {
        PE.App.openPanel('station', { fid: this.fid, si });
        // Tapped the light, the sprinkler or the computer: its upgrade is right there, lit up.
        if (hit.part) setTimeout(() => PE.Dom.spotlight && PE.Dom.spotlight(`#panel [data-act="up:${hit.part}"]`), 60);
        return;
      }
      const p = this.stationData(si).pots[pi];
      this.touchPot(si, pi);
      // An empty pot: your seeds pop up beside it, to drag one on (job 18, js/ui/grow_tools.js).
      if (!p) { PE.GrowTools.openStash(si, pi); return; }
      if (g.now() >= p.readyMs) g.grow.harvest(this.fid, si, pi);
      else PE.App.openPanel('plant', { fid: this.fid, si, pi });
    }
    // Page point to room point: the drag tools use this.
    pageToWorld(px, py) {
      const r = this.game.canvas.getBoundingClientRect();
      return this.cameras.main.getWorldPoint(((px - r.left) * this.scale.width) / r.width, ((py - r.top) * this.scale.height) / r.height);
    }

    // Where a pot is on screen, in page points. Used by the automatic browser test to really tap it.
    potPagePoint(si, pi) {
      const pos = this.room.stations[si];
      const m = this.stationData(si).model;
      const at = Layout.potAt(PE.Data, m, pi, this.faceOf(si));
      return this.worldToPage(pos.x + at.x, pos.y + at.y - 30 * at.k);
    }
    // Job 37: the box round a pot as it's drawn (its rim to the tray's lip, its width), in page points. The guide's
    // highlight wraps this, so it sits round the pot itself.
    potPageBox(si, pi) {
      const pos = this.room.stations[si];
      const st = this.stationData(si);
      const spot = Layout.potSpot(PE.Data, st.model, pi, st.levels.pots, this.faceOf(si));
      const a = this.worldToPage(pos.x + spot.x - spot.w / 2, pos.y + spot.top);
      const b = this.worldToPage(pos.x + spot.x + spot.w / 2, pos.y + spot.front);
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    }
    // Which way a station faces (job 19): 'front', or 'left' / 'right' where its room spot says so (only models with a
    // side view of the bench can; the rest face the front).
    faceOf(si) {
      const want = this.testOverride && this.testOverride.face ? this.testOverride.face : (this.room.spots && this.room.spots[si] && this.room.spots[si].face) || 'front';
      return Layout.faceFor(PE.Data, this.stationData(si).model, want);
    }
    benchPagePoint(si) { const pos = this.room.stations[si]; return this.worldToPage(pos.x, pos.y + 150); }
    // Moves the camera, if it has to, so a station's pots can be seen. Used by the first-time guide.
    showStation(si) {
      const pos = this.room.stations[si];
      const cam = this.cameras.main;
      const v = cam.worldView;
      const margin = 170 * PE.App.dpr / cam.zoom;
      if (pos.y > v.y + margin && pos.y < v.bottom - margin) return;
      cam.centerOn(pos.x - WORLD.potSpacing / 2, pos.y - WORLD.railHeight * 0.3);
      cam.preRender();
      this.clampCamera();
    }
    // Moves the camera, if it has to, so one pot can be seen, side to side as well as up and down (the guide uses it).
    showPot(si, pi) {
      const pos = this.room.stations[si];
      const at = Layout.potAt(PE.Data, this.stationData(si).model, pi, this.faceOf(si));
      const x = pos.x + at.x, y = pos.y + at.y - 60;
      const cam = this.cameras.main, v = cam.worldView;
      const m = 150 * PE.App.dpr / cam.zoom;
      if (x > v.x + m && x < v.right - m && y > v.y + m && y < v.bottom - m) return;
      cam.centerOn(x, y);
      cam.preRender();
      this.clampCamera();
    }
    worldToPage(wx, wy) {
      const cam = this.cameras.main;
      const r = this.game.canvas.getBoundingClientRect();
      const sx = (wx - cam.midPoint.x) * cam.zoom + cam.width / 2;
      const sy = (wy - cam.midPoint.y) * cam.zoom + cam.height / 2;
      return { x: r.left + (sx * r.width) / this.scale.width, y: r.top + (sy * r.height) / this.scale.height };
    }

    onGameEvent(type, e) {
      if (type === 'harvest' && e.facility === this.fid) { this.playHarvest(e); this.floatHarvest(e); }
      if (this.helperLife) {
        if (type === 'harvest' && e.facility === this.fid) {
          const haze = this.helperLife.list.find((x) => x.id === 'HAZE');
          // A high-quality bud gets a closer look from Uncle Haze.
          if (haze && e.grade >= 3 && haze.state !== 'chat' && !this.helperLife.frozen()) { this.helperLife.liveMove(haze, 'inspect'); } else this.helperLife.react('harvest');
        }
        else if (type === 'lockedTap') this.helperLife.react('locked');
      }
      if (type === 'watered' && e.facility === this.fid) this.splash(e.station);
      if (type === 'sprayed' && e.facility === this.fid) this.sprayed(e.station);
      if (type === 'pumped' && e.facility === this.fid) { this.wobblePump(e.station); this.lastRefresh = 0; }
    }

    floatHarvest(e) {
      const pos = this.room.stations[e.station];
      const at = Layout.potAt(PE.Data, this.stationData(e.station).model, e.pot, this.faceOf(e.station));
      const x = pos.x + at.x, y = pos.y + at.y - 150;
      const grade = this.bal.quality.grades[e.grade];
      const label = `+$${PE.Money.format(e.cash)}${e.grade > 0 ? ' ' + grade.name : ''}${e.doubled ? ' x2!' : ''}${e.wilted ? ' (wilted)' : ''}`;
      const t = this.add.text(x, y, label, {
        fontFamily: FONT, fontStyle: 'bold', fontSize: '30px', color: e.grade >= 3 ? '#ffd84d' : '#c6ff3d', stroke: '#1d0f33', strokeThickness: 6,
      }).setOrigin(0.5).setDepth(100001);
      const still = PE.App.calm();
      this.tweens.add({ targets: t, y: still ? y : y - 70, alpha: 0, duration: still ? 900 : 1100, ease: 'Sine.easeOut', onComplete: () => t.destroy() });
    }

    // The sprinkler's spray bursts for a moment, and a "+" pops, when you water.
    splash(si) {
      const v = this.stationViews.get(si);
      const pos = this.room.stations[si];
      if (!pos) return;
      const t = this.add.text(pos.x, pos.y - 300, 'Watered!', { fontFamily: FONT, fontStyle: 'bold', fontSize: '34px', color: '#7fe9ff', stroke: '#140a24', strokeThickness: 6 }).setOrigin(0.5).setDepth(100001);
      const still = this.calm();
      this.tweens.add({ targets: t, y: still ? t.y : t.y - 60, alpha: 0, duration: still ? 700 : 950, onComplete: () => t.destroy() });
      if (v && v.spray && !still) {
        v.spray.setVisible(v.shown !== false).setAlpha(1);
        this.tweens.add({ targets: v.spray, alpha: v.sprayAnim ? 0.92 : 0.5, duration: 700 });
      }
    }

    // ---- The harvest: the plant is stripped, its buds fly to the top bar. Under 1.5 seconds, and any touch skips it. ----
    budPieces(strainId, f) {
      const key = 'buds-' + strainId;
      if (this.textures.exists(key)) return key;
      const sheet = this.textures.get('sheet-' + strainId);
      const src = sheet && sheet.getSourceImage();
      if (!src || !src.width) return null;
      const size = 64, S = PE.UI.SHEET_SCALE;
      const canvas = this.textures.createCanvas(key, size * 8, size);
      if (!canvas) return null;
      const c = canvas.getContext();
      // Round patches cut from the top of this strain's own mature picture: nothing newly drawn.
      for (let i = 0; i < 8; i++) {
        const u = 0.28 + 0.44 * ((i * 0.618) % 1), v = 0.08 + 0.42 * ((i * 0.37) % 1);
        const sw = f.w * S * 0.2;
        const sx = f.x * S + f.w * S * u - sw / 2, sy = f.y * S + f.h * S * v - sw / 2;
        c.save();
        c.beginPath();
        c.arc(i * size + size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
        c.clip();
        c.drawImage(src, sx, sy, sw, sw, i * size, 0, size, size);
        c.restore();
        canvas.add('b' + i, 0, i * size, 0, size, size);
      }
      canvas.refresh();
      return key;
    }
    finishHarvestAnims() {
      const list = this.harvestAnims;
      this.harvestAnims = [];
      list.forEach((a) => a.finish());
    }
    playHarvest(e) {
      const v = this.stationViews.get(e.station);
      const pv = v && v.pots[e.pot];
      if (!pv || !pv.img || v.shown === false || this.testOverride) return;
      const img = pv.img;
      pv.img = null;
      pv.key = undefined;
      if (pv.tween) { pv.tween.stop(); pv.tween = null; }
      if (pv.fx) { pv.fx.destroy(); pv.fx = null; }
      if (pv.glow) { pv.glowTween && pv.glowTween.stop(); pv.glow.destroy(); pv.glow = null; pv.glowTween = null; }
      if (img.type !== 'Image') { img.destroy(); return; }
      const calm = this.calm();
      const cam = this.cameras.main;
      const parts = [img];
      const tweens = [];
      const f = PE.Data.strainFrames.sheets[e.strainId].frames[5];
      const width = f.w * WORLD.plantScale;
      const x = img.x, base = img.y, tall = f.h * WORLD.plantScale;
      img.setTint(0xffffff);
      let finished = false;
      let toJar = false, landed = false;   // buds heading for the stash jar, and whether one has reached it
      // Ended early (a touch skips it, or a slow frame ran its clock out): the jar still gets its bump if buds were on their way.
      const anim = { finish: () => { if (finished) return; finished = true; tweens.forEach((t) => t.stop()); parts.forEach((o) => { if (o.scene) o.destroy(); }); if (toJar && !landed && PE.GrowTools) PE.GrowTools.jarLanded(); } };
      this.harvestAnims.push(anim);
      const done = () => { anim.finish(); this.harvestAnims = this.harvestAnims.filter((a) => a !== anim); };

      // The stripped stalk takes the plant's place, lined up by its stem. If its picture can't load, the plant just fades.
      const art = PE.Data.plantArt[e.strainId];
      const toStalk = (key) => {
        if (finished || !img.scene || !art || !art.stalk) return;
        const [w, h, stem] = art.stalk;
        const k = width / w;
        const stalk = this.add.image(x, base, key).setOrigin(stem, 1).setDisplaySize(w * k, h * k).setDepth(img.depth);
        parts.push(stalk);
        img.setVisible(false);
        if (!calm) tweens.push(this.tweens.add({ targets: stalk, delay: 550, duration: 650, alpha: 0, scaleX: stalk.scaleX * 0.82, scaleY: stalk.scaleY * 0.82, ease: 'Sine.easeIn' }));
      };
      this.loadPlantArt('stalk', e.strainId, toStalk);
      tweens.push(this.tweens.add({ targets: img, alpha: calm ? 0.5 : 0, duration: calm ? 200 : 700 }));
      if (calm) { tweens.push(this.tweens.addCounter({ from: 0, to: 1, duration: 450, onComplete: done })); return; }

      // 4 to 8 bud pieces pop off and arc into the stash jar in the corner (or the top bar's cash if the jar isn't showing).
      // They're cut from the strain's own picture; BUD-01 stands in for them if that isn't ready.
      const key = this.budPieces(e.strainId, f) || (this.textures.exists('ui-BUD-01') ? 'ui-BUD-01' : null);
      const jarAt = PE.GrowTools && PE.GrowTools.jarPoint();
      toJar = !!jarAt;
      const cash = document.querySelector('.cash');
      const r = this.game.canvas.getBoundingClientRect();
      const box = jarAt ? { left: jarAt.x, top: jarAt.y, width: 0, height: 0 } : cash ? cash.getBoundingClientRect() : { left: r.left + 60, top: r.top + 20, width: 0, height: 0 };
      const target = cam.getWorldPoint(((box.left + box.width / 2 - r.left) * this.scale.width) / r.width, ((box.top + box.height / 2 - r.top) * this.scale.height) / r.height);
      const n = Math.min(8, 4 + e.grade + (this.harvestAnims.length > 3 ? -2 : 1));
      // About 30 screen pixels across whatever the zoom, so they read as buds on a phone.
      const budSize = Math.max(40, (30 * this.scale.width) / (r.width * cam.zoom));
      if (key) for (let i = 0; i < n; i++) {
        const sx = x + (i - (n - 1) / 2) * (width / n) * 0.8, sy = base - tall * (0.45 + 0.4 * ((i * 0.618) % 1));
        const bud = key === 'ui-BUD-01' ? this.add.image(sx, sy, key) : this.add.image(sx, sy, key, 'b' + (i % 8));
        bud.setDepth(100000 + i).setDisplaySize(budSize, budSize);
        parts.push(bud);
        const apexX = sx + (i - n / 2) * 30, apexY = sy - 110 - (i % 3) * 30;
        tweens.push(this.tweens.addCounter({
          from: 0, to: 1, delay: i * 45, duration: 760, ease: 'Sine.easeIn',
          onUpdate: (tw) => {
            const t = tw.getValue(), a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t;
            bud.setPosition(a * sx + b * apexX + c * target.x, a * sy + b * apexY + c * target.y);
            bud.setDisplaySize(budSize * (1 - t * 0.35), budSize * (1 - t * 0.35));
          },
          onComplete: () => { bud.setVisible(false); if (jarAt && PE.GrowTools) { landed = true; PE.GrowTools.jarLanded(); } },
        }));
      }
      // The +N counter at the plant.
      const label = this.add.text(x, base - tall - 20, `+${n}`, { fontFamily: FONT, fontStyle: '900', fontSize: '46px', color: '#c6ff3d', stroke: '#140a24', strokeThickness: 7 }).setOrigin(0.5).setDepth(100002);
      parts.push(label);
      tweens.push(this.tweens.add({ targets: label, y: label.y - 70, alpha: 0, duration: 1100, ease: 'Sine.easeOut' }));
      tweens.push(this.tweens.addCounter({ from: 0, to: 1, duration: 1300, onComplete: done }));
    }
    // A wilted plant or stalk picture, fetched the first time it's needed.
    loadPlantArt(kind, strainId, ready) {
      const n = strainId.replace('STR-', '');
      const key = `${kind}-${strainId}`;
      if (this.textures.exists(key)) { ready(key); return; }
      const img = new Image();
      img.onload = () => { if (this.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return; if (!this.textures.exists(key)) this.textures.addImage(key, img); ready(key); };
      img.src = kind === 'stalk' ? `assets/plants_stalk/STALK-STR-${n}.webp` : `assets/plants_wilted/WILT-STR-${n}.webp`;
    }

    // ---- Stations ------------------------------------------------------------------------------------
    stationCount() {
      return this.testOverride ? this.testOverride.stations.length : this.g.facilities.ownedStationCount(this.fid);
    }

    stationData(si) {
      return this.testOverride ? this.testOverride.stations[si] : this.g.grow.stationOf(this.fid, si);
    }

    // Haze and friends wander the gaps between the setups. Not during the guide: Haze is talking to you then.
    buildLife() {
      const R = this.room, box = R.box;
      const opts = { height: PE.Anim.PERSON_H.grow, speed: 240, near: 1000, depth: 40000, textScale: () => PE.App.dpr / this.cameras.main.zoom };
      // They walk on the open floor, in the gaps: never across a setup, or the spot of one still to come, and not in the strip
      // just behind one either (they're drawn in front, so it would look like walking through it).
      const spots = R.stations.slice(0, Math.max(this.open, this.stationCount()));
      // Job 47: benches stand in rows with walking lanes between them. A bench blocks its floor (and a little round it);
      // a helper in the lane behind a row is drawn behind that row (depthAt), so it never looks like walking through it.
      const F = R.foot || { t: -60, b: 480 };
      const blocked = (x, y) => spots.some((q) => x > q.x - box.halfW - 30 && x < q.x + box.halfW + 30 && y > q.y + F.t - 60 && y < q.y + box.down + 40) || PE.RoomProps.blocks(this.roomProps, x, y) || PE.Lounge.blocks(this, x, y);
      this.walkWorld = R.picture ? PE.RoomArt.floorWorld(R, blocked, { ...opts, step: 80 }) : null;
      const world = this.walkWorld;
      if (!world || !world.spots.length) { this.helperLife = false; return; }
      world.depthAt = (x, y) => this.laneDepth(x, y, spots);
      world.plantFor = (e, wilted) => this.plantForBudz(e, wilted);
      world.plantLook = (e) => this.plantForHaze(e);
      // Job 26: the lounge. In a room with a sofa, now and then all three helpers come in (a rare treat: all three on it).
      world.lounge = PE.Lounge.world(this);
      if (world.lounge && world.lounge.kind === 'SOFA' && (window.__allThree || Math.random() < PE.Data.lounge.allThree)) world.ids = ['HAZE', 'BUDZ', 'LEAFY'];
      // Job 22: Leafy's rare phone call to Haze. Never on the first visit to this room, in the guide, in a menu or
      // pop-up, while Haze is talking to you, or while you're touching the screen (dragging, planting, panning).
      world.callOk = () => !this.firstVisit && !this.g.tutorial.active() && !PE.Dom.panelRoute && !PE.Dom.modalNow
        && !PE.Dom.isTouching() && !(PE.GrowTools && (PE.GrowTools.drag || PE.GrowTools.stashAt))
        && !(PE.HelperUI && PE.HelperUI.now) && !(PE.ChestReveal && PE.ChestReveal.now);
      this.helperLife = new PE.HelperLife.Life(this, world);
    }
    // Job 47: a helper standing at (x, y) in the lane just behind a bench (its tall parts rise over that spot) is drawn behind
    // that bench: just under the bench's back depth. Anywhere else: null (the normal, in front of everything).
    laneDepth(x, y, spots) {
      const box = this.room.box;
      let d = null;
      for (const q of spots) {
        if (Math.abs(x - q.x) < box.halfW + 200 && y < q.y - 60 && y > q.y - box.up) { const dq = q.y - 481; if (d === null || dq < d) d = dq; }
      }
      return d;
    }
    // For Budz: the way to a spot just behind a plant, a little further up the screen than its pot, and how deep to draw him
    // on each stretch so the plant is in front of him. A thirsty or wilted plant if wilted, otherwise a growing one.
    plantForBudz(e, wilted) {
      const now = this.g.now();
      const found = [];
      for (let si = 0; si < this.stationCount(); si++) {
        const v = this.stationViews.get(si);
        this.stationData(si).pots.forEach((p, pi) => {
          if (!p || !v || !v.pots || !v.pots[pi] || !v.pots[pi].spot) return;
          const health = this.g.grow.plantHealth(this.fid, si, p, now);
          if (wilted ? health.wilted : !health.wilted) found.push({ si, pi, spot: v.pots[pi].spot, kind: this.plantKind(si, p, now) });
        });
      }
      if (!found.length) return null;
      const t = found[Math.floor(Math.random() * found.length)];
      const pos = this.room.stations[t.si];
      const x = pos.x + t.spot.x;
      const potDepth = pos.y + t.spot.y;
      const y = pos.y + t.spot.top - 8;                 // his feet, behind the rim of the pot
      const backY = pos.y - this.room.box.up - 20;      // the gap behind the whole setup
      const here = [e.actor.x, e.actor.y];
      const front = e.actor.fixedDepth;
      this.budzAt = { si: t.si, pi: t.pi, x, y, potDepth, kind: t.kind };
      // Along the open floor to the gap behind that setup, then in behind the plant.
      const floor = this.walkWorld && this.walkWorld.route(here, [x, Math.max(backY, pos.y - 600)]);
      if (floor && floor.length > 1) {
        const way = [here, ...floor.slice(1), [x, backY], [x, y]];
        const n = way.length - 1;
        return { way, kind: t.kind, depths: [...Array(n - 1).fill(front), potDepth - 1], backDepths: [potDepth - 1, ...Array(n - 1).fill(front)] };
      }
      const way = [here, [here[0], backY], [x, backY], [x, y]];
      return { way, kind: t.kind, depths: [front, front, potDepth - 1], backDepths: [potDepth - 1, front, front] };
    }
    // Job 19B: what a helper would say about a plant: ripe (a top grade is "nice"), thirsty, or still growing.
    plantKind(si, p, now = this.g.now()) {
      const health = this.g.grow.plantHealth(this.fid, si, p, now);
      if (health.wilted || health.lost > 0) return 'thirsty';
      if (now >= p.readyMs) return p.q >= 3 ? 'nice' : 'ripe';
      return 'growing';
    }
    // For Haze (job 19B): the open floor just in front of a planted pot, to stand and look it over. A full water tank on
    // that station gets a word too, now and then.
    plantForHaze(e) {
      const W = this.walkWorld;
      if (!W) return null;
      const now = this.g.now();
      const found = [];
      for (let si = 0; si < this.stationCount(); si++) {
        const v = this.stationViews.get(si);
        this.stationData(si).pots.forEach((p, pi) => { if (p && v && v.pots && v.pots[pi] && v.pots[pi].spot) found.push({ si, pi, p, spot: v.pots[pi].spot }); });
      }
      if (!found.length) return null;
      const t = found[Math.floor(Math.random() * found.length)];
      const pos = this.room.stations[t.si];
      const x = pos.x + t.spot.x;
      // In front of it if that's open floor, otherwise the nearest open floor to the plant (often beside the setup).
      let at = null;
      for (let y = pos.y + this.room.box.down + 60, k = 0; k < 4 && !at; k++, y += 80) if (W.isOpen(x, y)) at = [x, y];
      if (!at) {
        const py = pos.y + t.spot.y;
        let best = Infinity;
        for (const p of W.spots) { const d = Math.hypot(p[0] - x, (p[1] - py) * 1.4); if (d < best) { best = d; at = [p[0], p[1]]; } }
        if (!at || best > 1400) return null;
      }
      const here = [e.actor.x, e.actor.y];
      const r = W.route(here, at);
      if (!r || r.length < 1) return null;
      const way = [here, ...r.slice(1), at];
      if (way.length < 2) return null;
      let kind = this.plantKind(t.si, t.p, now);
      if (kind === 'growing' && Math.random() < 0.5 && this.g.grow.tankLevel(this.fid, t.si, now) >= 1) kind = 'tank';
      this.hazeAt = { si: t.si, pi: t.pi, x: at[0], y: at[1], kind };
      // He faces the plant: his pictures face left, so he's mirrored when it's to his right.
      return { way, kind, flip: x > at[0] + 40 };
    }
    // Every so often: is anything newly ripe, or newly wilted?
    watchPlants() {
      const L = this.helperLife;
      if (!L) return;
      let ripe = 0, wilted = 0;
      const now = this.g.now();
      for (let si = 0; si < this.stationCount(); si++) {
        for (const p of this.stationData(si).pots) {
          if (!p || now < p.readyMs) continue;
          ripe += 1;
          if (this.g.grow.plantHealth(this.fid, si, p, now).wilted) wilted += 1;
        }
      }
      if (wilted > (this.seenWilted || 0)) L.react('wilted');
      else if (ripe > (this.seenRipe || 0)) L.react('ripe');
      this.seenWilted = wilted;
      this.seenRipe = ripe;
    }
    // ---- Job 47: benches in front go see-through while you work on one behind them --------------------------------------
    // The bench being worked on: the seed list is open on it, its menu is open, or it was touched a moment ago (watering,
    // picking, its pump). null when nothing is.
    focusStation() {
      const T = PE.GrowTools && PE.GrowTools.stashAt;
      if (T && T.fid === this.fid) return T.si;
      const r = PE.Dom.panelRoute;
      if (r && r.params && r.params.si !== undefined && (!r.params.fid || r.params.fid === this.fid)) return Number(r.params.si);
      if (this.workingSi !== undefined && this.workingSi !== null && performance.now() < (this.workingUntil || 0)) return this.workingSi;
      return null;
    }
    working(si) { this.workingSi = si; this.workingUntil = performance.now() + 3500; }
    // Which benches stand in front of bench si and over it on screen.
    inFrontOf(si) {
      const a = this.room.stations[si], box = this.room.box;
      const out = [];
      if (!a) return out;
      this.stationViews.forEach((v, b) => {
        const p = this.room.stations[b];
        if (b !== si && p && p.y > a.y + 1 && Math.abs(p.x - a.x) < box.halfW * 1.6 && p.y - box.up < a.y + box.down) out.push(b);   // its light and frame reach up over some of this one
      });
      return out;
    }
    // Each bench's see-through amount glides towards its target: 0.35 in front of the one being worked on, 1 otherwise.
    stepFade(dt) {
      const f = this.focusStation();
      const front = f === null ? [] : this.inFrontOf(f);
      this.fadeK = this.fadeK || new Map();
      this.stationViews.forEach((v, si) => {
        const want = front.includes(si) ? SEE_THROUGH : 1;
        const now = this.fadeK.has(si) ? this.fadeK.get(si) : 1;
        const next = this.calm() ? want : now + Math.sign(want - now) * Math.min(Math.abs(want - now), dt * 4);
        if (next >= 0.999 && want === 1) this.fadeK.delete(si); else this.fadeK.set(si, next);
      });
    }
    // Every picture of a bench (frame, light, cables, pots, plants, its pump, its name).
    viewObjects(v) {
      const out = [...v.parts, ...v.texts];
      for (const pv of v.pots) for (const o of [pv.tray, pv.lip, pv.back, pv.shadow, pv.light, pv.img, pv.logo, pv.logoBg, pv.fx, pv.glow, pv.halo, pv.seedIcon]) if (o) out.push(o);
      if (v.pump && v.pump.g) out.push(v.pump.g);
      if (v.pump && v.pump.img) out.push(v.pump.img);
      return out;
    }
    // Just before the frame is drawn the faded benches get their see-through; straight after, everything is put back, so the
    // room's own code (glows, sprays, tweens) never sees the faded numbers.
    applyFade(on) {
      if (!this.fadeK || !this.fadeK.size || !this.sys.isActive()) { this.fadeSaved = null; return; }
      if (on) {
        this.fadeSaved = [];
        this.fadeK.forEach((k, si) => {
          const v = this.stationViews.get(si);
          if (!v) return;
          for (const o of this.viewObjects(v)) { if (!o.scene) continue; this.fadeSaved.push([o, o.alpha]); o.setAlpha(o.alpha * k); }
        });
      } else if (this.fadeSaved) {
        for (const [o, a] of this.fadeSaved) if (o.scene) o.setAlpha(a);
        this.fadeSaved = null;
      }
    }

    update(time, delta) {
      if (!this.ready) return;
      this.stepFade(Math.min(0.1, (delta || 16) / 1000));
      PE.SprayAnim.stepAll(this, Math.min(0.1, (delta || 16) / 1000));
      this.stepHalos(time);
      this.stepPotLights(time);
      if (!this.testOverride && this.helperLife === null && !this.g.tutorial.active()) this.buildLife();
      if (this.helperLife) {
        const dt = Math.min(0.1, (delta || 16) / 1000);
        PE.Anim.stepAll(this, dt);
        this.helperLife.update(dt);
        if (PE.App.state.settings.helpers) this.helperLife.setVisible(true);
        if (time - (this.lastWatch || 0) > 3000) { this.lastWatch = time; this.watchPlants(); }
      }
      if (time - (this.lastSharp || 0) > 150) { this.lastSharp = time; PE.RoomArt.keepSharp(this, this.roomArt); }
      if (time - (this.lastRefresh || 0) < 200) return;
      this.lastRefresh = time;
      this.refresh();
    }

    refresh() {
      const count = this.stationCount();
      const now = this.testOverride ? this.testOverride.now : this.g.now();
      const f = this.g.facilities.get(this.fid);
      const size = this.testOverride ? (this.testOverride.size || 3) : this.g.facilities.roomSize(this.fid);
      const roomSig = `${count}|${f ? f.renovation : 0}|${size}`;
      if (this.roomSig && this.roomSig !== roomSig) {
        // The room grew into its next size: a knock-through, then the bigger room.
        if (this.knocking) return;
        this.knocking = true;
        if (size > this.roomSize) PE.RoomArt.knockThrough(this, () => this.scene.restart()); else this.scene.restart();
        return;
      }
      this.roomSig = roomSig;

      const B = this.bars;
      B.clear();
      this.drawGhost();
      this.checkStage();
      const arrows = [];
      const seen = this.cameras.main.worldView;
      for (let si = 0; si < count; si++) {
        const st = this.stationData(si);
        const pos = this.room.stations[si];
        const view = this.viewFor(si, st, pos);
        let growing = false;
        st.pots.forEach((p, pi) => {
          this.updatePot(view, si, st, pi, p, now, pos);
          if (p) growing = true;
          const spot = Layout.potSpot(PE.Data, st.model, pi, st.levels.pots, this.faceOf(si));
          const x = pos.x + spot.x, y = pos.y;
          const pv = view.pots[pi];
          if (pv.seedIcon) pv.seedIcon.setVisible(!p);
          if (!p) {
            if (this.textures.exists('ui-ACT-01')) {
              // The real plant icon on an empty pot.
              if (!pv.seedIcon) pv.seedIcon = this.add.image(x, y + spot.rim - 30 * spot.k, 'ui-ACT-01').setDisplaySize(84 * spot.k, 84 * spot.k).setDepth(y + spot.y + 8);
            } else {
              B.lineStyle(6, 0xc6ff3d, 0.95);
              B.lineBetween(x - 14, y + spot.rim - 18, x + 14, y + spot.rim - 18);
              B.lineBetween(x, y + spot.rim - 32, x, y + spot.rim - 4);
            }
          } else if (now < p.readyMs) {
            const t = this.g.grow.potProgress(p, now);
            const by = y + spot.front + 8;
            B.fillStyle(0x000000, 0.6).fillRect(x - 46, by, 92, 12);
            B.fillStyle(0xc6ff3d, 1).fillRect(x - 45, by + 1, 90 * t, 10);
          }
        });
        const due = !this.testOverride && this.g.grow.serviceDue(this.fid, si);
        this.updateGadgets(view, si, st, pos, growing, now);
        // Something needs you, off the side of the screen: a red arrow points to it.
        if (!this.testOverride && (pos.x < seen.x || pos.x > seen.right || pos.y - 260 < seen.y || pos.y - 260 > seen.bottom) && (due && growing || st.pots.some((p) => p && now >= p.readyMs))) {
          arrows.push({ id: 's' + si, x: pos.x, y: pos.y - 260, tap: () => this.glide(this.cameras.main.zoom, pos.x, pos.y - 240, 300) });
        }
        if (due && !view.water && this.textures.exists('ui-ACT-04')) view.water = this.add.image(pos.x - 220, pos.y + 150, 'ui-ACT-04').setDisplaySize(64, 64).setDepth(pos.y + 330);
        if (view.water) view.water.setVisible(due);
        this.updatePump(view, si, st, growing, now);
        this.updateSpray(view, this.sprinklerOn(view, si, growing));
      }
      if (!this.testOverride) PE.EdgeArrows.update(this, arrows);
      this.cullStations();
    }

    // The light, its cone, the water timer on the computer, the meter and the mood face.
    updateGadgets(v, si, st, pos, growing, now) {
      if (!v.ready || this.testOverride) return;
      if (v.lightOn !== growing) {
        const first = v.lightOn === undefined;
        v.lightOn = growing;
        if (v.light && v.light.setTint) { if (growing) v.light.clearTint(); else v.light.setTint(0x55505f); }
        if (v.pool) v.pool.setAlpha(growing ? POOL_ON : POOL_OFF);
        if (v.cone) {
          v.cone.wantVisible = growing;
          v.cone.setVisible(growing && v.shown !== false);
          if (growing && !first && !this.calm()) { v.cone.setAlpha(0.9); this.tweens.add({ targets: v.cone, alpha: 0.4, duration: 600, ease: 'Sine.easeOut' }); } else v.cone.setAlpha(0.4);
        }
      }
      const meter = this.g.grow.waterMeter(this.fid, si, now);
      const auto = this.g.grow.autoWaters(this.fid, si);
      const left = this.g.grow.waterSecondsLeft(this.fid, si);
      const text = auto ? 'AUTO' : left <= 0 ? 'DRY' : `${String(Math.floor(left / 3600)).padStart(2, '0')}:${String(Math.floor(left / 60) % 60).padStart(2, '0')}:${String(Math.floor(left) % 60).padStart(2, '0')}`;
      if (v.timer && v.timer.text !== text) v.timer.setText(text).setColor(left <= 0 ? '#ff6a5a' : '#7fe9ff');
      if (v.shown !== false && v.meterAt) {
        const { x, y } = v.meterAt;
        this.bars.fillStyle(0x000000, 0.65).fillRect(x - 70, y, 140, 14);
        this.bars.fillStyle(meter < 0.25 ? 0xff6a5a : 0x52e6ff, 1).fillRect(x - 68, y + 2, 136 * meter, 10);
      }
      if (v.moodImg) {
        const mood = this.g.grow.mood(this.fid, si, now);
        const key = mood === null ? null : this.moodKey(mood);
        if (!key || !this.textures.exists(key)) { v.moodImg.wantVisible = false; v.moodImg.setVisible(false); } else {
          v.moodImg.wantVisible = true;
          if (v.moodImg.texture.key !== key) v.moodImg.setTexture(key);
          v.moodImg.setDisplaySize(76, 76).setVisible(v.shown !== false);
        }
      }
    }

    // Stations off the screen aren't drawn: a big late-game room stays light.
    cullStations() {
      const v = this.cameras.main.worldView;
      const box = this.room.box;
      for (const [si, view] of this.stationViews) {
        const pos = this.room.stations[si];
        const on = pos.x + box.halfW > v.x && pos.x - box.halfW < v.right && pos.y + box.down > v.y && pos.y - box.up < v.bottom;
        if (view.shown === on) continue;
        view.shown = on;
        const set = (o) => { if (o) o.setVisible(on && o.wantVisible !== false); };
        view.parts.forEach(set);
        view.texts.forEach(set);
        set(view.pool);
        view.pots.forEach((pv) => [pv.tray, pv.lip, pv.back, pv.shadow, pv.light, pv.img, pv.logo, pv.logoBg, pv.fx, pv.glow, pv.halo].forEach((o) => { if (o) o.setVisible(on && !(o === pv.logo && !pv.logoShown)); }));
      }
    }

    // The spray: a gentle pulse while watering. Reduced motion leaves it still.
    updateSpray(view, watering) {
      const fx = view.spray;
      if (!fx) return;
      fx.wantVisible = watering;
      if (view.shown !== false) fx.setVisible(watering && (!view.sprayAnim || view.sprayAnim.ready));
      view.sprayOn = watering;
      // The animated spray moves by itself: no pulse needed.
      if (view.sprayAnim) { view.sprayAnim.on = watering; return; }
      const calm = PE.App.calm() || this.testOverride;
      if (watering && !calm && !view.sprayTween) {
        fx.setAlpha(0.45);
        const y0 = fx.y;
        view.sprayTween = this.tweens.add({ targets: fx, alpha: { from: 0.4, to: 0.8 }, y: { from: y0, to: y0 + 7 }, yoyo: true, repeat: -1, duration: 1300, ease: 'Sine.easeInOut' });
      } else if ((calm || !watering) && view.sprayTween) {
        view.sprayTween.stop();
        view.sprayTween = null;
        fx.setAlpha(0.55);
      } else if (calm && watering) fx.setAlpha(this.testOverride ? 0.85 : 0.55);
    }

    viewFor(si, st, pos) {
      const sig = `${st.model}|${this.faceOf(si)}|${st.levels.lights}|${st.levels.sprinkler}|${st.levels.pots}|${st.levels.computer}|${st.levels.capacity}|${st.pots.length}|${st.auto.harvest}|${st.auto.replant}`;
      let v = this.stationViews.get(si);
      if (v && v.sig === sig) return v;
      if (v) {
        v.gone = true;
        if (v.sprayTween) v.sprayTween.stop();
        if (v.sprayAnim) v.sprayAnim.destroy();
        if (v.pump && v.pump.bob) v.pump.bob.stop();
        if (v.water) v.water.destroy();
        v.parts.forEach((o) => o.destroy());
        v.texts.forEach((t) => t.destroy());
        if (v.pool) v.pool.destroy();
        v.pots.forEach((pv) => {
          [pv.seedIcon, pv.img, pv.logo, pv.logoBg, pv.fx, pv.tray, pv.lip, pv.back, pv.shadow, pv.light, pv.glow, pv.halo].forEach((o) => { if (o) o.destroy(); });
          if (this.potLights) this.potLights.delete(pv);
          if (this.exoticHalos) this.exoticHalos.delete(pv);
          if (pv.tween) pv.tween.stop();
          if (pv.glowTween) pv.glowTween.stop();
        });
      }
      v = { sig, parts: [], texts: [], pots: st.pots.map(() => ({})), ready: false, si };
      this.stationViews.set(si, v);
      const m = st.model, L = st.levels;
      const face = this.faceOf(si);
      const ids = [Layout.model(PE.Data, m, face).frameId, Layout.piece(PE.Data, m, 'LGT', L.lights, face).id, `M${m}-BADGE`, `M${m}-BASE`, `M${m}-TRAY`, `M${m}-LGT-${L.lights}`, `M${m}-SPR-${L.sprinkler}`, `M${m}-FX-${L.sprinkler}`, `M${m}-CMP-${L.computer}`, `M${m}-POT-${L.pots}`];
      if (PE.Data.hydroArt[`M${m}-PUMP`]) ids.push(`M${m}-PUMP`);
      // Job 37: the tray's front lips, drawn over the pots so they stand down in their holes.
      const Mf = Layout.model(PE.Data, m, face);
      if (Mf.holes) ids.push(`${Mf.frameId}-LIP`);   // job 25: the pump's own picture, once it's drawn
      PE.UI.loadHydro(this, ids, () => { if (!v.gone) { this.drawStation(v, si, st, pos); this.lastRefresh = 0; } });
      return v;
    }

    label(v, x, y, text, size, color = '#ffffff', depth = 6) {
      const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#140a24', strokeThickness: 5, resolution: 1 }).setOrigin(0.5).setDepth(depth);
      v.texts.push(t);
      return t;
    }

    // One picture of a station, or a plain block if its art couldn't be fetched.
    // Job 49: one short chain from (x, y) on the light straight up `len`, ending at a small ceiling mount whose top fades
    // away. Links alternate face-on (a ring) and edge-on (a bar), in the art's dark outline colour with a faint shine.
    // Returns where it is, for the checks.
    // Job 52: the chain is drawn ONCE into a picture (3 times sharper than the world, for close zoom) and shown as an
    // image. Drawn live, the 12 benches' chains were about 20,000 drawing steps every frame and the full room zoomed
    // out dropped under 20 frames a second.
    drawChain(holder, x, y, len) {
      const K = 3, PAD = 4;
      const W = 46 + PAD * 2, H = len + 16 + 18 + PAD * 2;
      const key = `room-chain-${Math.round(len)}`;
      if (!this.textures.exists(key)) {
        const G = this.make.graphics({ x: 0, y: 0, add: false });
        this.chainShape(G, (W / 2) * K, (H - PAD) * K, len, K);
        G.generateTexture(key, Math.ceil(W * K), Math.ceil(H * K));
        G.destroy();
      }
      const img = this.add.image(x, y + PAD, key).setOrigin(0.5, 1).setDisplaySize(W, H);
      holder.add(img);
      return { x, y, topY: y - len - 16 - 18, len };
    }

    chainShape(g, x, y, len, K) {
      const INK = 0x1d0f33, SHINE = 0x7a6896, LW = Layout.WORLD.cableWidth * 0.6 * K;
      const linkH = 30 * K, pitch = 22 * K, linkW = 18 * K;
      const mountH = 16 * K, mountW = 46 * K;
      len *= K;
      const topY = y - len;                       // the mount's underside: the chain's top
      const n = Math.max(2, Math.round((len - linkH / 2) / pitch));
      let reached = y;
      for (let i = 0; i < n; i++) {
        const cy = y - i * pitch - linkH / 2;      // link centre, working up from the light
        if (cy - linkH / 2 < topY - 2 * K) break;
        reached = cy - linkH / 2;
        if (i % 2 === 0) {
          g.lineStyle(LW, INK, 1).strokeRoundedRect(x - linkW / 2, cy - linkH / 2, linkW, linkH, linkW / 2);
          g.lineStyle(1.5 * K, SHINE, 0.9).beginPath().moveTo(x - linkW / 2 + 2 * K, cy - linkH / 4).lineTo(x - linkW / 2 + 2 * K, cy + linkH / 4).strokePath();
        } else {
          g.fillStyle(INK, 1).fillRoundedRect(x - LW / 2, cy - linkH / 2, LW, linkH, LW / 2);
          g.fillStyle(SHINE, 0.9).fillRect(x - LW / 2 + K, cy - linkH / 2 + 4 * K, 1.5 * K, linkH - 8 * K);
        }
      }
      // The top link hooks onto the mount (no gap).
      if (reached > topY) g.fillStyle(INK, 1).fillRoundedRect(x - LW / 2, topY - 2 * K, LW, reached - topY + 6 * K, LW / 2);
      // The ceiling mount: a little dark plate, its top fading into the ceiling.
      g.fillStyle(INK, 1).fillRoundedRect(x - mountW / 2, topY - mountH, mountW, mountH, 4 * K);
      g.fillStyle(SHINE, 0.8).fillRect(x - mountW / 2 + 4 * K, topY - mountH + 3 * K, mountW - 8 * K, 2 * K);
      for (let k = 1; k <= 6; k++) g.fillStyle(INK, 0.85 - k * 0.14).fillRect(x - mountW / 2 + 4 * K, topY - mountH - k * 3 * K, mountW - 8 * K, 3 * K);
    }

    part(v, id, x, y, w, h, depth, originX = 0.5, originY = 0.5) {
      const key = 'hy-' + id;
      const o = this.textures.exists(key)
        ? this.add.image(x, y, key).setOrigin(originX, originY).setDisplaySize(w, h)
        : this.add.rectangle(x, y, w, h, 0x777788).setOrigin(originX, originY);
      o.setDepth(depth);
      v.parts.push(o);
      return o;
    }

    // Built from the pieces, every one at its own level. Layout says where each goes.
    drawStation(v, si, st, pos) {
      const D = PE.Data;
      const m = st.model, L = st.levels;
      const face = this.faceOf(si);
      const M = Layout.model(D, m, face);
      const F = M.frame;
      const back = pos.y - 480;   // behind every pot and plant of this station

      // The frame, in three slices: the band with only the posts in it stretches, so the rail clears the plants.
      const key = 'hy-' + M.frameId;
      if (this.textures.exists(key)) {
        const tex = this.textures.get(key);
        const [b0, b1] = F.slices;
        if (!tex.has('T')) { tex.add('T', 0, 0, 0, F.pxW, b0); tex.add('M', 0, 0, b0, F.pxW, b1 - b0); tex.add('B', 0, 0, b1, F.pxW, F.pxH - b1); }
        let y = pos.y + F.y;
        for (const [name, h] of [['T', F.topH], ['M', F.midH], ['B', F.botH]]) {
          const piece = this.add.image(pos.x + F.x, y, key, name).setOrigin(0, 0).setDisplaySize(F.w, h + 0.5).setDepth(back).setFlipX(!!M.flip);
          v.parts.push(piece);
          y += h;
        }
      } else this.part(v, M.frameId, pos.x, pos.y + F.y, F.w, F.bottom - F.y, back, 0.5, 0);
      // Job 34: a tight contact shadow along the bench's feet (its picture's bottom), under the bench.
      v.parts.push(PE.Ground.shadow(this, 'bench', pos.x + F.x + F.w / 2, pos.y + F.bottom - 6, F.w, back - 1));

      // The model's emblem on the front of the bench (a bench seen from the side has no front to put it on).
      if (M.badge) {
        const badge = Layout.piece(D, m, 'BADGE');
        this.part(v, `M${m}-BADGE`, pos.x + M.badge.x, pos.y + M.badge.y, badge.w, badge.h, pos.y + 200);
      }

      // Overhead (job 46): the light hangs from the roof on two cables, clear above the bench; the sprinkler is clamped
      // under the bench's top beam and its spray runs from there down to the pots. Nothing hangs off the light.
      const O = Layout.overhead(D, m, L.lights, L.sprinkler, face);
      this.part(v, `M${m}-SPR-${L.sprinkler}`, pos.x + O.x, pos.y + O.sprTop, O.S.w, O.S.h, back + 1, 0.5, 0);
      v.light = this.part(v, O.L.id, pos.x + O.x, pos.y + O.lightTop, O.L.w, O.L.h, back + 2, 0.5, 0);
      if (M.flip) v.light.setFlipX(true);
      // Job 49 (Aaron): two SHORT chains straight up from the light to a small ceiling mount, fading at the top so they
      // read as going up into the ceiling (no long cables to the top of the room).
      v.cables = this.add.container(0, 0).setDepth(back + 1.5);
      const chainLen = Math.round(O.L.h * Layout.WORLD.chainShare);
      v.cables.cableTops = O.cables.map((c) => this.drawChain(v.cables, pos.x + c.x, pos.y + c.y, chainLen));
      v.parts.push(v.cables);
      // The light's cone: on only while something's growing.
      v.cone = this.add.image(pos.x + O.x, pos.y + O.lightBottom - 30, 'room-cone').setOrigin(0.5, 0).setDisplaySize(900, Math.max(200, -O.lightBottom + 10)).setDepth(pos.y + 206).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.4).setVisible(false);
      v.cone.wantVisible = false;
      v.parts.push(v.cone);
      // A soft warm pool of light on the floor under the station, brighter while its light is on.
      this.haloTexture();
      v.pool = this.add.image(pos.x + O.x, pos.y + 300, 'pot-halo').setDepth(-989).setBlendMode(Phaser.BlendModes.ADD).setTint(POOL_COLOUR).setAlpha(POOL_OFF)
        .setDisplaySize(this.room.box.halfW * 2.1, 760);
      // (Kept apart from the bench's own pieces: it's light on the floor, not part of the station.)
      v.lightOn = undefined;
      const fxId = `M${m}-FX-${L.sprinkler}`;
      const [fw, fh] = D.hydroArt[fxId] || [100, 100];
      const sprayH = Math.max(120, -70 - O.sprBottom);
      const sprayW = Math.min(1000, (sprayH * fw) / fh);
      if (PE.SprayAnim && PE.SprayAnim.setsFor(m, L.sprinkler).length) {
        // Aaron's animated spray (job 17B): loops under the head, a version at random after each loop.
        v.sprayAnim = new PE.SprayAnim.Spray(this, { model: m, level: L.sprinkler, x: pos.x + O.x, y: pos.y + O.sprBottom - 12, gap: sprayH, depth: pos.y + 205 });
        v.spray = v.sprayAnim.image;
        v.parts.push(v.spray);
        v.spray.setAlpha(0.92).setVisible(false);
      } else {
        v.spray = this.part(v, fxId, pos.x + O.x, pos.y + O.sprBottom - 12, sprayW, sprayH, pos.y + 205, 0.5, 0);
        v.spray.setAlpha(0.55).setVisible(false);
      }
      v.spray.wantVisible = false;

      // Pots: each on a tray in its hole, drawn ONCE and whole (job 19C: it used to be drawn twice, a whole copy behind
      // the plant and a cut-off front copy over it, and the two didn't line up). The plant stands in front of the pot and
      // is trimmed at the pot's rim, so it still grows out of it. Under each pot a soft shadow, and round it a soft light
      // so it stands out from the bench. Capacity adds pots at fixed spots: unopened holes stay empty.
      const potId = `M${m}-POT-${L.pots}`;
      const tray = Layout.piece(D, m, 'TRAY');
      this.haloTexture();
      st.pots.forEach((_, pi) => {
        // The station may have gained a pot while its art was being fetched.
        const pv = v.pots[pi] || (v.pots[pi] = {});
        const spot = Layout.potSpot(D, m, pi, L.pots, face);
        const x = pos.x + spot.x, depth = pos.y + spot.y;
        pv.spot = spot;
        pv.light = this.add.image(x, pos.y + (spot.top + spot.bottom) / 2, 'pot-halo').setDepth(depth - 3).setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(spot.w * 1.75, spot.h * 1.75).setTint(POT_LIGHT).setAlpha(POT_LIGHT_ALPHA);
        (this.potLights = this.potLights || new Set()).add(pv);
        if (spot.hole) {
          // Job 37: the pot stands down in its hole. The tray's front lip (a strip of the game's copy of the bench picture,
          // with the hole's inside cut out) is drawn over the pot's lower part, so it looks sunk in. No separate tray
          // under it any more: the bench's own hole is the tray.
          pv.back = this.part(v, potId, x, pos.y + spot.top, spot.w, spot.h, depth, 0.5, 0);
          v.parts.pop();
          pv.lip = this.lipPiece(M, spot.hole, pos, depth + 2);
        } else {
          pv.tray = this.part(v, `M${m}-TRAY`, x, pos.y + spot.bottom + 8 * spot.k, tray.w * spot.k, tray.h * spot.k, depth - 2, 0.5, 1);
          v.parts.pop();
          pv.shadow = this.add.image(x, pos.y + spot.bottom - 2 * spot.k, 'pot-halo').setDepth(depth - 1).setTint(0x000000).setAlpha(0.55)
            .setDisplaySize(spot.w * 1.15, spot.w * 0.34);
          pv.back = this.part(v, potId, x, pos.y + spot.top, spot.w, spot.h, depth, 0.5, 0);
          v.parts.pop();
        }
      });

      // The computer, on its stand at the side.
      const base = Layout.piece(D, m, 'BASE'), cmp = Layout.piece(D, m, 'CMP', L.computer);
      const cx = pos.x + M.computer.x, cy = pos.y + M.computer.y;
      v.parts.push(PE.Ground.shadow(this, 'stand', cx, cy, base.w, pos.y + 209));
      this.part(v, `M${m}-BASE`, cx, cy, base.w, base.h, pos.y + 210, 0.5, 1);
      this.part(v, `M${m}-CMP-${L.computer}`, cx, cy - base.h * 0.86, cmp.w, cmp.h, pos.y + 211, 0.5, 1);
      // The water pump and its tank, on the other side (job 18, js/ui/grow_hands.js).
      this.drawPump(v, si, st, pos);

      // The water timer and meter on the computer, and the station's mood face above it.
      if (!this.testOverride) {
        const top = cy - base.h * 0.86 - cmp.h;
        v.timer = this.add.text(cx, top + cmp.h * 0.42, '', { fontFamily: 'monospace', fontStyle: 'bold', fontSize: '26px', color: '#7fe9ff', stroke: '#05050a', strokeThickness: 6 }).setOrigin(0.5).setDepth(pos.y + 212);
        v.texts.push(v.timer);
        v.meterAt = { x: cx, y: top - 22 };
        v.moodImg = this.add.image(cx, top - 66, '__WHITE').setDisplaySize(72, 72).setDepth(pos.y + 212).setVisible(false);
        v.moodImg.wantVisible = false;
        v.parts.push(v.moodImg);
      }

      const model = this.bal.hydroModels.rows[m - 1];
      const signY = pos.y + F.bottom + 32;
      this.label(v, pos.x, signY, `Station ${si + 1} · ${model.name}`, 30, '#ffffff', pos.y + 212);
      const auto = [st.auto.harvest ? 'AUTO-HARVEST' : '', st.auto.replant ? 'AUTO-REPLANT' : ''].filter(Boolean).join(' + ');
      if (auto) this.label(v, pos.x, signY - 36, auto, 22, '#c6ff3d', pos.y + 212);
      v.ready = true;
      v.shown = undefined;
      // Pots drew before the art arrived: their plants get put in again now.
      v.pots.forEach((pv) => { pv.key = undefined; });
      if (this.showAnchorMarks) this.markAnchors(v, st, pos);
    }

    // Job 37: one hole's front lip, cut (as a frame of the texture, nothing is changed) from the bench's LIP copy.
    lipPiece(M, hole, pos, depth) {
      const key = 'hy-' + M.frameId + '-LIP';
      if (!this.textures.exists(key)) return null;
      const tex = this.textures.get(key);
      const [lx, ly, lw, lh] = hole.lip.src;
      const name = `lip${lx},${ly}`;
      if (!tex.has(name)) tex.add(name, 0, lx, ly, lw, lh);
      return this.add.image(pos.x + hole.lip.x, pos.y + hole.lip.y, key, name).setOrigin(0.5, 0).setDisplaySize(hole.lip.w, hole.lip.h + 0.5)
        .setFlipX(!!M.flip).setDepth(depth);
    }

    // The debug overlay for tools/hydro_preview.js: a cross on every attachment point.
    markAnchors(v, st, pos) {
      const G = this.add.graphics().setDepth(99000);
      v.parts.push(G);
      const cross = (x, y, c) => { G.lineStyle(5, c, 1).lineBetween(x - 22, y, x + 22, y).lineBetween(x, y - 22, x, y + 22); };
      const face = this.faceOf(v.si);
      const M = Layout.model(PE.Data, st.model, face);
      for (let i = 0; i < 7; i++) { const at = Layout.potAt(PE.Data, st.model, i, face); cross(pos.x + at.x, pos.y + at.y, 0xff2d55); }
      cross(pos.x + M.hang.x, pos.y + M.hang.y, 0x52e6ff);
      if (M.badge) cross(pos.x + M.badge.x, pos.y + M.badge.y, 0xffd84d);
      cross(pos.x + M.computer.x, pos.y + M.computer.y, 0xffffff);
    }

    // Job 19C: every pot's soft light, once a frame: a slow pulse, brighter when empty or just touched. Cheap: one
    // alpha per pot.
    stepPotLights(time) {
      if (!this.potLights) return;
      const calm = this.calm();
      const wave = calm ? 0.5 : 0.5 + 0.5 * Math.sin(time / 900);
      const now = performance.now();
      for (const pv of this.potLights) {
        if (!pv.light || !pv.light.scene) { this.potLights.delete(pv); continue; }
        const empty = pv.key === 'empty' || pv.key === undefined;
        const touched = now < (pv.touchedUntil || 0);
        const base = touched ? 0.62 : empty ? 0.34 : POT_LIGHT_ALPHA;
        pv.light.setAlpha(base * (0.8 + 0.2 * wave));
      }
    }
    // A pot's been touched: its light brightens for a moment.
    touchPot(si, pi) {
      const v = this.stationViews.get(si);
      const pv = v && v.pots[pi];
      if (pv) pv.touchedUntil = performance.now() + 900;
    }

    updatePot(v, si, st, pi, p, now, pos) {
      const pv = v.pots[pi] || (v.pots[pi] = {});
      if (!v.ready || !pv.spot) return;
      const stage = p ? this.g.grow.stageOf(p, now) : -1;
      const wilted = !!p && stage === 5 && !this.testOverride && this.g.grow.plantHealth(this.fid, si, p, now).wilted;
      const key = p ? `${p.s}|${stage}|${p.q}|${wilted}` : 'empty';
      if (pv.key === key) return;
      const had = pv.key;
      pv.key = key;
      const spot = pv.spot;
      const x = pos.x + spot.x;
      const depth = pos.y + spot.y;
      if (pv.tween) { pv.tween.stop(); pv.tween = null; }
      if (pv.fx) { pv.fx.destroy(); pv.fx = null; }
      if (pv.glowTween) { pv.glowTween.stop(); pv.glowTween = null; }
      if (pv.glow) { pv.glow.destroy(); pv.glow = null; }
      this.updateHalo(pv, null);

      if (!p) {
        if (pv.img) { pv.img.destroy(); pv.img = null; }
        if (pv.logo) { pv.logo.destroy(); pv.logo = null; pv.logoBg.destroy(); pv.logoBg = null; pv.logoFor = null; }
        return;
      }

      // The strain's neon logo on the front of the pot, on its dark backing.
      if (!pv.logo || pv.logoFor !== p.s) {
        if (pv.logo) { pv.logo.destroy(); pv.logoBg.destroy(); }
        // In the pot's visible front, between its rim and the tray's lip (job 37).
        const size = Math.min(spot.w * 0.56, (spot.front - spot.rim) * 0.86);
        const ly = pos.y + spot.rim + (spot.front - spot.rim) * 0.5 + 2;
        pv.logoBg = this.add.rectangle(x, ly, size + 6, size * 0.92, 0x05050a, 0.92).setDepth(depth + 3);
        pv.logo = this.add.image(x, ly, '__WHITE').setVisible(false).setDepth(depth + 4);
        pv.logoFor = p.s;
        const logoPic = pv.logo, logoKey = 'logo-' + p.s;
        const show = () => { if (logoPic.scene && this.textures.exists(logoKey)) { logoPic.setTexture(logoKey).setDisplaySize(size, size).setVisible(v.shown !== false); pv.logoShown = true; } };
        if (this.textures.exists(logoKey)) show();
        else {
          const pic = new Image();
          pic.onload = () => { if (!this.textures.exists(logoKey)) this.textures.addImage(logoKey, pic); if (this.sys.settings.status < Phaser.Scenes.SHUTDOWN) show(); };
          pic.src = `assets/logos/${p.s}.webp`;
        }
      }

      const texture = 'sheet-' + p.s;
      const apply = () => {
        if (v.gone || pv.key !== key || this.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
        const f = PE.Data.strainFrames.sheets[p.s].frames[stage];
        if (!this.textures.exists(texture)) {
          // Art failed to load: plain placeholder shape.
          if (!pv.img) pv.img = this.add.rectangle(x, pos.y + spot.rim - 40, 50, 80, 0x777777).setDepth(depth + 1);
          return;
        }
        if (!pv.img || pv.img.type !== 'Image') {
          if (pv.img) pv.img.destroy();
          pv.img = this.add.image(x, pos.y, texture, 'stage' + stage).setDepth(depth + 1);
        } else pv.img.setTexture(texture, 'stage' + stage);
        // Smaller in the far holes of a bench turned sideways (spot.k, job 19).
        const scale = ((stage === 0 ? WORLD.seedScale : WORLD.plantScale) / PE.UI.SHEET_SCALE) * (spot.k || 1);
        pv.img.setOrigin(f.baseX / f.w, 1).setScale(scale);
        // The stem starts inside the pot: the pot's front is drawn over the bottom of it.
        pv.img.setPosition(x, pos.y + spot.rim + (stage === 0 ? 2 : 14) * (spot.k || 1));
        this.trimAtRim(pv, spot, pos);
        pv.img.setAlpha(1);
        pv.img.setVisible(v.shown !== false);
        if (wilted) { if (had && !/\|true$/.test(had) && v.shown !== false && PE.Sound) PE.Sound.play('wilt'); this.showWilted(pv, p, f); return; }
        pv.img.clearTint();
        pv.img.setRotation(0);
        if (!this.testOverride) this.updateHalo(pv, p, stage, x, pos, spot, depth, v);
        this.onStageShown(pv, p, stage, x, pos, had, spot, depth);
      };
      PE.UI.loadStrain(this, p.s, apply);
    }

    // A wilted plant shows its own picture, the same size and standing on the same stem. If it can't load, the mature
    // picture is greyed and drooped by code.
    showWilted(pv, p, f) {
      const img = pv.img;
      img.setTint(0xa8a27a);
      img.setRotation(0.06);
      const art = (PE.Data.plantArt[p.s] || {}).wilt;
      if (!art) return;
      const key = pv.key;
      this.loadPlantArt('wilt', p.s, (tex) => {
        if (pv.key !== key || !pv.img || !pv.img.scene) return;
        const k = (f.w * WORLD.plantScale) / art[0];
        pv.img.setTexture(tex).setOrigin(art[2], 1).setDisplaySize(art[0] * k, art[1] * k).clearTint().setRotation(0);
        if (pv.spot) this.trimAtRim(pv, pv.spot, null);
      });
    }
    // The plant's stem goes down into the pot: the bit below the pot's rim line isn't drawn (job 19C), so the pot is
    // only ever drawn once, whole. pos: the station's middle hole (null: keep the last trim).
    trimAtRim(pv, spot, pos) {
      const img = pv.img;
      if (!img || !img.frame || img.type !== 'Image') return;
      if (pos) pv.rimY = pos.y + spot.rim;
      if (pv.rimY === undefined) return;
      const below = img.y - pv.rimY;   // the image's bottom is at img.y (origin at its bottom)
      const fh = img.frame.realHeight || img.frame.height;
      const cut = below > 0 ? below / Math.abs(img.scaleY || 1) : 0;
      img.setCrop(0, 0, img.frame.realWidth || img.frame.width, Math.max(1, fh - cut));
    }

    // A mature plant gently pulses so it reads as "tap me". Quality effects come from the Fx helper.
    onStageShown(pv, p, stage, x, pos, had, spot, depth) {
      if (stage !== 5 || !pv.img) return;
      // The ripe ring (ACT-11): a glowing green ring round the pot, gently pulsing, no reading needed.
      if (!this.testOverride && this.textures.exists('ui-ACT-11')) {
        const w = Math.max(150, pv.img.displayWidth * 0.95);
        pv.glow = this.add.image(x, pos.y + spot.rim + 6, 'ui-ACT-11').setDepth(depth - 1).setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(w, w * 0.42).setAlpha(0.95);
        pv.glow.ripeRing = true;
        if (!this.calm()) {
          const sx = pv.glow.scaleX, sy = pv.glow.scaleY;
          pv.glowTween = this.tweens.add({ targets: pv.glow, alpha: { from: 0.6, to: 1 }, scaleX: { from: sx * 0.94, to: sx * 1.06 }, scaleY: { from: sy * 0.94, to: sy * 1.06 }, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });
        }
      } else if (!this.testOverride && this.textures.exists('room-glow')) {
        // Only if the ring picture couldn't be fetched.
        pv.glow = this.add.image(x, pos.y + spot.rim - pv.img.displayHeight * 0.55, 'room-glow').setDepth(depth).setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(pv.img.displayWidth * 1.5, pv.img.displayHeight * 1.3).setAlpha(0.75);
        if (!this.calm()) pv.glowTween = this.tweens.add({ targets: pv.glow, alpha: { from: 0.45, to: 0.95 }, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });
      }
      if (PE.QualityFx) {
        pv.fx = PE.QualityFx.create(this, x, pos.y + spot.rim + WORLD.potBaseForFx, p.q);
        if (pv.fx) pv.fx.setDepth(depth + 5);
      }
      if (PE.App.calm() || this.testOverride) return;
      const base = pv.img.scaleX;
      pv.tween = this.tweens.add({ targets: pv.img, scaleX: base * 1.03, scaleY: base * 1.03, yoyo: true, repeat: -1, duration: 650, ease: 'Sine.easeInOut' });
    }
  }

  PE.Screens.garage = GrowRoom;
})(globalThis.PE = globalThis.PE || {});
