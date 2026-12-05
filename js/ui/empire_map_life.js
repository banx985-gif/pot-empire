// What makes the Empire map feel alive (job 5, Stage 2): vans, walkers, chimney smoke, glowing grow
// buildings, swaying plants, butterflies, the helpers and managers (js/ui/helper_life.js), the free gift flyer and the
// rival buildings. It adds to the map scene in js/ui/empire_map.js.
//
// Kept light on purpose: about 20 small pictures moved with simple sums, no physics and no timers per
// object. With reduced motion on, nothing moves but everything can still be tapped.
// The pieces are real art, by file name (art/map/MAP_PIECES_ART.md). The boats and the train have no art yet.
// Vehicles and walkers are drawn facing left: the game mirrors them for the other way.
(function (PE) {
  const FONT = 'system-ui, sans-serif';
  const proto = PE.EmpireMapScene.prototype;

  function tex(scene, key, w, h, draw) {
    if (!scene.textures.exists(key)) {
      const G = scene.make.graphics({ x: 0, y: 0, add: false });
      draw(G);
      G.generateTexture(key, w, h);
      G.destroy();
    }
    return key;
  }
  // A piece of real art, shown size tall once its picture has come. Nothing shows until then.
  function piece(scene, x, y, artId, size) {
    const s = scene.add.image(x, y, '__WHITE').setVisible(false);
    s.artReady = false;
    PE.MapArt.load(scene, artId, (k) => {
      if (!s.scene) return;
      const src = scene.textures.get(k).getSourceImage();
      s.setTexture(k).setDisplaySize((src.width / src.height) * size, size).setVisible(true);
      s.artReady = true;
      s.base = s.scaleY;
    });
    return s;
  }
  const VAN_ART = ['VEH-01', 'VEH-02', 'VEH-04', 'VEH-05', 'VEH-03'];
  const VEHICLE_H = 100;     // a vehicle's 512 pixel frame, in map units (the vehicle itself is about 60 of that)
  const TRIP_SPEED = 70;     // map units a second, out on a delivery
  const MAX_VEHICLES = 4;
  const FLYERS = new Set(['VEH-06']);    // on a map at once, traffic and deliveries together (job 19)
  const SKATE_FROM = 600;    // a walk longer than this, and the skater kid rides his board
  function lengths(pts) {
    const seg = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); total += d; }
    return { seg, total };
  }
  function along(pts, seg, d) {
    let i = 0, left = d;
    while (i < seg.length - 1 && left > seg[i]) { left -= seg[i]; i++; }
    const t = seg[i] ? left / seg[i] : 0;
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: bx - ax, dy: by - ay };
  }

  proto.setUpLife = function setUpLife() {
    this.life = { movers: [], walkers: [], puffs: [], glows: [], flyers: [], props: [], helpers: new Map(), rivals: new Map(), gift: null, giftCheck: 0, loaded: [], t: 0 };
    this.calmNow = this.calm();
    this.makeLifeTextures();
    this.buildProps();
    this.buildRivals();
    this.buildLots();
    // Helpers first: Haze, Budz and Leafy walking here keeps their own vehicles off the roads (one of each, job 19).
    this.buildHelpers();
    this.buildVans();
    this.buildWalkers();
    this.buildQueues();
    this.buildBuildingLife();
    this.buildFlyers();
    this.buildManagers();
    // Job 25: the sky (time of day and the weather, js/ui/map_sky.js).
    PE.MapSky.attach(this);
  };

  proto.makeLifeTextures = function makeLifeTextures() {
    tex(this, 'map-boat', 110, 60, (G) => {
      G.fillStyle(0xffffff, 0.5).fillEllipse(55, 50, 106, 14);
      G.fillStyle(0xff8a3d, 1).fillRoundedRect(10, 26, 90, 22, 9);
      G.fillStyle(0xffffff, 1).fillRoundedRect(34, 6, 44, 24, 5);
      G.fillStyle(0x52e6ff, 1).fillRect(40, 11, 32, 10);
    });
    tex(this, 'map-train', 170, 56, (G) => {
      G.fillStyle(0x000000, 0.2).fillEllipse(85, 50, 164, 11);
      G.fillStyle(0xc0392b, 1).fillRoundedRect(4, 8, 70, 34, 7);
      G.fillStyle(0x52e6ff, 1).fillRect(52, 14, 16, 13);
      G.fillStyle(0x8b8fa3, 1).fillRoundedRect(84, 12, 80, 30, 4);
      G.fillStyle(0x140a24, 1).fillCircle(20, 44, 7).fillCircle(58, 44, 7).fillCircle(104, 44, 7).fillCircle(144, 44, 7);
    });
    tex(this, 'map-glow', 128, 128, (G) => { for (let r = 62; r > 0; r -= 6) G.fillStyle(0xc6ff3d, 0.07).fillCircle(64, 64, r); });
  };

  // ---- A few real props standing on the painting, placed in the district's file ---------------------------
  proto.buildProps = function buildProps() {
    for (const p of PE.MapPaths.placeProps(this.layout)) {
      const s = piece(this, p.x, p.y, p.art, p.size).setOrigin(0.5, 0.97).setDepth(p.y);
      this.life.props.push(s);
    }
  };

  // ---- Rival buildings at the edges: beating a rival takes the spot over ---------------------------------
  proto.buildRivals = function buildRivals() {
    for (const spot of this.layout.rivalSpots) {
      const rival = PE.Data.rivals.find((r) => r.id === spot.rival);
      const num = Number(spot.rival.split('-')[1]);
      const artId = 'RBL-' + String(num).padStart(2, '0');
      const image = this.add.image(spot.x, spot.y, '__WHITE').setOrigin(0.5, 1).setDepth(spot.y).setVisible(false);
      PE.MapArt.load(this, artId, (k) => {
        if (!image.scene) return;
        const src = this.textures.get(k).getSourceImage();
        const f = Math.min(spot.w / src.width, (spot.w * 1.3) / src.height);
        image.setTexture(k).setDisplaySize(src.width * f, src.height * f).setVisible(true);
      });
      const label = this.add.text(spot.x, spot.y + 6, rival.name, {
        fontFamily: FONT, fontStyle: 'bold', fontSize: '18px', color: '#ffd9d9', stroke: '#1d0f33', strokeThickness: 5,
      }).setOrigin(0.5, 0).setDepth(spot.y + 1);
      // Job 32: rivals' names on the pink and red spiky nameplate (NAME-02).
      PE.Plates.behind(this, 'NAME-02', label, { padX: 0.8, padY: 0.5, lift: 0.08 });
      this.life.rivals.set(spot.rival, { spot, image, label, beaten: null, rival });
    }
  };

  // ---- Vans, boats and trains: they follow whatever paths the district's layout file gives ------------------
  proto.deliveryRoutes = function deliveryRoutes() {
    // Depot and shops or factory and shops: a van shuttles between two of your places in this district.
    const owned = this.def.facilities.filter((f) => this.g.facilities.isOwned(f));
    const mode = (f) => this.g.facilities.row(f).mode;
    const from = owned.find((f) => mode(f) === 'Logistics') || owned.find((f) => mode(f) === 'Factory');
    const to = owned.find((f) => mode(f) === 'Retail');
    if (!from || !to) return [];
    const way = PE.MapPaths.routeBetween(this.layout, this.layout.spots[from], this.layout.spots[to]);
    return way && way.length > 1 ? [way] : [];
  };
  proto.addMover = function addMover(pts, sprite, speed, i, opts = {}) {
    const { seg, total } = lengths(pts);
    this.life.movers.push({ sprite, actor: opts.actor || null, vid: opts.vid || null, pts, seg, total, d: total * (0.2 + 0.3 * i), dir: i % 2 ? -1 : 1, speed, lane: opts.lane === undefined ? 9 : opts.lane, artFaces: opts.artFaces || -1 });
  };
  // Every vehicle with driving frames (job 19): the depot ones (yours first), the town's own (VEH-01 to VEH-04) and
  // Budz's van (LOAD-02). Found from the imported frames, so a new one Cowork files joins in with no code change.
  proto.vehicleLineup = function vehicleLineup() {
    const chars = PE.Data.animArt.chars;
    // Terpz's balloon (VEH-06) flies over the roofs with the gift, it doesn't drive the roads.
    const all = Object.keys(chars).filter((id) => PE.AnimPick.isVehicle(id) && chars[id].DRIVEFRONT && !FLYERS.has(id)).sort();
    const owned = all.filter((id) => this.g.state.collections.owned[id]);
    return [...owned, ...all.filter((id) => !owned.includes(id))];
  };
  // The vehicles on this map now (traffic and delivery trips).
  proto.vehiclesOut = function vehiclesOut() {
    const out = new Set();
    for (const m of this.life.movers) { if (m.vid && m.actor && !m.actor.gone) out.add(m.vid); if (m.next) out.add(m.next.vid); }
    if (this.life.trips) for (const t of this.life.trips.values()) out.add(t.vid);
    return out;
  };
  // A vehicle for the town's traffic: not one already out, and not one whose rider is busy elsewhere (one of each).
  proto.pickTraffic = function pickTraffic(prefer) {
    const out = this.vehiclesOut();
    const free = this.vehicleLineup().filter((id) => !out.has(id) && PE.Cast.isFree(id));
    if (!free.length) return null;
    if (prefer !== undefined) return free[prefer % free.length];
    return free[Math.floor(Math.random() * free.length)];
  };
  // At the end of its road a traffic vehicle may turn off, and a different one comes back along it, so over a minute
  // the whole fleet takes turns.
  // The next one waits, unseen, until its pictures have arrived, so the road is never empty in between (now: at once).
  proto.swapTraffic = function swapTraffic(m, now) {
    if (m.next && !now) return;
    const vid = this.pickTraffic();
    if (!vid || vid === m.vid) return;
    const at = { x: m.actor.x, y: m.actor.y };
    if (m.next) { m.next.actor.destroy(); m.next = null; }
    const actor = new PE.Anim.Actor(this, vid, { x: at.x, y: at.y, height: VEHICLE_H });
    if (now) { m.actor.destroy(); this.adoptTraffic(m, actor, vid); return; }
    actor.image.setAlpha(0);
    m.next = { actor, vid };
  };
  proto.adoptTraffic = function adoptTraffic(m, actor, vid) {
    actor.image.setAlpha(1);
    m.actor = actor;
    m.sprite = actor.image;
    m.vid = vid;
    m.next = null;
    (this.life.trafficSeen = this.life.trafficSeen || new Set()).add(vid);
  };

  // ---- Delivery trips (job 17B): a vehicle on a depot route drives out along the roads, off to the far side of the
  // district, and comes back in time for the delivery to finish. Driving frames for the way the road goes; a vehicle
  // with no frames yet slides its still picture.
  proto.tripEnd = function tripEnd(fid) {
    const L = this.layout;
    const s = L.spots[fid];
    const door = PE.MapPaths.doorId(s);
    let best = null;
    for (const n of Object.keys(L.nodes)) {
      const far = Math.hypot(L.nodes[n][0] - s.x, L.nodes[n][1] - s.y);
      if (best && far <= best.far) continue;
      const way = PE.MapPaths.route(L, door, n);
      if (way && way.length > 1) best = { far, way };
    }
    return best ? best.way : null;
  };
  proto.syncTrips = function syncTrips() {
    const L = this.life;
    if (!L.trips) return;
    const want = new Map();
    for (const fid of this.def.facilities) {
      if (!this.g.facilities.isOwned(fid) || this.g.facilities.row(fid).mode !== 'Logistics') continue;
      this.g.business.slots(fid).forEach((r, i) => { if (r.job && r.vehicle) want.set(`${fid}:${i}:${r.job.startMs}`, { fid, r }); });
    }
    for (const [k, t] of L.trips) if (!want.has(k)) { t.actor.destroy(); L.trips.delete(k); }
    for (const [k, { fid, r }] of want) {
      if (L.trips.has(k)) continue;
      // One of each (job 19): DJ Dayglow can't stroll the streets while she's out on her scooter, so she goes indoors.
      if (!PE.Cast.isFree(r.vehicle)) this.freeRider(r.vehicle);
      if (!PE.Cast.isFree(r.vehicle)) continue;   // out somewhere we can't reach: the trip shows once they're back
      const way = this.tripEnd(fid);
      if (!way) continue;
      const { seg, total } = lengths(way);
      const actor = new PE.Anim.Actor(this, r.vehicle, { x: way[0][0], y: way[0][1], height: VEHICLE_H });
      L.trips.set(k, { actor, sprite: actor.image, job: r.job, pts: way, seg, total, vid: r.vehicle });
      // The same vehicle can't be traffic too.
      for (const m of L.movers) { if (m.vid === r.vehicle) this.swapTraffic(m, true); if (m.next && m.next.vid === r.vehicle) { m.next.actor.destroy(); m.next = null; } }
    }
  };
  // Sends a walking customer who rides this vehicle off the street, and someone else comes along instead.
  proto.freeRider = function freeRider(vid) {
    const who = PE.Cast.riderOf(vid);
    for (const w of this.life.walkers) {
      if (!w.actor || w.id !== who) continue;
      const pool = (PE.BizRoom ? PE.BizRoom.customers() : []).filter((id) => id !== who && PE.Cast.isFree(id) && !this.life.walkers.some((o) => o.id === id));
      const at = { x: w.actor.x, y: w.actor.y };
      w.actor.destroy();
      if (!pool.length) { w.gone = true; continue; }
      w.id = pool[Math.floor(Math.random() * pool.length)];
      w.actor = new PE.Anim.Actor(this, w.id, { x: at.x, y: at.y, height: PE.Anim.PERSON_H.map });
      w.sprite = w.actor.image;
      w.skate = PE.AnimPick.canSkate(w.id) && w.total > SKATE_FROM;
    }
    this.life.walkers = this.life.walkers.filter((w) => !w.gone);
  };
  // Where a trip's vehicle is now: out along the way, away (hidden), or on its way back.
  proto.stepTrip = function stepTrip(t) {
    const now = this.g.now();
    const span = Math.max(1, t.job.endMs - t.job.startMs);
    const drive = Math.min((t.total / TRIP_SPEED) * 1000, span / 2);
    const gone = now - t.job.startMs, left = t.job.endMs - now;
    let d = null, dir = 1;
    if (gone >= 0 && gone < drive) d = (gone / drive) * t.total;
    else if (left > 0 && left < drive) { d = (left / drive) * t.total; dir = -1; }
    t.away = d === null;
    if (t.away) { t.sprite.setVisible(false); return; }
    // Job 39: a delivery van pulling in, if you can see it.
    if (dir === -1 && d < 40 && !t.arrived) { t.arrived = true; if (t.actor.onScreen() && PE.Sound) PE.Sound.play('van'); }
    const p = along(t.pts, t.seg, d);
    const len = Math.hypot(p.dx, p.dy) || 1;
    t.actor.moveTo(p.x + (p.dy / len) * 9 * dir, p.y - (p.dx / len) * 9 * dir);
    t.actor.heading(p.dx * dir, p.dy * dir);
    if (!t.actor.hasFrames) t.sprite.setFlipX(p.dx * dir > 0);
    // Fades away at the far end of the district, and back in from there.
    t.sprite.setAlpha(Math.min(1, (t.total - d) / 60));
    if (t.actor.cur || (!t.actor.hasFrames && t.actor.stillK)) t.sprite.setVisible(true);
  };
  proto.murmur = function murmur() {
    const mid = this.cameras.main.midPoint;
    let near = Infinity;
    for (const fid of this.def.facilities) {
      if (!this.g.facilities.isOwned(fid) || this.g.facilities.row(fid).mode !== 'Retail') continue;
      const s = this.layout.spots[fid];
      near = Math.min(near, Math.hypot(s.x - mid.x, s.y - mid.y));
    }
    PE.Sound.setShopsNear(near === Infinity ? 0 : Math.max(0, Math.min(1, 1 - (near - 120) / 480)));
  };
  proto.buildVans = function buildVans() {
    const L = this.layout;
    const owned = this.def.facilities.filter((f) => this.g.facilities.isOwned(f)).length;
    const paths = [...this.deliveryRoutes()];
    (L.vans || []).slice(0, Math.max(1, Math.min(3, owned))).forEach(([a, b]) => { const way = PE.MapPaths.route(L, a, b); if (way && way.length > 1) paths.push(way); });
    const first = Number(this.district.slice(1)) - 1;
    // Job 19: the town always has some traffic, 1 to 4 vehicles counting delivery trips, never the whole fleet at once.
    if (!paths.length && L.vans && L.vans[0]) { const way = PE.MapPaths.route(L, L.vans[0][0], L.vans[0][1]); if (way && way.length > 1) paths.push(way); }
    this.life.trips = new Map();
    this.syncTrips();
    paths.slice(0, MAX_VEHICLES).forEach((pts, i) => {
      const vid = this.pickTraffic(first * 3 + i);
      if (vid) {
        const actor = new PE.Anim.Actor(this, vid, { x: pts[0][0], y: pts[0][1], height: VEHICLE_H });
        this.addMover(pts, actor.image, 62 + i * 10, i, { actor, vid });
        (this.life.trafficSeen = this.life.trafficSeen || new Set()).add(vid);
      } else this.addMover(pts, piece(this, pts[0][0], pts[0][1], VAN_ART[(first + i) % VAN_ART.length], 58).setOrigin(0.5, 0.85), 62 + i * 10, i);
    });
    // Boats and trains are there whether or not you own anything: it's their town too.
    PE.MapPaths.linesOf(L, (k) => k.boat).slice(0, 2).forEach((l, i) => this.addMover(l.pts, this.add.image(l.pts[0][0], l.pts[0][1], 'map-boat').setDisplaySize(90, 49), 26, i, { lane: 0, artFaces: 1 }));
    PE.MapPaths.linesOf(L, (k) => k.train).slice(0, 1).forEach((l, i) => this.addMover(l.pts, this.add.image(l.pts[0][0], l.pts[0][1], 'map-train').setDisplaySize(130, 43), 110, i, { lane: 0 }));
  };

  // ---- Walkers: along the painted streets, into your shops if you own one --------------------------------------
  proto.buildWalkers = function buildWalkers() {
    const L = this.layout;
    const onFoot = (k) => (PE.MapPaths.KINDS[k] || {}).walk;
    const shops = this.def.facilities.filter((f) => this.g.facilities.isOwned(f) && this.g.facilities.row(f).mode === 'Retail');
    const count = shops.length ? 4 : 3;
    const strolls = PE.MapPaths.linesOf(L, (k, kind) => k.walk && kind !== 'drive').filter((l) => l.pts.length > 3).sort((a, b) => b.pts.length - a.pts.length);
    for (let i = 0; i < count; i++) {
      // Every customer with all their frames (the dog walker, the skater kid, the VIPs) takes a turn: each district shows
      // the next few of them in line, so between the four districts all of them walk the maps (job 17).
      // One of each (job 19): nobody who's out riding, and nobody twice.
      const taken = new Set(this.life.walkers.map((w) => w.id));
      const pool = (PE.BizRoom ? PE.BizRoom.customers() : []).filter((id) => PE.Cast.isFree(id) && !taken.has(id));
      const dn = Number(this.district.slice(1)) - 1;
      const artId = pool.length ? pool[(dn * count + i) % pool.length] : 'WLK-0' + (((i + dn + 1) % 6) + 1);
      let way = null, entering = false;
      if (shops.length) {
        // Customers walk the streets from a few junctions away, up to the shop door, and go in.
        const s = L.spots[shops[i % shops.length]];
        const from = Object.keys(L.nodes).filter((n) => PE.MapPaths.route(L, n, PE.MapPaths.doorId(s), onFoot)).sort((a, b) => Math.hypot(L.nodes[b][0] - s.x, L.nodes[b][1] - s.y) - Math.hypot(L.nodes[a][0] - s.x, L.nodes[a][1] - s.y))[1 + i * 2];
        way = from ? PE.MapPaths.route(L, from, PE.MapPaths.doorId(s), onFoot) : null;
        entering = !!way;
      }
      if (!way && strolls.length) way = strolls[i % strolls.length].pts;
      if (!way || way.length < 2) continue;
      const { seg, total } = lengths(way);
      // A walker with drawn frames walks for real. The others keep their still picture with a bob until theirs arrive.
      const actor = PE.AnimPick.hasFrames(artId) ? new PE.Anim.Actor(this, artId, { x: way[0][0], y: way[0][1], height: PE.Anim.PERSON_H.map }) : null;
      const sprite = actor ? actor.image : piece(this, way[0][0], way[0][1], artId, 44).setOrigin(0.5, 0.95);
      // The skater kid rides his board on the longer trips, faster than walking (job 17B).
      const skate = !!actor && PE.AnimPick.canSkate(artId) && total > SKATE_FROM;
      this.life.walkers.push({ id: artId, actor, sprite, pts: way, seg, total, d: total * ((i * 0.37) % 1), dir: entering || i % 2 === 0 ? 1 : -1, speed: (17 + i * 2) * (skate ? 2.4 : 1), entering, skate, side: i % 2 ? 6 : -6 });
    }
  };

  // ---- Job 25: queues at busy shops ------------------------------------------------------------------------------
  // Each shop you own here has a short line of customers outside its door: one per stocked shelf, up to four. Every few
  // seconds the one at the front goes in and the rest step up (not with reduced motion or Low power: then they just
  // stand). The line is checked every few seconds, so stocking a shelf adds someone.
  const QUEUE_GAP = 21, QUEUE_MAX = 4;
  proto.queueWanted = function queueWanted(fid) {
    const stocked = this.g.business.slots(fid).filter((s) => s.sku).length;
    return Math.min(QUEUE_MAX, stocked);
  };
  proto.buildQueues = function buildQueues() {
    const L = this.layout;
    for (const q of this.life.queues || []) q.people.forEach((p) => p.actor.destroy());
    this.life.queues = [];
    for (const fid of this.def.facilities) {
      if (!this.g.facilities.isOwned(fid) || this.g.facilities.row(fid).mode !== 'Retail') continue;
      const s = L.spots[fid];
      if (!s) continue;
      const door = s.door || [s.x, s.y + 34];
      const n = s.node && L.nodes[s.node] ? L.nodes[s.node] : [door[0], door[1] + 60];
      const len = Math.hypot(n[0] - door[0], n[1] - door[1]) || 1;
      const ux = (n[0] - door[0]) / len, uy = (n[1] - door[1]) / len;
      // Beside the drive, not on it: a little to one side.
      const at = (k) => ({ x: door[0] + ux * (34 + k * QUEUE_GAP) - uy * 16, y: door[1] + uy * (34 + k * QUEUE_GAP) + ux * 16 });
      const q = { fid, at, people: [], want: this.queueWanted(fid), next: 4 + Math.random() * 3, check: 3 };
      this.life.queues.push(q);
      this.fillQueue(q);
    }
  };
  proto.fillQueue = function fillQueue(q) {
    while (q.people.length > q.want) q.people.pop().actor.destroy();
    const taken = new Set([...this.life.walkers.map((w) => w.id), ...this.life.queues.flatMap((x) => x.people.map((p) => p.actor.id))]);
    const pool = (PE.BizRoom ? PE.BizRoom.customers() : []).filter((id) => PE.Cast.isFree(id) && !taken.has(id));
    while (q.people.length < q.want && pool.length) {
      const k = q.people.length;
      const p = q.at(k);
      const actor = new PE.Anim.Actor(this, pool.shift(), { x: p.x, y: p.y, height: PE.Anim.PERSON_H.map });
      if (actor.clash) { actor.destroy(); continue; }
      actor.play('idle');
      q.people.push({ actor, k });
    }
  };
  proto.stepQueues = function stepQueues(dt) {
    const still = this.calmNow || PE.App.state.settings.lowPower;
    for (const q of this.life.queues || []) {
      q.check -= dt;
      if (q.check <= 0) { q.check = 3; q.want = this.queueWanted(q.fid); if (q.want !== q.people.length) this.fillQueue(q); }
      if (still || q.people.length < 2) continue;
      // Everyone eases towards their place in the line.
      for (const p of q.people) {
        const t = q.at(p.k);
        const dx = t.x - p.actor.x, dy = t.y - p.actor.y;
        if (Math.abs(dx) + Math.abs(dy) > 0.5) p.actor.moveTo(p.actor.x + dx * Math.min(1, dt * 3), p.actor.y + dy * Math.min(1, dt * 3));
      }
      q.next -= dt;
      if (q.next > 0) continue;
      q.next = 5 + Math.random() * 4;
      // The front one goes in (to the back of the line, out of sight for a moment) and everyone steps up.
      const front = q.people.shift();
      q.people.forEach((p, i) => { p.k = i; });
      front.k = q.people.length;
      const back = q.at(front.k);
      front.actor.image.setAlpha(0);
      front.actor.moveTo(back.x, back.y);
      this.tweens.add({ targets: front.actor.image, alpha: 1, delay: 900, duration: 500 });
      q.people.push(front);
      q.served = (q.served || 0) + 1;
    }
  };

  // ---- Smoke and lights ---------------------------------------------------------------------------
  proto.buildBuildingLife = function buildBuildingLife() {
    for (const fid of this.def.facilities) {
      if (!this.g.facilities.isOwned(fid)) continue;
      const s = this.layout.spots[fid];
      const mode = this.g.facilities.row(fid).mode;
      if (mode === 'Factory') {
        // Placed on the chimney once the building's picture is up (see onBuildingArt): each look's chimney is elsewhere.
        for (let i = 0; i < 4; i++) {
          const p = piece(this, s.x, s.y, 'FX-01', 34).setDepth(s.y + 2).setAlpha(0);
          this.life.puffs.push({ sprite: p, fid, x: s.x, y: s.y - s.w * 0.8, phase: i / 4 });
        }
      }
      if (mode === 'Grow') {
        const glow = this.add.image(s.x, s.y - s.w * 0.12, 'map-glow').setDepth(s.y + 2).setBlendMode(Phaser.BlendModes.ADD).setScale(s.w / 128, s.w / 220);
        this.life.glows.push({ sprite: glow, phase: s.x % 7 });
      }
    }
  };
  proto.buildFlyers = function buildFlyers() {
    const { w, h } = this.layout;
    const dice = (l) => PE.Rng.roll(`life:${this.district}:${l}`);
    for (let i = 0; i < 3; i++) {
      const s = piece(this, 0, 0, 'FX-03', 26).setDepth(70000);
      this.life.flyers.push({ sprite: s, kind: 'butterfly', cx: 160 + dice('x' + i) * (w - 320), cy: 300 + dice('y' + i) * (h - 600), r: 80 + dice('r' + i) * 80, phase: i * 2 });
    }
    const bird = piece(this, 0, 0, 'FX-04', 34).setDepth(71000);
    this.life.flyers.push({ sprite: bird, kind: 'bird', y: 300 + dice('by') * (h - 600), phase: 0 });
    for (let i = 0; i < 2; i++) {
      const s = piece(this, 0, 0, 'FX-05', 18).setDepth(69000);
      this.life.flyers.push({ sprite: s, kind: 'leaf', x: 120 + dice('lx' + i) * (w - 240), top: 200 + dice('ly' + i) * (h - 700), phase: i * 3 });
    }
  };

  // ---- Helpers: they walk the painted streets near what's new, and Uncle Haze starts outside his Shack ------------
  proto.buildHelpers = function buildHelpers() {
    if (!PE.App.state.settings.helpers) return;
    const L = this.layout;
    const onFoot = (k) => (PE.MapPaths.KINDS[k] || {}).walk;
    const shack = (L.features || {}).X01;
    const spots = this.g.map.helperSpots(this.district);
    const names = Object.keys(L.nodes).filter((n) => !(L.notStreet || []).includes(n));
    const nearest = (x, y, list = names) => list.slice().sort((p, q) => Math.hypot(L.nodes[p][0] - x, L.nodes[p][1] - y) - Math.hypot(L.nodes[q][0] - x, L.nodes[q][1] - y))[0];
    const home = spots[0] || { x: L.w / 2, y: L.h / 2 };
    const HOMES = { BUDZ: ['Logistics', 'Retail', 'Factory'], LEAFY: ['Research', 'Grow'] };
    const homeFor = (id) => {
      for (const mode of HOMES[id] || []) {
        const fid = this.def.facilities.find((f) => this.g.facilities.isOwned(f) && this.g.facilities.row(f).mode === mode && L.spots[f]);
        if (!fid) continue;
        const s = L.spots[fid];
        const d = s.door || [s.x, s.y + 34];
        this.life.homes = this.life.homes || {};
        this.life.homes[id] = fid;
        return { x: d[0] + (id === 'BUDZ' ? -30 : 30), y: d[1] };
      }
      return null;
    };
    const world = {
      height: PE.Anim.PERSON_H.map,
      speed: 24,
      near: 170,
      textScale: () => PE.App.dpr / this.cameras.main.zoom,
      start: (i, id) => {
        // Job 25: each starts at their own building where it's here: Budz at the depot (or a shop or the factory), Leafy
        // at the lab (or a grow room). Haze keeps his Shack. Otherwise near the newest place, as before.
        const own = id !== 'HAZE' && homeFor(id);
        const p = id === 'HAZE' && shack ? { x: shack.x - shack.w * 0.42, y: shack.y + 14 } : (own || spots[i] || home);
        return { x: p.x, y: p.y + (id === 'HAZE' && shack ? 0 : 8), node: nearest(p.x, p.y) };
      },
      // Along the streets to somewhere not far from here, or towards someone.
      path: (e, toward) => {
        const close = names.filter((n) => n !== e.node && Math.hypot(L.nodes[n][0] - e.actor.x, L.nodes[n][1] - e.actor.y) < 620);
        const to = toward ? nearest(toward.x, toward.y) : close[Math.floor(Math.random() * close.length)];
        if (!to || to === e.node) return null;
        const way = PE.MapPaths.route(L, e.node, to, onFoot);
        if (!way || way.length < 2) return null;
        e.node = to;
        return [[e.actor.x, e.actor.y], ...way];
      },
    };
    // For Budz: a rival's building close by that he can go and yell at, and the way there.
    world.rivalFor = (e) => {
      let best = null, gap = 520;
      for (const v of this.life.rivals.values()) {
        if (v.beaten) continue;
        const d = Math.hypot(v.spot.x - e.actor.x, v.spot.y - e.actor.y);
        if (d < gap) { gap = d; best = v.spot; }
      }
      if (!best) return null;
      const stop = best.node;
      const way = e.node === stop ? [] : PE.MapPaths.route(L, e.node, stop, onFoot);
      if (way === null) return null;
      if (way.length) e.node = stop;
      // The last few steps are off the road, to just in front of the building's corner on the near side.
      const n = L.nodes[stop];
      const side = n[0] < best.x ? -1 : 1;
      const front = [best.x + side * best.w * 0.46, best.y + 14];
      return { x: best.x, way: [[e.actor.x, e.actor.y], ...way, front] };
    };
    const life = this.life.helperLife = new PE.HelperLife.Life(this, world);
    for (const e of life.list) {
      this.life.helpers.set(e.id, e);
      if (e.id === 'HAZE' && shack) this.life.haze = e;
    }
  };

  // ---- Managers stand at their building, and hand something over when it sells ------------------------------------
  proto.buildManagers = function buildManagers() {
    this.life.managers = [];
    if (!PE.App.state.settings.helpers) return;
    for (const fid of this.def.facilities) {
      if (!this.g.facilities.isOwned(fid) || this.g.facilities.row(fid).mode !== 'Retail') continue;
      const id = this.g.collections.managersAt(fid)[0];
      if (!id) continue;
      const s = this.layout.spots[fid];
      const actor = new PE.Anim.Actor(this, id, { x: s.x + s.w * 0.38, y: s.y + 10, height: PE.Anim.PERSON_H.map });
      this.life.managers.push({ id, fid, actor });
    }
  };
  // Hand it over: the "here you go" move if they have one, and the product icon pops out beside the hand.
  // sku: what sold. The crop shows the logo of the strain last harvested. A product shows its own picture (P01-P36,
  // assets/ui/); the coloured label below is only for one whose picture can't load.
  const FAMILY_COLOUR = { Snacks: 0xff8a3d, Drinks: 0x52a6ff, Accessories: 0x62d04b, 'Novelty Gifts': 0xff4fa3, 'Wellness Fiction': 0xb47cff, 'Premium Packs': 0xffd84d };
  function productLabel(scene, id) {
    const key = 'product-' + id;
    if (scene.textures.exists(key)) return key;
    const p = PE.Data.collectibles.products.find((x) => x.id === id);
    if (!p) return null;
    const size = 96;
    const tex = scene.textures.createCanvas(key, size, size);
    const c = tex.context;
    const col = (FAMILY_COLOUR[p.family] !== undefined ? FAMILY_COLOUR[p.family] : 0xff4fa3).toString(16).padStart(6, '0');
    c.fillStyle = '#' + col; c.beginPath(); c.roundRect(4, 4, size - 8, size - 8, 16); c.fill();
    c.lineWidth = 5; c.strokeStyle = '#1d0f33'; c.stroke();
    c.fillStyle = '#1d0f33'; c.font = '900 40px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase(), size / 2, size / 2 + 2);
    tex.refresh();
    return key;
  }
  function soldPicture(scene, sku, ready) {
    const g = PE.App.g;
    if (sku && sku !== g.business.CROP) {
      // Job 25: Aaron's product picture, with the drawn label only if it can't be fetched.
      PE.UI.loadIcons(scene, [sku], () => {
        if (scene.textures.exists('ui-' + sku)) { ready('ui-' + sku); return; }
        const k = productLabel(scene, sku);
        if (k) ready(k);
      });
      return;
    }
    if (sku === g.business.CROP || !sku) {
      let strain = PE.App.lastHarvestStrain;
      if (!strain) g.grow.eachStation((f, si, st) => { if (!strain) strain = st.lastStrains.find(Boolean); });
      if (strain) {
        const key = 'logo-' + strain;
        if (scene.textures.exists(key)) { ready(key); return; }
        const pic = new Image();
        pic.onload = () => { if (scene.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return; if (!scene.textures.exists(key)) scene.textures.addImage(key, pic); ready(key); };
        pic.src = `assets/logos/${strain}.webp`;
        return;
      }
    }
    PE.UI.loadIcons(scene, ['ACT-03'], () => { if (scene.textures.exists('ui-ACT-03')) ready('ui-ACT-03'); });
  }
  PE.Anim.handOver = function handOver(scene, actor, sku) {
    actor.play('give');
    soldPicture(scene, sku, (key) => {
      if (actor.gone) return;
      PE.Anim.lastHanded = key;
      const size = actor.height * 0.34;
      const s = scene.add.image(actor.x + actor.height * 0.3, actor.y - actor.height * 0.5, key).setDisplaySize(size, size).setDepth(actor.image.depth + 1);
      if (PE.App.calm()) { scene.time.delayedCall(400, () => s.destroy()); return; }
      scene.tweens.add({ targets: s, y: s.y - actor.height * 0.45, x: s.x + actor.height * 0.12, alpha: 0, duration: 800, ease: 'Sine.easeOut', onComplete: () => s.destroy() });
    });
  };
  // Spare clearings are lots for future buildings. A stand-in sign drawn in code, until its art arrives (PRP-LOT).
  proto.buildLots = function buildLots() {
    const L = this.layout;
    const props = L.props || [];
    // Job 53: a clearing that holds an outdoor field you can buy (or own) has no sign.
    const fieldLots = this.g.fields.forDistrict(this.district).filter((r) => this.g.fields.isOwned(r.id) || this.g.fields.isAvailable(r.id)).map((r) => L.spareLots[r.lot]);
    this.lotSigns = (L.spareLots || []).filter((s) => !props.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 46) && !fieldLots.includes(s)).map((s) => {
      const c = this.add.container(s.x, s.y).setDepth(s.y);
      const G = this.add.graphics();
      G.fillStyle(0x000000, 0.25).fillEllipse(0, 2, 70, 16);
      G.fillStyle(0x6a4628, 1).fillRect(-4, -46, 8, 48);
      G.fillStyle(0xf6efe0, 1).fillRoundedRect(-37, -78, 74, 40, 6);
      G.lineStyle(3, 0x1d0f33, 1).strokeRoundedRect(-37, -78, 74, 40, 6);
      const t = this.add.text(0, -58, 'LOT\nFOR SALE', { fontFamily: 'system-ui, sans-serif', fontStyle: '900', fontSize: '13px', color: '#1d0f33', align: 'center', lineSpacing: -2 }).setOrigin(0.5).setResolution(2);
      c.add([G, t]);
      // Job 27: Aaron's drawn For Sale sign (SIGN-FORSALE, art/ui/words/) takes the place of the board drawn here.
      PE.Words.texture(this, 'SIGN-FORSALE', (key) => {
        if (!c.scene) return;
        G.clear().fillStyle(0x000000, 0.25).fillEllipse(0, 2, 70, 16);
        t.destroy();
        const im = this.add.image(0, 4, key).setOrigin(0.5, 1);
        im.setScale(Math.min(130 / im.width, 84 / im.height));
        im.wordId = 'SIGN-FORSALE';
        c.add(im);
        // Job 32: its blank strip says what the lot is waiting for (the strip is 14% to 86% across, 63% to 84% down).
        const sw = im.displayWidth, sh = im.displayHeight;
        const soon = this.add.text(0, 4 - sh + sh * 0.735, 'Coming soon', { fontFamily: 'system-ui, sans-serif', fontStyle: '900', fontSize: '22px', color: '#5a2a0a' }).setOrigin(0.5).setResolution(2);
        soon.setScale(Math.min((sw * 0.66) / soon.width, (sh * 0.17) / soon.height));
        c.add(soon);
        c.signArt = im;
        // Job 33: Aaron's drawn Coming Soon board (SIGN-COMING-SOON) takes the typed words' place on the strip, a little
        // wider than the strip, so the lot reads For Sale, Coming Soon.
        PE.Words.texture(this, 'SIGN-COMING-SOON', (k2) => {
          if (!c.scene) return;
          soon.destroy();
          const cs = this.add.image(0, 4 - sh + sh * 0.8, k2).setOrigin(0.5);
          cs.setScale(Math.min((sw * 0.98) / cs.width, (sh * 0.5) / cs.height));
          cs.wordId = 'SIGN-COMING-SOON';
          c.add(cs);
          c.soonArt = cs;
        });
      });
      return { x: s.x, y: s.y, c };
    });
  };
  proto.tapLot = function tapLot(x, y) {
    const hit = (this.lotSigns || []).find((s) => Math.abs(x - s.x) < 50 && y < s.y + 22 && y > s.y - 90);
    if (!hit) return false;
    PE.Dom.toast('More of the empire is coming soon');
    return true;
  };
  proto.lifeEvent = function lifeEvent(type, e) {
    const L = this.life;
    if (!L) return;
    if (L.helperLife) {
      if (type === 'rivalBeaten') { L.helperLife.react('harvest'); this.bigWin(); } else if (type === 'harvest') L.helperLife.react('harvest');
      else if (type === 'lockedTap') L.helperLife.react('locked');
    }
    if (type === 'sold' && L.managers && L.managers.length) {
      const now = performance.now();
      if (now - (L.lastGive || 0) < 5000) return;
      const m = L.managers.find((x) => !x.actor.paused && x.fid === e.fid) || L.managers.find((x) => !x.actor.paused);
      if (!m) return;
      L.lastGive = now;
      PE.Anim.handOver(this, m.actor, e.sku);
    }
  };

  // A big win: Uncle Haze laughs till he falls over.
  proto.bigWin = function bigWin() {
    const H = this.life.helperLife;
    const e = H && H.list.find((x) => x.id === 'HAZE');
    if (e && !e.actor.paused && e.state !== 'chat' && !H.frozen()) H.liveMove(e, 'rofl');
  };

  // ---- Every frame: simple sums only --------------------------------------------------------------------------
  proto.updateLife = function updateLife(time) {
    const L = this.life;
    const dt = Math.min(0.1, (time - (L.last || time)) / 1000);
    L.last = time;
    this.updateGift(time, dt);
    PE.MapSky.update(this, dt);
    if (L.leaving) this.stepBalloon(L.leaving, time, dt);
    PE.Anim.stepAll(this, dt);
    if (L.helperLife) L.helperLife.update(dt);
    // Job 39: customers murmuring, louder the nearer the camera is to one of your shops.
    if ((L.murmurAt = (L.murmurAt || 0) + dt) > 0.5) { L.murmurAt = 0; this.murmur(); }
    this.stepQueues(dt);
    if (this.calmNow) return;
    L.t += dt;
    const T = L.t;
    let tripsOut = 0;
    if (L.trips) for (const t of L.trips.values()) if (!t.away) tripsOut++;
    let room = Math.max(0, MAX_VEHICLES - tripsOut);
    for (const m of L.movers) {
      m.d += m.dir * m.speed * dt;
      let end = false;
      if (m.d > m.total) { m.d = m.total; m.dir = -1; end = true; }
      if (m.d < 0) { m.d = 0; m.dir = 1; end = true; }
      if (m.actor && m.vid) {
        if (end) this.swapTraffic(m);
        // Deliveries out count too: a traffic vehicle waits off the road while there'd be more than four.
        const show = room > 0;
        if (show) room--;
        if (!show) { m.sprite.setVisible(false); m.parked = true; continue; }
        if (m.parked) { m.parked = false; m.actor.cur = null; }
        // The next vehicle's pictures are in: it takes over.
        if (m.next && m.next.actor.setNow) { m.actor.destroy(); this.adoptTraffic(m, m.next.actor, m.next.vid); }
      }
      const p = along(m.pts, m.seg, m.d);
      const len = Math.hypot(p.dx, p.dy) || 1;
      const lane = m.lane * m.dir;
      if (m.actor) {
        m.actor.moveTo(p.x + (p.dy / len) * lane, p.y - (p.dx / len) * lane);
        m.actor.heading(p.dx * m.dir, p.dy * m.dir);
        if (!m.actor.hasFrames) m.sprite.setFlipX(p.dx * m.dir > 0);
        if (m.next) { m.next.actor.moveTo(m.actor.x, m.actor.y); m.next.actor.heading(p.dx * m.dir, p.dy * m.dir); }
        continue;
      }
      m.sprite.setPosition(p.x + (p.dy / len) * lane, p.y - (p.dx / len) * lane);
      m.sprite.setFlipX((p.dx * m.dir * m.artFaces) < -4);
      m.sprite.setDepth(m.sprite.y);
    }
    if (L.trips) for (const t of L.trips.values()) this.stepTrip(t);
    for (const w of L.walkers) {
      w.d += w.dir * w.speed * dt;
      if (w.entering) {
        // Fades out at the shop door, and the next customer comes along the street.
        if (w.d > w.total) { w.d = 0; if (w.actor && w.actor.onScreen() && PE.Sound) PE.Sound.play('door'); }
        w.sprite.setAlpha(Math.min(1, (w.total - w.d) / 24, w.d / 24));
      } else {
        if (w.d > w.total) { w.d = w.total; w.dir = -1; }
        if (w.d < 0) { w.d = 0; w.dir = 1; }
      }
      const p = along(w.pts, w.seg, w.d);
      const len = Math.hypot(p.dx, p.dy) || 1;
      if (w.actor) {
        w.actor.moveTo(p.x + (p.dy / len) * w.side, p.y - (p.dx / len) * w.side);
        w.actor.heading(p.dx * w.dir, p.dy * w.dir, w.skate ? 'skate' : 'walk');
        continue;
      }
      w.sprite.setPosition(p.x + (p.dy / len) * w.side, p.y - (p.dx / len) * w.side - Math.abs(Math.sin(T * 7 + w.d)) * 3);
      w.sprite.setFlipX(p.dx * w.dir > 0);
      w.sprite.setDepth(p.y);
    }
    for (const p of L.puffs) {
      const k = (T * 0.22 + p.phase) % 1;
      p.sprite.setPosition(p.x + k * 18, p.y - k * 66).setAlpha(0.75 * (1 - k));
      if (p.sprite.base) p.sprite.setScale(p.sprite.base * (0.55 + k * 0.9));
    }
    for (const g of L.glows) g.sprite.setAlpha(0.42 + 0.2 * Math.sin(T * 1.6 + g.phase));
    for (const f of L.flyers) {
      if (f.kind === 'butterfly') {
        f.sprite.setPosition(f.cx + Math.sin(T * 0.6 + f.phase) * f.r, f.cy + Math.sin(T * 1.1 + f.phase) * f.r * 0.6);
        if (f.sprite.base) f.sprite.setScale(f.sprite.base, f.sprite.base * (0.6 + Math.abs(Math.sin(T * 9 + f.phase)) * 0.5));
      } else if (f.kind === 'leaf') {
        // Drifts down a little way, fading, then starts again.
        const k = (T * 0.09 + f.phase) % 1;
        f.sprite.setPosition(f.x + Math.sin(T * 1.4 + f.phase) * 26, f.top + k * 220).setRotation(Math.sin(T + f.phase) * 0.8).setAlpha(Math.min(1, (1 - k) * 4, k * 4));
      } else {
        const w = this.layout.w + 240;
        f.sprite.setPosition(((T * 42) % w) - 120, f.y + Math.sin(T) * 18);
        if (f.sprite.base) f.sprite.setScale(f.sprite.base, f.sprite.base * (0.7 + Math.abs(Math.sin(T * 5)) * 0.4));
      }
    }
  };

  // Called four times a second. Settings can change while the map is open, so it checks again here.
  proto.refreshLife = function refreshLife() {
    const wasCalm = this.calmNow;
    this.calmNow = this.calm();
    if (this.calmNow && !wasCalm) this.settleLife();
    const L = this.life;
    for (const v of L.rivals.values()) {
      const beaten = !!this.g.state.meta.rivals[v.spot.rival];
      if (beaten !== v.beaten) {
        v.beaten = beaten;
        v.image.setTint(beaten ? 0xbfffa0 : 0xffffff);
        v.label.setText(beaten ? `${v.rival.name}: taken over!` : v.rival.name).setColor(beaten ? '#c6ff3d' : '#ffd9d9');
      }
    }
    if (L.helperLife) L.helperLife.setVisible(PE.App.state.settings.helpers);
    this.syncTrips();
  };
  // Reduced motion: everything stops somewhere sensible and stays tappable.
  proto.settleLife = function settleLife() {
    const L = this.life;
    for (const p of L.puffs) p.sprite.setAlpha(0);
    for (const g of L.glows) g.sprite.setAlpha(0.4);
    for (const w of L.walkers) w.sprite.setAlpha(1);
    for (const f of L.flyers) f.sprite.setVisible(false);
  };

  // ---- The free gift flyer: never an ad, only a tap -----------------------------------------------------------------
  proto.updateGift = function updateGift(time, dt) {
    const L = this.life;
    if (!L.gift) {
      if (time - L.giftCheck < 1000) return;
      L.giftCheck = time;
      // Job 25: not while another rare scene is playing (it waits a moment and comes then).
      if (this.g.map.giftDue() && !(PE.Rare && PE.Rare.busy())) { if (PE.Rare) PE.Rare.take('balloon', 45000); this.spawnGift(); }
      return;
    }
    const f = L.gift;
    if (f.actor) { this.stepBalloon(f, time, dt); return; }
    f.left -= dt;
    if (!this.calmNow) {
      f.x += f.vx * dt;
      f.sprite.setPosition(f.x, f.y + Math.sin(time / 500) * 10);
    }
    if (f.left <= 0) {
      f.sprite.destroy();
      L.gift = null;
      if (PE.Rare) PE.Rare.free('balloon');
      this.g.map.giftMissed();
    }
  };
  // ---- Job 19B: Terpz (Budz's cousin) brings the gift in his balloon (VEH-06) ---------------------------------------
  // It fills up on the ground at the edge of the screen (VEH-06-INFLATE), rises on its DRIVEFRONT frames, then floats
  // across well above the rooftops with a soft shadow on the ground below. Tap it for the gift: Terpz says ta and
  // floats off up and away. Terpz is one person: while he's walking about (job 32) the balloon waits, and the other way round.
  const BALLOON_H = 190, LIFT = 300;
  proto.spawnBalloon = function spawnBalloon(x, y, vx, seconds) {
    const actor = new PE.Anim.Actor(this, 'VEH-06', { x, y: y + LIFT, height: BALLOON_H, depth: 80000, shadow: false });
    const shadow = this.add.ellipse(x, y + LIFT, 90, 26, 0x000000, 0.28).setDepth(y + LIFT - 1);
    const f = { actor, sprite: actor.image, shadow, x, y, vx, left: seconds, phase: 'inflate', t: 0, lift: LIFT };
    this.life.gift = f;
    (this.life.balloonLog = this.life.balloonLog || []).push('spawn');
    if (this.calmNow || !PE.AnimPick.resolve('VEH-06', 'inflate')) { f.phase = 'fly'; f.lift = 0; actor.moveTo(x, y); this.terpzSays(f, 'arrive'); return; }
    actor.play('inflate', { done: () => { if (f.phase === 'inflate') { f.phase = 'rise'; f.t = 0; (this.life.balloonLog || []).push('rise'); } } });
  };
  proto.terpzSays = function terpzSays(f, when) {
    const lines = PE.Data.scenes[when === 'arrive' ? 'terpzArrive' : 'terpzThanks'] || [];
    if (!lines.length) return;
    const text = lines[Math.floor(Math.random() * lines.length)];
    if (f.bubble) f.bubble.destroy();
    const k = PE.App.dpr / this.cameras.main.zoom;
    f.bubble = this.add.text(f.actor.x, f.actor.y - BALLOON_H, text, { fontFamily: 'system-ui, sans-serif', fontStyle: 'bold', fontSize: '26px', color: '#1d0f33', backgroundColor: '#ffffff', padding: { x: 14, y: 8 } })
      .setOrigin(0.5, 1).setDepth(95000).setScale(k * 0.5);
    f.bubbleLeft = 2.6;
    (this.life.terpzLines = this.life.terpzLines || []).push(text);
  };
  proto.stepBalloon = function stepBalloon(f, time, dt) {
    const L = this.life;
    f.t += dt;
    if (f.phase === 'rise') {
      // Up off the ground, a little smaller as it goes.
      const k = Math.min(1, f.t / 1.6);
      f.lift = LIFT * (1 - k * k * (3 - 2 * k));
      f.actor.heading(0, 1);
      if (k >= 1) { f.phase = 'fly'; this.terpzSays(f, 'arrive'); }
    } else if (f.phase === 'fly') {
      f.left -= dt;
      if (!this.calmNow) { f.x += f.vx * dt; f.actor.heading(f.vx, 0); }
      if (f.left <= 0) { this.endBalloon(f); this.g.map.giftMissed(); return; }
    } else if (f.phase === 'away') {
      f.x += f.vx * 2 * dt;
      f.y -= 120 * dt;
      f.actor.heading(f.vx, -0.3);
      f.actor.image.setAlpha(Math.max(0, 1 - f.t / 2));
      if (f.t > 2) { this.endBalloon(f); return; }
    }
    const bob = f.phase === 'inflate' ? 0 : Math.sin(time / 600) * 8;
    f.actor.moveTo(f.x, f.y + f.lift + bob);
    // The shadow stays on the ground, smaller and fainter the higher it flies.
    const up = 1 - f.lift / LIFT;
    f.shadow.setPosition(f.x, f.y + LIFT).setScale(1 - up * 0.35).setAlpha(f.phase === 'away' ? f.actor.image.alpha * 0.6 : 1 - up * 0.45);
    if (f.bubble) {
      f.bubbleLeft -= dt;
      if (f.bubbleLeft <= 0) { f.bubble.destroy(); f.bubble = null; } else f.bubble.setPosition(f.actor.x, f.actor.y - BALLOON_H * 0.95);
    }
    if (L.gift !== f && f.phase !== 'away') this.endBalloon(f);
  };
  proto.endBalloon = function endBalloon(f) {
    f.actor.destroy();
    f.shadow.destroy();
    if (f.bubble) f.bubble.destroy();
    if (this.life.gift === f) { this.life.gift = null; if (PE.Rare) PE.Rare.free('balloon'); }
    if (this.life.leaving === f) this.life.leaving = null;
  };
  proto.spawnGift = function spawnGift() {
    const cam = this.cameras.main;
    const seconds = this.g.B.map.gift.flySeconds;
    const vw = cam.width / cam.zoom, vh = cam.height / cam.zoom;
    const y = cam.midPoint.y - vh * 0.12;
    const fromLeft = cam.midPoint.x > this.layout.w / 2;
    const margin = 70;
    const x = this.calmNow ? cam.midPoint.x : (fromLeft ? cam.midPoint.x - vw / 2 - margin : cam.midPoint.x + vw / 2 + margin);
    const dist = vw + margin * 2;
    // Job 19B: Terpz flies it in, if his balloon's frames are in and he isn't already out (one of each).
    // Job 32: if he's walking about on this map, he heads off to his balloon first.
    if (PE.AnimPick.hasFrames('VEH-06') && !PE.Cast.isFree('VEH-06') && this.life.helperLife) this.life.helperLife.leave('TERPZ');
    if (PE.AnimPick.hasFrames('VEH-06') && PE.Cast.isFree('VEH-06')) {
      // He takes off from just inside the edge of the screen, so the take-off is seen.
      const startX = this.calmNow ? x : (fromLeft ? cam.midPoint.x - vw * 0.25 : cam.midPoint.x + vw * 0.25);   // clear of the buttons down the sides
      this.spawnBalloon(startX, y, (fromLeft ? 1 : -1) * (vw * 0.75 + margin) / seconds, seconds);
      return;
    }
    const sprite = piece(this, x, y, 'VEH-06', 150).setDepth(80000);
    this.life.gift = { sprite, x, y, vx: (fromLeft ? 1 : -1) * dist / seconds, left: seconds };
  };

  // ---- Taps ------------------------------------------------------------------------------------------------------
  proto.tapLife = function tapLife(x, y, k) {
    const L = this.life;
    if (L.gift) {
      const s = L.gift.sprite;
      // The balloon's picture stands on its basket: the middle of it is well above its feet.
      const cy = L.gift.actor ? s.y - BALLOON_H * 0.45 : s.y;
      if (Math.abs(x - s.x) < Math.max(80, 44 * k) && Math.abs(y - cy) < Math.max(L.gift.actor ? 110 : 100, 54 * k)) {
        const r = this.g.map.claimGift();
        if (r.ok) {
          this.floatText(s.x, s.y - 40, r.text);
          PE.Dom.toast(`Free gift: ${r.text}`, '', 'RWD-04');
          { const p = this.worldToPage(s.x, s.y); PE.Juice.sparkle(p.x, p.y, 7); }
          PE.App.saveGame();
        }
        if (L.gift.actor) {
          // Terpz says ta and floats off up and away.
          const f = L.gift;
          L.gift = null; if (PE.Rare) PE.Rare.free('balloon');
          L.leaving = f;
          f.phase = 'away'; f.t = 0; f.lift = 0;
          this.terpzSays(f, 'thanks');
          (this.life.balloonLog = this.life.balloonLog || []).push('claimed');
          return true;
        }
        s.destroy();
        L.gift = null; if (PE.Rare) PE.Rare.free('balloon');
        return true;
      }
    }
    // A helper hidden behind a building or a rival's building can't be tapped: the tap's for the building.
    const helper = L.helperLife && L.helperLife.tap(x, y, (h) => this.helperBlockedAt(h, x, y));
    if (helper) {
      this.g.helpers.chat(helper.id);
      return true;
    }
    for (const v of L.rivals.values()) {
      if (Math.abs(x - v.spot.x) < Math.max(v.spot.w / 2, 70) && y < v.spot.y + 46 && y > v.spot.y - Math.max(v.spot.w * 0.95, 170)) {
        this.rememberView();
        if (!v.beaten && L.helperLife) L.helperLife.react('rival');
        if (v.beaten && PE.Story.has(v.spot.rival)) PE.Story.show(v.spot.rival);
        else PE.App.openPanel('rivals', {});
        return true;
      }
    }
    return false;
  };

  // Smoke comes out of the chimney on whichever look the factory has now.
  proto.onBuildingArt = function onBuildingArt(v) {
    const at = PE.Data.map.chimney[v.artId];
    if (!at || !this.life) return;
    for (const p of this.life.puffs) {
      if (p.fid !== v.fid) continue;
      p.x = v.s.x + (at[0] - 0.5) * v.artW;
      p.y = v.s.y - v.artTop * (1 - at[1]);
    }
  };
  // A little burst of cash where you collected (FX-06).
  proto.cashPop = function cashPop(x, y) {
    PE.MapArt.load(this, 'FX-06', (k) => {
      const s = this.add.image(x, y, k).setDepth(90000);
      const size = 60 * PE.App.dpr / this.cameras.main.zoom;
      const src = this.textures.get(k).getSourceImage();
      s.setDisplaySize((src.width / src.height) * size, size);
      if (this.calm()) { this.time.delayedCall(350, () => s.destroy()); return; }
      this.tweens.add({ targets: s, y: y - size * 0.9, alpha: 0, duration: 650, ease: 'Sine.easeOut', onComplete: () => s.destroy() });
    });
  };

  proto.lifeShutdown = function lifeShutdown() {
    // Helper pictures are only held while the map is open.
    for (const key of this.life.loaded) if (this.textures.exists(key)) this.textures.remove(key);
  };

  // Used by the automatic browser test to really tap things.
  proto.giftPagePoint = function giftPagePoint() { const s = this.life.gift.sprite; return this.worldToPage(s.x, s.y); };
  // Is a building or a rival's building drawn in front of this helper at this spot on the map?
  proto.helperBlockedAt = function helperBlockedAt(h, x, y) {
    const pics = [...this.views.values()].map((v) => v.image).concat([...this.life.rivals.values()].map((v) => v.image));
    return pics.some((im) => im.visible && im.depth > h.actor.image.depth && PE.Anim.solidAt(this, im, x, y));
  };
  // A point on the helper that can really be seen, or null if a building hides them.
  proto.helperPagePoint = function helperPagePoint(id) { return this.life.helperLife.pagePoint(id, (h, x, y) => this.helperBlockedAt(h, x, y)); };
  // For the tests: a point to tap on the helper. If a building hides them, first move them to the nearest open spot on a street,
  // with the camera on them. (A helper that's out of sight behind a building can't be tapped, by design: the tap is the building's.)
  proto.helperTapPoint = function helperTapPoint(id) {
    const here = this.helperPagePoint(id);
    if (here) return here;
    const e = this.life.helperLife.list.find((x) => x.id === id);
    const pts = PE.MapPaths.linesOf(this.layout, (k) => k.walk).flatMap((l) => l.pts)
      .sort((p, q) => Math.hypot(p[0] - e.actor.x, p[1] - e.actor.y) - Math.hypot(q[0] - e.actor.x, q[1] - e.actor.y));
    const cam = this.cameras.main;
    for (const [x, y] of pts) {
      e.actor.setBehind(null);
      e.actor.moveTo(x, y);
      cam.centerOn(x, y - 40); cam.preRender(); this.clampCamera();
      const p = this.helperPagePoint(id);
      if (p) return p;
    }
    return null;
  };
  proto.rivalPagePoint = function rivalPagePoint(id) { const v = this.life.rivals.get(id); return this.worldToPage(v.spot.x, v.spot.y - 50); };

  // ---- The story scene for a beaten rival: short, and one tap skips it --------------------------------------------------
  const Story = {
    has: (rivalId) => !!PE.Data.rivalStory[rivalId],
    // asked: the player tapped the rival in the list, so it plays even with helper jokes switched off (job 52).
    show(rivalId, asked) {
      const chapter = PE.Data.rivalStory[rivalId];
      if (!chapter || (!asked && !PE.App.state.settings.helpers)) return;
      const rival = PE.Data.rivals.find((r) => r.id === rivalId);
      PE.App.g.map.markStorySeen(rivalId);
      // A rival makes a move: anyone on the map reacts as the chapter starts.
      const m = PE.App.game.scene.getScene('empire');
      if (m && m.ready && m.life && m.life.helperLife) m.life.helperLife.react('rival');
      PE.Talk.play({ title: chapter.title, cls: 'story', lines: chapter.lines, rivalId, rivalName: rival.name });
    },
  };
  PE.Story = Story;
})(globalThis.PE = globalThis.PE || {});
