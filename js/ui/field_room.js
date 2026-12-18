// Job 53: inside an outdoor field (rules: js/logic/fields.js). A sunny grassy patch with a grid of square dirt plots,
// seen from above at the grow room's slight angle. No benches, no lights, no hydro.
//   - Tap an empty plot: your seed stash pops up beside it (the same pop-up as indoors, job 44). Tap or drag a seed.
//   - Flick across ripe plants: your harvest tool flies along and picks them (js/ui/grow_tools.js). The plots stand in
//     straight rows and columns with a narrow path between, so a Peace Boomerang flick picks a whole row or column.
//   - Water: drag the watering can over the plots (or tap a dry one). A dry plot is pale and cracked, a wet one dark.
//     The sprinkler (upgrade on the bar below) waters by itself: its heads stand on posts between the plots.
//   - The bar below: grow the field by a row and a column, and the next sprinkler.
// The camera doesn't move: the whole field always fits the screen. Everything is in screen units.
// Art: FLD-BG, FLD-PLOT-EMPTY/WET/DRY, FLD-SPRINKLER-1..5, FLD-FENCE from art/fields (data/field_art.js). Until they're
// in, the game draws plain stand-ins here. Plants are the strains' own growth pictures, a bit smaller to fit a plot.
(function (PE) {
  const FONT = 'system-ui, sans-serif';
  const art = (id) => (PE.Data.fieldArt || {})[id] || null;
  const money = (n) => '$' + PE.Money.format(n);

  class FieldRoom extends Phaser.Scene {
    constructor() { super('field'); }
    init(params) { this.fid = params.fid; }
    calm() { return PE.App.calm(); }

    create() {
      this.g = PE.App.g;
      this.isField = true;
      this.ready = false;
      this.views = new Map();      // plot index -> what's drawn there
      this.log = [];               // what happened, for the tests
      this.cameras.main.setBackgroundColor('#4f9a3a');
      this.layoutField();
      this.drawGround();
      this.loadArt();
      this.setUpInput();
      this.unsub = this.g.on((type, e) => this.onGameEvent(type, e));
      this.events.once('shutdown', () => {
        this.ready = false;
        this.unsub();
        if (PE.GrowTools) {
          PE.GrowTools.closeStash();
          PE.GrowTools.cancel();
          // Job 57: the stash jar goes with the field, unless the next screen is a grow room or another field.
          const top = PE.App.router.current();
          if (!top || (top.name !== 'garage' && top.name !== 'field')) PE.GrowTools.syncJar(false);
        }
        for (const k of this.artKeys || []) if (this.textures.exists(k)) this.textures.remove(k);
      });
      this.ready = true;
      this.refresh(true);
      if (!this.calm()) this.cameras.main.fadeIn(170, 20, 40, 10);
      PE.Hud.refresh();
    }
    field() { return this.g.fields.get(this.fid); }

    // ---- Where the plots go -------------------------------------------------------------------------------------
    layoutField() {
      const L = PE.UI.layout(this);
      this.L = L;
      const u = L.u;
      const f = this.field();
      const n = f.size;
      this.n = n;
      const top = L.top + 150 * u, bottom = L.bottom - 190 * u;
      const left = L.left + 26 * u, right = L.right - 26 * u;
      const TILT = 0.82;   // squares look a little squashed from the slight angle
      const pitch = Math.min((right - left) / n, (bottom - top) / (n * TILT));
      this.pitch = pitch;
      this.tilt = TILT;
      this.plotW = pitch * 0.86;             // a narrow walking gap between plots
      this.plotH = this.plotW * TILT;
      const gw = pitch * n, gh = pitch * TILT * n;
      this.gx = (L.left + L.right) / 2 - gw / 2;
      this.gy = top + (bottom - top) / 2 - gh / 2;
      this.gw = gw; this.gh = gh;
      this.can = { x: L.left + 60 * u, y: L.bottom - 205 * u, r: 38 * u };
      if (this.can.y < this.gy + gh + 30 * u) this.can.y = Math.min(L.bottom - 170 * u, this.gy + gh + 46 * u);
    }
    // The middle of a plot (on screen) and the plot's index in the field's 6 x 6 list.
    plotAt(r, c) { return { x: this.gx + (c + 0.5) * this.pitch, y: this.gy + (r + 0.5) * this.pitch * this.tilt, i: r * this.g.fields.GRID + c }; }
    plotsShown() { const out = []; for (let r = 0; r < this.n; r++) for (let c = 0; c < this.n; c++) out.push({ r, c, ...this.plotAt(r, c) }); return out; }

    // ---- Ground, fence, sprinklers (stand-ins until the art is in) -----------------------------------------------
    drawGround() {
      const { L } = this;
      const u = L.u;
      const G = this.add.graphics().setDepth(-1000);
      this.ground = G;
      G.fillStyle(0x58a33f, 1).fillRect(0, 0, L.W, L.H);
      // A few flowers and pebbles round the edges, always in the same places.
      const rnd = (n) => { const v = Math.sin(n) * 43758.5453; return v - Math.floor(v); };   // the same scatter every time
      for (let k = 0; k < 70; k++) {
        const x = rnd(k * 12.9898 + 1) * L.W, y = rnd(k * 78.233 + 7) * L.H;
        if (x > this.gx - 20 * u && x < this.gx + this.gw + 20 * u && y > this.gy - 20 * u && y < this.gy + this.gh + 20 * u) continue;
        if (k % 3 === 0) G.fillStyle(0x9b9b8c, 1).fillEllipse(x, y, 10 * u, 6 * u);
        else { G.fillStyle(0x4a8f35, 1).fillEllipse(x, y + 5 * u, 16 * u, 6 * u); G.fillStyle([0xffd84d, 0xff4fa3, 0xffffff][k % 3], 1).fillCircle(x, y, 3.5 * u); }
      }
      // The fence round the plots, with a gap for the gate at the front.
      const F = this.add.graphics().setDepth(-900);
      this.fence = F;
      const pad = 16 * u, x0 = this.gx - pad, y0 = this.gy - pad, x1 = this.gx + this.gw + pad, y1 = this.gy + this.gh + pad;
      const rail = (ax, ay, bx, by) => { F.lineStyle(5 * u, 0x8a5a2b, 1).lineBetween(ax, ay, bx, by); F.lineStyle(3 * u, 0xa8743f, 1).lineBetween(ax, ay - 8 * u, bx, by - 8 * u); };
      const midX = (x0 + x1) / 2;
      rail(x0, y0, x1, y0); rail(x0, y0, x0, y1); rail(x1, y0, x1, y1); rail(x0, y1, midX - 30 * u, y1); rail(midX + 30 * u, y1, x1, y1);
      for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [midX - 30 * u, y1], [midX + 30 * u, y1]]) F.fillStyle(0x6e4524, 1).fillRect(px - 4 * u, py - 18 * u, 8 * u, 22 * u);
      this.signText = this.add.text((L.left + L.right) / 2, L.top + 112 * u, '', { fontFamily: FONT, fontStyle: '900', fontSize: L.font(16), color: '#ffffff', stroke: '#1d3a10', strokeThickness: 5 * u, align: 'center' }).setOrigin(0.5).setDepth(5000);
      // The watering can.
      this.canG = this.add.graphics().setDepth(6000);
      this.drawCan(this.can.x, this.can.y, false);
      this.canLabel = this.add.text(this.can.x, this.can.y + this.can.r + 12 * u, 'Drag to water', { fontFamily: FONT, fontStyle: 'bold', fontSize: L.font(11), color: '#ffffff', stroke: '#1d3a10', strokeThickness: 4 * u }).setOrigin(0.5).setDepth(6000);
      this.sprinklerG = this.add.graphics().setDepth(4000);
    }
    drawCan(x, y, held) {
      const u = this.L.u, G = this.canG;
      G.clear();
      G.fillStyle(0x000000, 0.2).fillEllipse(x, y + 30 * u, 62 * u, 14 * u);
      G.fillStyle(held ? 0x7fe9ff : 0x3fa7d6, 1).fillRoundedRect(x - 24 * u, y - 18 * u, 48 * u, 44 * u, 8 * u);
      G.lineStyle(4 * u, 0x1d5f80, 1).strokeRoundedRect(x - 24 * u, y - 18 * u, 48 * u, 44 * u, 8 * u);
      G.lineStyle(6 * u, 0x3fa7d6, 1).lineBetween(x + 22 * u, y + 10 * u, x + 44 * u, y - 14 * u);
      G.fillStyle(0x1d5f80, 1).fillCircle(x + 46 * u, y - 16 * u, 6 * u);
      G.lineStyle(4 * u, 0x1d5f80, 1).strokeCircle(x - 2 * u, y - 24 * u, 12 * u);
      this.canAt = { x, y };
    }
    // Aaron's pictures, once they're in (none yet: the stand-ins stay).
    loadArt() {
      this.artKeys = [];
      for (const id of ['FLD-BG', 'FLD-PLOT-EMPTY', 'FLD-PLOT-WET', 'FLD-PLOT-DRY', 'FLD-FENCE', ...[1, 2, 3, 4, 5].map((n) => 'FLD-SPRINKLER-' + n)]) {
        const a = art(id);
        if (!a) continue;
        const key = 'fld-' + id;
        this.artKeys.push(key);
        if (this.textures.exists(key)) continue;
        const img = new Image();
        img.onload = () => { if (!this.sys.isActive() && !this.ready) return; if (!this.textures.exists(key)) this.textures.addImage(key, img); this.artIn(id, key); };
        img.src = a.url;
      }
    }
    artIn(id, key) {
      const { L } = this;
      if (id === 'FLD-BG') { const im = this.add.image(L.W / 2, L.H / 2, key).setDepth(-999); im.setScale(Math.max(L.W / im.width, L.H / im.height)); this.ground.setVisible(false); }
      else if (id === 'FLD-FENCE') { /* the drawn fence stays: the strip is placed when it's drawn to match */ }
      for (const v of this.views.values()) v.sig = null;
      this.refresh(true);
    }

    // ---- Keeping it up to date ----------------------------------------------------------------------------------
    update(time) {
      if (!this.ready) return;
      if (this.dirty || time - (this.last || 0) > 400) { this.last = time; this.dirty = false; this.refresh(); }
    }
    onGameEvent(type, e) {
      if (!this.ready) return;
      if (type === 'fieldGrown' && e.id === this.fid) { this.scene.restart({ fid: this.fid }); return; }
      if (type === 'harvest' && e.field === this.fid) this.floatHarvest(e);
      if (type === 'changed' || type === 'fieldWatered' || type === 'fieldSprinkler') this.dirty = true;
    }
    refresh(force) {
      const g = this.g, F = g.fields;
      const f = this.field();
      if (!f) return;
      const now = g.now();
      const u = this.L.u;
      const ready = F.readyCount(this.fid);
      this.signText.setText(`${F.row(this.fid).name}  ${f.size} x ${f.size}${f.sprinkler ? `  ·  Sprinkler ${f.sprinkler}` : ''}${ready ? `\n${ready} ready: flick across them!` : ''}`);
      for (const p of this.plotsShown()) {
        const plant = f.plots[p.i];
        const wet = F.wetness(this.fid, p.i, now);
        const stage = plant ? F.stageOf(plant, now) : -1;
        const h = plant ? F.health(this.fid, p.i, now) : null;
        const look = wet > 0.5 ? 'wet' : wet > 0 ? 'damp' : 'dry';
        const sig = `${look}|${plant ? plant.s : ''}|${stage}|${h && h.wilted}`;
        let v = this.views.get(p.i);
        if (!v) { v = { dirt: this.add.graphics().setDepth(p.y - 200), img: null, ring: null, drop: null, sig: null }; this.views.set(p.i, v); }
        if (v.sig === sig && !force) continue;
        v.sig = sig;
        this.drawPlot(v, p, look, !!plant);
        this.drawPlant(v, p, plant, stage, h);
      }
      this.drawSprinklers(f.sprinkler);
      void u;
    }
    drawPlot(v, p, look, planted) {
      const G = v.dirt, w = this.plotW, h = this.plotH, u = this.L.u;
      G.clear();
      const x = p.x - w / 2, y = p.y - h / 2;
      const id = look === 'dry' ? 'FLD-PLOT-DRY' : look === 'wet' ? 'FLD-PLOT-WET' : 'FLD-PLOT-EMPTY';
      if (art(id) && this.textures.exists('fld-' + id)) {
        if (!v.tile) v.tile = this.add.image(p.x, p.y, 'fld-' + id).setDepth(p.y - 199);
        v.tile.setTexture('fld-' + id).setDisplaySize(w * 1.04, h * 1.04);
        return;
      }
      const top = { wet: 0x4a2c15, damp: 0x6b4423, dry: 0xb08a5c }[look];
      const side = { wet: 0x33200f, damp: 0x553319, dry: 0x8f6c44 }[look];
      G.fillStyle(0x000000, 0.18).fillRoundedRect(x + 3 * u, y + 6 * u, w, h, 8 * u);
      G.fillStyle(side, 1).fillRoundedRect(x, y + 4 * u, w, h, 8 * u);
      G.fillStyle(top, 1).fillRoundedRect(x, y, w, h, 8 * u);
      // Furrows across the plot.
      G.lineStyle(Math.max(1, 2 * u), side, 0.8);
      for (let k = 1; k < 4; k++) G.lineBetween(x + 8 * u, y + (h * k) / 4, x + w - 8 * u, y + (h * k) / 4);
      if (look === 'dry') {
        G.lineStyle(Math.max(1, 1.5 * u), 0x7a5a36, 0.9);
        G.lineBetween(x + w * 0.2, y + h * 0.3, x + w * 0.45, y + h * 0.55).lineBetween(x + w * 0.45, y + h * 0.55, x + w * 0.4, y + h * 0.8);
        G.lineBetween(x + w * 0.62, y + h * 0.2, x + w * 0.7, y + h * 0.5).lineBetween(x + w * 0.7, y + h * 0.5, x + w * 0.85, y + h * 0.6);
      } else if (look === 'wet') {
        G.fillStyle(0xffffff, 0.35).fillEllipse(x + w * 0.3, y + h * 0.35, w * 0.12, h * 0.06).fillEllipse(x + w * 0.7, y + h * 0.65, w * 0.1, h * 0.05);
      }
      // A thirsty planted plot shows a water drop, so you can see where to water.
      if (v.drop) { v.drop.destroy(); v.drop = null; }
      if (planted && look === 'dry') {
        v.drop = this.waterDrop(x + w - 14 * u, y + 14 * u, 1).setDepth(p.y + 300);
      }
    }
    drawPlant(v, p, plant, stage, h) {
      if (!plant) {
        if (v.img) { v.img.destroy(); v.img = null; }
        if (v.ring) { v.ring.destroy(); v.ring = null; }
        return;
      }
      const key = 'sheet-' + plant.s;
      const apply = () => {
        if (!this.ready || !this.views.has(p.i)) return;
        const fr = PE.Data.strainFrames.sheets[plant.s].frames[stage];
        if (!this.textures.exists(key)) {
          if (!v.img) v.img = this.add.rectangle(p.x, p.y - 20, 20, 40, 0x3fbf5a).setDepth(p.y);
          return;
        }
        if (!v.img || v.img.type !== 'Image') { if (v.img) v.img.destroy(); v.img = this.add.image(p.x, p.y, key, 'stage' + stage).setDepth(p.y); }
        else v.img.setTexture(key, 'stage' + stage);
        // A mature plant stands about 1.25 plots tall; younger ones smaller, in step with their own pictures.
        const tall = this.plotW * 1.25;
        const k = tall / (PE.Data.strainFrames.sheets[plant.s].frames[5].h * PE.UI.SHEET_SCALE);
        v.img.setOrigin(fr.baseX / fr.w, 1).setScale(k).setPosition(p.x, p.y + this.plotH * 0.18);
        if (h && h.wilted) v.img.setTint(0xa8a27a).setRotation(0.06); else v.img.clearTint().setRotation(0);
        if (v.ring) { v.ring.destroy(); v.ring = null; }
        if (stage === 5) {
          v.ring = this.add.ellipse(p.x, p.y + this.plotH * 0.12, this.plotW * 0.9, this.plotH * 0.5, 0xc6ff3d, 0.35).setDepth(p.y - 1).setStrokeStyle(3 * this.L.u, 0xc6ff3d, 0.95);
          if (!this.calm()) this.tweens.add({ targets: v.ring, alpha: { from: 0.55, to: 1 }, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });
        }
      };
      PE.UI.loadStrain(this, plant.s, apply);
    }
    // Sprinkler heads on posts at the corners between plots: more of them, and fancier, at higher levels.
    drawSprinklers(level) {
      const G = this.sprinklerG, u = this.L.u;
      G.clear();
      if (this.sprinklerImgs) { this.sprinklerImgs.forEach((i) => i.destroy()); }
      this.sprinklerImgs = [];
      if (!level) return;
      const colour = [0x9b6b3c, 0x3fbf5a, 0xd8dde6, 0xc6ff3d, 0xffd84d][level - 1];
      const step = level >= 4 ? 1 : 2;
      for (let r = 1; r < this.n; r += step) for (let c = 1; c < this.n; c += step) {
        const x = this.gx + c * this.pitch, y = this.gy + r * this.pitch * this.tilt;
        const a = art('FLD-SPRINKLER-' + level);
        if (a && this.textures.exists('fld-FLD-SPRINKLER-' + level)) {
          const im = this.add.image(x, y + 4 * u, 'fld-FLD-SPRINKLER-' + level).setOrigin(0.5, 1).setDepth(y + 1);
          im.setScale((this.pitch * 0.5) / im.height);
          this.sprinklerImgs.push(im);
          continue;
        }
        G.fillStyle(0x000000, 0.2).fillEllipse(x, y + 3 * u, 14 * u, 5 * u);
        G.fillStyle(0x7d8794, 1).fillRect(x - 2.5 * u, y - 26 * u, 5 * u, 28 * u);
        G.fillStyle(colour, 1).fillCircle(x, y - 28 * u, 7 * u);
        G.fillStyle(0xffffff, 0.8).fillCircle(x - 2 * u, y - 30 * u, 2 * u);
      }
    }
    floatHarvest(e) {
      const p = this.plotsShown().find((q) => q.i === e.plot);
      if (!p) return;
      const grade = this.g.B.quality.grades[e.grade];
      const t = this.add.text(p.x, p.y - this.plotW * 0.8, `+${money(e.cash)}${e.grade > 0 ? ' ' + grade.name : ''}${e.wilted ? ' (wilted)' : ''}`, { fontFamily: FONT, fontStyle: 'bold', fontSize: this.L.font(15), color: '#c6ff3d', stroke: '#1d0f33', strokeThickness: 5 * this.L.u }).setOrigin(0.5).setDepth(100001);
      const still = this.calm();
      this.tweens.add({ targets: t, y: still ? t.y : t.y - 50 * this.L.u, alpha: 0, duration: 1000, ease: 'Sine.easeOut', onComplete: () => t.destroy() });
      if (PE.GrowTools && PE.GrowTools.jarLanded) PE.GrowTools.jarLanded();
    }

    // ---- Touch --------------------------------------------------------------------------------------------------
    // Which plot is under a screen point (a little generous: the plant standing on it counts too).
    hitAt(x, y) {
      for (const p of this.plotsShown()) {
        if (Math.abs(x - p.x) <= this.pitch / 2 && y <= p.y + (this.pitch * this.tilt) / 2 && y >= p.y - (this.pitch * this.tilt) / 2 - this.plotW * 0.35) return { si: 0, pi: p.i, field: true };
      }
      return null;
    }
    pageToWorld(px, py) {
      const r = this.game.canvas.getBoundingClientRect();
      return { x: ((px - r.left) * this.scale.width) / r.width, y: ((py - r.top) * this.scale.height) / r.height };
    }
    toPage(x, y) {
      const r = this.game.canvas.getBoundingClientRect();
      const k = r.width / this.scale.width;
      return { x: r.left + x * k, y: r.top + y * k, k };
    }
    // Where a plot is on the page (for the seed stash and the tests): its middle, and its width.
    plotOnPage(i) {
      const p = this.plotsShown().find((q) => q.i === i);
      if (!p) return null;
      const at = this.toPage(p.x, p.y);
      return { x: at.x, y: at.y, w: this.plotW * at.k };
    }
    // Page pixels per screen unit here: the camera doesn't zoom.
    pagePerWorld() { return this.toPage(0, 0).k; }
    // How far the boomerang can fly here: a whole row and a bit, so one flick reaches every plot in it.
    rowReach() { return this.gw * 1.15 * this.pagePerWorld(); }

    setUpInput() {
      const input = this.input;
      const moved = 12 * PE.App.dpr;
      let down = null;
      const menuOpen = () => !!PE.Dom.panelRoute || !!PE.Dom.modalNow;
      input.on('pointerdown', (p) => {
        if (menuOpen() || (p.event && p.event.target !== this.game.canvas)) { down = null; return; }
        // The watering can: pick it up.
        if (Math.hypot(p.x - this.canAt.x, p.y - this.canAt.y) < this.can.r * 1.3) { down = { id: p.id, can: true, x: p.x, y: p.y, watered: new Set() }; this.drawCan(p.x, p.y, true); return; }
        // On a ripe plant: the harvest flick starts (a plain tap is handed back to tapAt).
        const hit = this.hitAt(p.x, p.y);
        const plant = hit && this.field().plots[hit.pi];
        if (plant && this.g.now() >= plant.readyMs && PE.GrowTools) {
          const at = this.toPage(p.x, p.y);
          if (PE.GrowTools.flickStart(at.x, at.y)) { down = null; return; }
        }
        down = { id: p.id, x: p.x, y: p.y, moved: false };
      });
      input.on('pointermove', (p) => {
        if (!down || p.id !== down.id || !p.isDown) return;
        if (!down.moved && Math.hypot(p.x - down.x, p.y - down.y) > moved) down.moved = true;
        if (down.can) {
          this.drawCan(p.x, p.y - 30 * this.L.u, true);
          // The spout pours just ahead of the can.
          const hit = this.hitAt(p.x + 30 * this.L.u, p.y + 10 * this.L.u) || this.hitAt(p.x, p.y);
          if (hit && !down.watered.has(hit.pi)) { down.watered.add(hit.pi); this.waterPlot(hit.pi); }
        }
      });
      input.on('pointerup', (p) => {
        if (!down || p.id !== down.id) return;
        const d = down;
        down = null;
        if (d.can) {
          this.drawCan(this.can.x, this.can.y, false);
          if (d.watered.size) PE.App.saveGame();
          else PE.Dom.toast('Drag the can across the plots to water them');
          return;
        }
        if (!d.moved) this.tapAt(p.x, p.y);
      });
    }
    // A little drawn water drop (no emoji in the game), its middle at x, y.
    waterDrop(x, y, k) {
      const u = this.L.u * k;
      const G = this.add.graphics({ x, y });
      G.fillStyle(0x1d5f80, 1).fillCircle(0, 3 * u, 7 * u).fillTriangle(-6 * u, 0, 6 * u, 0, 0, -11 * u);
      G.fillStyle(0x52c8ff, 1).fillCircle(0, 3 * u, 5.5 * u).fillTriangle(-4.6 * u, 0.5 * u, 4.6 * u, 0.5 * u, 0, -9 * u);
      G.fillStyle(0xffffff, 0.8).fillCircle(-2 * u, 2 * u, 1.6 * u);
      return G;
    }
    waterPlot(i) {
      if (!this.g.fields.water(this.fid, i)) return false;
      this.log.push({ watered: i });
      const p = this.plotsShown().find((q) => q.i === i);
      if (p && !this.calm()) {
        const u = this.L.u;
        const drops = this.add.container(p.x, p.y - this.plotH * 0.6, [this.waterDrop(-12 * u, 0, 0.8), this.waterDrop(0, -8 * u, 1), this.waterDrop(12 * u, 2 * u, 0.8)]).setDepth(100000);
        this.tweens.add({ targets: drops, y: drops.y + 20 * this.L.u, alpha: 0, duration: 500, onComplete: () => drops.destroy() });
      }
      if (PE.Sound && PE.Sound.play) PE.Sound.play('spray');
      this.dirty = true;
      return true;
    }
    // A plain tap: an empty plot opens the seed stash, a ripe plant is picked, a growing one is watered.
    tapAt(x, y) {
      if (PE.GrowTools && PE.GrowTools.swallowTap()) return;
      const hit = this.hitAt(x, y);
      if (!hit) return;
      const F = this.g.fields;
      const plant = this.field().plots[hit.pi];
      if (!plant) { if (PE.GrowTools) PE.GrowTools.openStash(0, hit.pi); return; }
      if (this.g.now() >= plant.readyMs) {
        if (F.harvest(this.fid, hit.pi)) { this.log.push({ harvested: hit.pi }); PE.App.saveGame(); }
        return;
      }
      const dry = F.wetness(this.fid, hit.pi) < this.g.B.water.boostBelowMeter;
      if (dry) { this.waterPlot(hit.pi); PE.App.saveGame(); return; }
      const s = this.g.grow.strainStats(plant.s);
      PE.Dom.toast(`${s.name}: ready in ${PE.Dom.duration((plant.readyMs - this.g.now()) / 1000)}`, '', 'STA-02');
    }
  }

  PE.Screens.field = FieldRoom;
})(globalThis.PE = globalThis.PE || {});
