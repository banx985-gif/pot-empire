// Job 53: the outdoor fields on the Empire map (rules: js/logic/fields.js). Each field sits on one of its district's
// spare clearings (balance fields.rows[].lot), standing on the grass like a building, with a contact shadow.
//   - Not open yet (player level too low): the clearing keeps its For Sale / Coming soon sign.
//   - Open, not bought: a pale outline of the field with its price on a tag; a tap asks to buy it.
//   - Bought: the field, bigger as it's upgraded (small, medium, large), little lime dots on the plots that are ready to
//     pick, and the usual status bubble. A tap goes in (js/ui/field_room.js).
// Art: FIELD-MAP-1/2/3 from art/fields (tools/import_field_art.js -> data/field_art.js). Until they're in, the field is
// drawn here: tilled dirt rows, a wooden fence with a gate gap, sprouts.
(function (PE) {
  const proto = PE.Screens.empire.prototype;
  const FONT = 'system-ui, sans-serif';
  const art = (id) => (PE.Data.fieldArt || {})[id] || null;
  // How much of the clearing the field covers at each size: small for 3 x 3 and 4 x 4, medium 5 x 5, large 6 x 6.
  const look = (size) => (size >= 6 ? 3 : size >= 5 ? 2 : 1);
  const COVER = { 1: 0.74, 2: 0.84, 3: 0.92 };

  proto.buildFields = function buildFields() {
    const F = this.g.fields;
    this.fieldViews = F.forDistrict(this.district).map((row) => {
      const lot = this.layout.spareLots[row.lot];
      if (!lot) return null;
      const depth = lot.cy + lot.ph * 0.5;
      const c = this.add.container(lot.cx, lot.cy).setDepth(depth);
      const G = this.add.graphics();
      const dots = this.add.graphics();
      c.add([G, dots]);
      const v = { row, lot, c, G, dots, shown: null, image: null, bubble: this.makeBubble(lot.cx, lot.cy - lot.ph * 0.5, depth), tag: null };
      return v;
    }).filter(Boolean);
    this.refreshFields();
  };

  // The field picture: Aaron's map piece if it's in, otherwise drawn. w x h is the patch on the map.
  function drawPatch(scene, v, size) {
    const G = v.G;
    G.clear();
    if (v.image) { v.image.destroy(); v.image = null; }
    const L = look(size), k = COVER[L];
    const w = v.lot.pw * k, h = v.lot.ph * k;
    G.fillStyle(0x000000, 0.22).fillEllipse(0, h * 0.46, w * 1.04, h * 0.3);   // contact shadow
    const a = art('FIELD-MAP-' + L);
    if (a) {
      const im = scene.add.image(0, h * 0.5, '__WHITE').setOrigin(0.5, 1).setVisible(false);
      v.c.addAt(im, 1);
      v.image = im;
      const key = 'fieldmap-' + L;
      const put = () => { if (!im.scene) return; im.setTexture(key).setVisible(true); im.setScale(Math.min(w / im.width, (h * 1.5) / im.height)); };
      if (scene.textures.exists(key)) put();
      else { const img = new Image(); img.onload = () => { if (!scene.textures.exists(key)) scene.textures.addImage(key, img); put(); }; img.src = a.url; }
      return { w, h };
    }
    // Stand-in: tilled brown dirt, a darker furrow per row, a rustic fence with a gate gap at the front.
    G.fillStyle(0x6b4423, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    G.fillStyle(0x7d5230, 1).fillRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 10, 6);
    const rows = size;
    for (let r = 0; r < rows; r++) {
      const y = -h / 2 + 8 + ((r + 0.5) * (h - 18)) / rows;
      G.fillStyle(0x553319, 1).fillRect(-w / 2 + 10, y + 3, w - 20, 3);
    }
    G.lineStyle(3, 0x8a5a2b, 1);
    G.strokeRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
    G.fillStyle(0xa8743f, 1);
    for (let i = 0; i <= 6; i++) {
      const x = -w / 2 - 4 + ((w + 8) * i) / 6;
      if (i === 3) continue;
      G.fillRect(x - 2.5, -h / 2 - 11, 5, 11).fillRect(x - 2.5, h / 2 - 2, 5, 11);
    }
    G.fillStyle(0x7d5230, 1).fillRect(-12, h / 2 - 2, 24, 8);   // the gate gap
    if (L >= 2) { G.fillStyle(0x9aa3ad, 1).fillRect(w * 0.3 - 2, -h * 0.1, 4, 16); G.fillStyle(0x52e6ff, 0.8).fillCircle(w * 0.3, -h * 0.1, 5); }
    if (L >= 3) { G.fillStyle(0x9aa3ad, 1).fillRect(-w * 0.3 - 2, -h * 0.1, 4, 16); G.fillStyle(0x52e6ff, 0.8).fillCircle(-w * 0.3, -h * 0.1, 5); }
    return { w, h };
  }

  // Sprouts on the planted plots, lime dots on the ripe ones.
  function drawPlants(scene, v, box, size) {
    const D = v.dots;
    D.clear();
    if (!box) return;
    const g = scene.g, f = g.fields.get(v.row.id);
    const now = g.now();
    const cw = (box.w - 20) / size, ch = (box.h - 18) / size;
    let ready = 0;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const p = f.plots[r * g.fields.GRID + c];
      if (!p) continue;
      const x = -box.w / 2 + 10 + (c + 0.5) * cw, y = -box.h / 2 + 8 + (r + 0.5) * ch;
      if (now >= p.readyMs) {
        ready++;
        D.fillStyle(0xc6ff3d, 0.35).fillCircle(x, y - 2, Math.min(cw, ch) * 0.42);
        D.fillStyle(0xc6ff3d, 1).fillCircle(x, y - 2, Math.min(cw, ch) * 0.24);
      } else {
        const t = g.fields.progressOf(p, now);
        D.fillStyle(0x3fbf5a, 1).fillCircle(x, y - 1, Math.max(1.5, Math.min(cw, ch) * (0.1 + 0.16 * t)));
      }
    }
    v.ready = ready;
  }

  proto.refreshFields = function refreshFields() {
    if (!this.fieldViews) return;
    const g = this.g, F = g.fields;
    const k = PE.App.dpr / this.cameras.main.zoom;
    for (const v of this.fieldViews) {
      const id = v.row.id;
      const own = F.isOwned(id), open = F.isAvailable(id);
      // The For Sale sign on the clearing makes way once the field can be bought.
      if ((own || open) && this.lotSigns) {
        const sign = this.lotSigns.find((s) => s.x === v.lot.x && s.y === v.lot.y);
        if (sign) { sign.c.destroy(); this.lotSigns.splice(this.lotSigns.indexOf(sign), 1); }
      }
      v.c.setVisible(own || open);
      if (!own && !open) { v.bubble.c.setVisible(false); continue; }
      const size = own ? F.get(id).size : 0;
      const shown = own ? `own${size}` : 'sale';
      if (v.shown !== shown) {
        v.shown = shown;
        if (v.tag) { v.tag.destroy(); v.tag = null; }
        if (own) v.box = drawPatch(this, v, size);
        else {
          // For sale: a pale outline of where it'll go, and its price.
          const w = v.lot.pw * COVER[1], h = v.lot.ph * COVER[1];
          v.G.clear();
          if (v.image) { v.image.destroy(); v.image = null; }
          v.G.fillStyle(0x6b4423, 0.35).fillRoundedRect(-w / 2, -h / 2, w, h, 8);
          v.G.lineStyle(3, 0xfff3c4, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
          v.box = null;
          v.tag = this.add.text(0, 0, `FIELD\n$${PE.Money.format(F.price(id))}`, { fontFamily: FONT, fontStyle: '900', fontSize: '15px', color: '#1d0f33', align: 'center', backgroundColor: '#ffd84d', padding: { x: 8, y: 4 } }).setOrigin(0.5).setResolution(2);
          v.c.add(v.tag);
        }
      }
      if (own) drawPlants(this, v, v.box, size);
      else v.dots.clear();
      // The bubble: ready to pick, thirsty, growing, or buy.
      const st = F.status(id);
      const kind = st.kind === 'busy' ? 'busy' : st.kind;
      const b = { kind, word: kind === 'ready' ? 'Ripe!' : kind === 'idle' ? (st.why === 'dry' ? 'Dry!' : 'Plant!') : '', endsMs: kind === 'busy' ? g.now() + st.seconds * 1000 : 0 };
      v.status = b;
      const showBubble = own && kind !== 'none';
      v.bubble.c.setVisible(showBubble);
      if (showBubble) { this.drawBubble(v.bubble, b); v.bubble.c.setScale(k); }
    }
  };

  // A tap on a field (or its bubble): in you go, or the offer to buy it.
  proto.tapField = function tapField(x, y, k) {
    if (!this.fieldViews) return false;
    const hit = this.fieldViews.find((v) => v.c.visible && ((Math.abs(x - v.lot.cx) < v.lot.pw * 0.5 && Math.abs(y - v.lot.cy) < v.lot.ph * 0.6)
      || (v.bubble.c.visible && Math.abs(x - v.bubble.c.x) < 34 * k && Math.abs(y - v.bubble.c.y) < 34 * k)));
    if (!hit) return false;
    this.openField(hit.row.id);
    return true;
  };
  proto.openField = function openField(id) {
    const F = this.g.fields;
    if (F.isOwned(id)) {
      this.rememberView();
      PE.App.goToField(id);
      return;
    }
    const row = F.row(id);
    const cost = F.price(id);
    PE.Dom.modal({
      title: row.name,
      cls: 'field-buy',
      html: `<p>An outdoor field: 3 x 3 squares of dirt to plant your seeds in, growing to 6 x 6.</p><p>Plants grow slower outside and top out at Premium, but you can plant lots, and one flick of your harvest tool picks a whole row.</p>`,
      buttons: [
        { label: `Buy for $${PE.Money.format(cost)}`, style: 'go', onTap: () => {
          const r = F.buy(id);
          if (!r.ok) { PE.Dom.toast(r.why === 'cash' ? 'Not enough cash yet' : 'Not available yet'); return; }
          PE.App.saveGame();
          if (PE.Sound) PE.Sound.play('upgrade');
          this.refreshFields();
        } },
        { label: 'Not now' },
      ],
    });
  };
})(globalThis.PE = globalThis.PE || {});
