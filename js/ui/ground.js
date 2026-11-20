// Job 34: contact shadows. Every standing thing gets a tight, dark oval hugging its base, with a short soft edge, so it
// looks planted on the ground (not a wide pale halo floating under it). Sizes per kind live in data/ground.js.
// Also the furniture painted into each room picture that nobody may walk into, and a shop's serving spot.
(function (PE) {
  const KEY = 'ground-shadow';
  const G = () => PE.Data.ground;

  // The oval: solid in the middle, fading only over its outer edge.
  function texture(scene) {
    if (scene.textures.exists(KEY)) return KEY;
    const w = 128, h = 64;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, h / w);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.92)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill();
    scene.textures.addCanvas(KEY, c);
    return KEY;
  }

  // How dark shadows are now: softer and fainter in the evening and at night (the phone's clock, like the map's sky).
  let lightAt = 0, light = 1;
  function daylight() {
    const now = Date.now();
    if (now - lightAt < 30000) return light;
    lightAt = now;
    const part = PE.MapSky && PE.MapSky.sky ? PE.MapSky.sky(now).part : 'day';
    light = part === 'night' ? G().night : part === 'evening' ? G().evening : 1;
    return light;
  }

  const Ground = {
    KEY,
    texture,
    daylight,
    kind: (k) => G().shadows[k] || G().shadows.prop,
    // A shadow under something standing with its base on footY. width: the thing's width on screen (for a person, how
    // tall they stand). depth: drawn just under the thing itself.
    shadow(scene, kind, x, footY, width, depth) {
      texture(scene);
      const K = Ground.kind(kind);
      const w = width * K.w, d = w * K.d;
      const im = scene.add.image(x, footY - d * (K.up - 0.5), KEY).setDisplaySize(w, d).setDepth(depth);
      im.groundKind = kind;
      im.groundA = K.a;
      im.setAlpha(K.a * daylight());
      return im;
    },
    // Moves a shadow made by shadow() to a new base (people and vans walking).
    place(im, x, footY, width, alpha = 1) {
      const K = Ground.kind(im.groundKind);
      const w = width * K.w, d = w * K.d;
      im.setPosition(x, footY - d * (K.up - 0.5)).setDisplaySize(w, d).setAlpha(K.a * daylight() * alpha);
    },
    // The room's painted furniture, in world units: [{ l, t, r, b }]. room: a room from Layout (with id, w, h).
    roomBlocks(room) {
      const def = room && room.id && G().rooms[room.id];
      if (!def) return [];
      return def.blocks.map(([a, b, c, d]) => ({ l: (a / 100) * room.w, t: (b / 100) * room.h, r: (c / 100) * room.w, b: (d / 100) * room.h }));
    },
    // Where a customer stands to pay: on the floor in front of the counter.
    serveSpot(room) {
      const def = room && room.id && G().rooms[room.id];
      if (!def || !def.serve) return null;
      return { x: (def.serve[0] / 100) * room.w, y: (def.serve[1] / 100) * room.h };
    },
    inBox: (boxes, x, y, pad = 0) => boxes.some((q) => x > q.l - pad && x < q.r + pad && y > q.t - pad && y < q.b + pad),
  };
  PE.Ground = Ground;
})(globalThis.PE = globalThis.PE || {});
