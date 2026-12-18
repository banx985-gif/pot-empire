// Job 53: outdoor grow fields. Squares of dirt on a grassy clearing of the map, planted with the same seeds as indoors.
// No benches, no lights, no hydro: just plots, water and a sprinkler. Rules only (no drawing): js/ui/field_room.js
// shows a field, js/ui/empire_map.js puts it on the map. Every number is in balance "fields" (data/balance.v4.js).
//
// A field is bought with cash, starts 3 x 3 and grows a row and a column per upgrade up to 6 x 6. Its plots are kept in
// one list of 6 x 6 places (index = row * 6 + column), so a plot keeps its place when the field grows.
//   - Growing takes growMult times as long as the same strain indoors, and pays valueMult of what the same plant pays
//     in your best grow station (its hydro model and building), so fields keep up with the game but stay behind indoors.
//   - Quality is rolled at planting with a lower score, and never above maxGrade (two grades below the best).
//   - Each plot dries out waterSeconds after it was last watered. Dry plants lose a grade per B.water.dropEverySeconds,
//     and a ripe plant left too long wilts, the same as indoors. Plants never die.
//   - The sprinkler (levels 1 to 5) keeps every plot watered while you play, and for its level's hours while you're away.
//     If it ran out while you were away it waits for you (the same as indoors), so coming back can't undo the damage.
//   - While the game is closed plants keep growing, up to the offline cap (8 hours, 12 upgraded); after that they wait.
//     Ripe plants stay in their plots for you to harvest (a field has no automatic harvest).
// The field's state is made on purchase (state.fields), so old saves need nothing.
(function (PE) {
  const GRID = 6;   // the biggest field is GRID x GRID; plots are kept in a GRID x GRID list

  PE.Game.register('fields', (g) => {
    const { state, B } = g;
    const F = () => B.fields;
    const all = () => state.fields || (state.fields = {});
    const rows = () => F().rows;
    const row = (id) => F().rows.find((r) => r.id === id);
    const field = (id) => all()[id] || null;
    const isOwned = (id) => !!field(id);
    const isAvailable = (id) => !!row(id) && g.progress.level() >= row(id).level;
    const idx = (r, c) => r * GRID + c;
    // The places a field of this size uses, row by row.
    function places(size) {
      const out = [];
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) out.push(idx(r, c));
      return out;
    }
    // The first facility of the field's district: harvests count for that district (prestige, events).
    const districtFid = (id) => { const d = B.districts.rows.find((x) => x.id === row(id).district); return d ? d.facilities[0] : 'F01'; };

    // ---- Costs --------------------------------------------------------------------------------------------------
    const price = (id) => row(id).cost;
    function nextSizeCost(id) {
      const f = field(id);
      const step = f.size - F().startSize;
      return step < F().sizeCostMult.length ? Math.round(row(id).cost * F().sizeCostMult[step]) : null;
    }
    function nextSprinklerCost(id) {
      const f = field(id);
      return f.sprinkler < F().sprinklerCostMult.length ? Math.round(row(id).cost * F().sprinklerCostMult[f.sprinkler]) : null;
    }

    // ---- Growing ------------------------------------------------------------------------------------------------
    function cycleSeconds(strainId) {
      const s = g.grow.strainStats(strainId);
      const speed = g.grow.masteryBonus(strainId, 'growSpeed');
      return Math.max(B.growing.minCycleSeconds, (s.baseSeconds * F().growMult) / (1 + speed));
    }
    function chances(strainId) {
      const s = g.grow.strainStats(strainId);
      const score = s.qualityScore + g.grow.masteryBonus(strainId, 'qualityScore') + F().qualityScore;
      const p = PE.GrowRules.qualityChances(B.qualityOdds, score);
      // Fields never reach the top grades: those chances go to the best grade a field can make.
      const top = F().maxGrade;
      const out = p.map((v, i) => (i < top ? v : 0));
      out[top] = p.slice(top).reduce((a, b) => a + b, 0);
      return out;
    }
    // A field plant's value follows how far your indoor growing has come: the best grow station you own (its hydro
    // model and its building's value), so a field stays worth playing all game but always earns a share of indoors.
    function indoorMult() {
      let best = 1;
      g.grow.eachStation((fid, si, st) => {
        const m = B.hydroModels.rows[st.model - 1].valueMult * B.facilityEconomy.rows[fid].valueMult;
        if (m > best) best = m;
      });
      return best;
    }
    function saleValue(id, strainId, grade) {
      const s = g.grow.strainStats(strainId);
      const units = s.baseYield * (1 + g.grow.masteryBonus(strainId, 'yieldBonus'));
      const bonus = g.grow.masteryBonus(strainId, 'saleBonus');
      const global = g.meta ? g.meta.globalMultiplier() : 1;
      return units * s.price * B.quality.grades[grade].valueMultiplier * (1 + bonus) * F().valueMult * row(id).valueMult * indoorMult() * global;
    }
    function expectedSale(id, strainId) {
      return chances(strainId).reduce((sum, p, i) => sum + p * saleValue(id, strainId, i), 0);
    }
    // What a full field earns an hour with this strain in every plot, picked as soon as it's ripe (for the balance checks).
    function incomePerHour(id, strainId, size) {
      const n = (size || (field(id) ? field(id).size : F().startSize)) ** 2;
      return (n * expectedSale(id, strainId) * 3600) / cycleSeconds(strainId);
    }
    const progressOf = (p, now) => { const t = p.readyMs - p.plantedMs; return t <= 0 ? 1 : Math.min(1, Math.max(0, (now - p.plantedMs) / t)); };
    function stageOf(p, now) {
      const t = progressOf(p, now);
      if (t >= 1) return 5;
      if (t < 0.1) return 0;
      return 1 + Math.min(3, Math.floor(((t - 0.1) / 0.9) * 4));
    }

    // ---- Water --------------------------------------------------------------------------------------------------
    const waterMs = () => F().waterSeconds * 1000;
    // 1 just watered, 0 dry.
    function wetness(id, i, now = g.now()) {
      const f = field(id);
      return Math.max(0, 1 - (now - (f.wet[i] || 0)) / waterMs());
    }
    // How a plant is doing: the same rules as indoors, counted from this plot's last watering.
    function health(id, i, now = g.now()) {
      const f = field(id);
      const p = f.plots[i];
      if (!p) return null;
      const W = B.water;
      const wet = f.wet[i] || 0;
      const since = now - Math.max(wet, p.plantedMs);
      const overDry = since - waterMs();
      let lost = overDry > 0 ? Math.floor(overDry / (W.dropEverySeconds * 1000)) : 0;
      let wilted = false;
      if (now >= p.readyMs) {
        const ripeFor = (now - Math.max(p.readyMs, wet)) / 3600000;
        if (ripeFor >= W.wiltStartHours) {
          wilted = true;
          const share = Math.min(1, (ripeFor - W.wiltStartHours) / (W.wiltFullHours - W.wiltStartHours));
          lost = Math.max(lost, 1 + Math.floor(share * (p.q + W.veryLowValue.length)));
        }
      }
      const past = lost - p.q;
      const worth = past > 0 ? W.veryLowValue[Math.min(past, W.veryLowValue.length) - 1] : 1;
      return { lost, grade: Math.max(0, p.q - lost), valueMult: worth, wilted, veryLow: past > 0, dry: wetness(id, i, now) <= 0 };
    }

    // ---- Away: growth stops at the offline cap, the sprinkler runs for its hours -----------------------------------
    function away(from, now) {
      const upTo = state.fieldsAwayTo || 0;
      if (now <= upTo) return;
      from = Math.max(from, upTo);
      state.fieldsAwayTo = now;
      if (now - from < B.offline.minAwaySeconds * 1000) return;
      // Job 58: bought extra hours away count out here too (peeked, not used up: the indoor sums use them).
      const over = (now - from) / 1000 - g.offline.capSeconds();
      const extra = g.gemSinks && over > 0 ? Math.min(g.gemSinks.offlineExtraHours(), Math.ceil(over / 3600)) : 0;
      const cap = (g.offline.capSeconds() + extra * 3600) * 1000;
      const limit = from + cap;
      for (const [id, f] of Object.entries(all())) {
        if (!row(id)) continue;
        if (now > limit) {
          // Past the cap, nothing grew: every plant still growing at that moment carries on from where it was.
          const pause = now - limit;
          for (const i of places(f.size)) {
            const p = f.plots[i];
            if (p && p.readyMs > limit) { p.plantedMs += pause; p.readyMs += pause; }
          }
        }
        // A sprinkler that already ran out stays off until you water (a second short break mustn't undo the damage).
        if (f.sprinkler > 0 && !f.dryFromAway) {
          const until = from + F().sprinklerAwayHours[f.sprinkler - 1] * 3600000;
          for (const i of places(f.size)) f.wet[i] = Math.max(f.wet[i] || 0, Math.min(now, until));
          if (until < now) f.dryFromAway = true;
        }
      }
    }

    // While you play: the sprinkler keeps every plot wet. One that ran dry while you were away waits until none of the
    // field's plants are suffering any more (you watered or harvested them).
    function tickFields() {
      const now = g.now();
      for (const [id, f] of Object.entries(all())) {
        if (!row(id) || !(f.sprinkler > 0)) continue;
        if (f.dryFromAway) {
          if (places(f.size).some((i) => f.plots[i] && health(id, i, now).lost > 0)) continue;
          delete f.dryFromAway;
        }
        for (const i of places(f.size)) f.wet[i] = now;
      }
    }

    function pay(id, i, p, h) {
      const s = g.grow.strainStats(p.s);
      const grade = h.grade;
      const cash = saleValue(id, p.s, grade) * h.valueMult;
      const xp = s.harvestXp * F().xpShare * B.quality.grades[grade].valueMultiplier ** 0.5;
      g.earn('cash', cash, 'field');
      g.grow.addMastery(p.s, s.masteryXp * F().xpShare);
      state.stats.harvests += 1;
      state.stats.fieldHarvests = (state.stats.fieldHarvests || 0) + 1;
      state.stats.lastHarvestDay = Math.floor(g.now() / 86400000);
      state.stats.bestGrade[p.s] = Math.max(state.stats.bestGrade[p.s] ?? 0, grade);
      if (g.stock) g.stock.onHarvest(s, grade, cash, null);
      if (g.meta) g.meta.onHarvest(s, grade, false, districtFid(id), cash);
      g.progress.addXp(xp);
      return { cash: Math.round(cash), grade, xp, strainId: p.s, field: id, plot: i, wilted: h.wilted, lost: h.lost };
    }

    g.fields = {
      GRID,
      rows,
      row,
      get: field,
      isOwned,
      isAvailable,
      price,
      places: (id) => places(field(id) ? field(id).size : F().startSize),
      nextSizeCost,
      nextSprinklerCost,
      cycleSeconds,
      chances,
      saleValue,
      expectedSale,
      incomePerHour,
      indoorMult,
      stageOf,
      progressOf,
      wetness,
      health,
      away,
      forDistrict: (d) => F().rows.filter((r) => r.district === d),
      districtFid,
      owned: () => F().rows.filter((r) => isOwned(r.id)).map((r) => r.id),

      buy(id) {
        if (!row(id)) return { ok: false, why: 'bad' };
        if (isOwned(id)) return { ok: false, why: 'already' };
        if (!isAvailable(id)) return { ok: false, why: 'level' };
        if (!g.spend('cash', price(id), 'field')) return { ok: false, why: 'cash' };
        const now = g.now();
        all()[id] = { size: F().startSize, sprinkler: 0, plots: new Array(GRID * GRID).fill(null), wet: new Array(GRID * GRID).fill(now), lastStrain: null };
        g.emit('fieldBought', { id });
        g.emit('celebrate', { kind: 'field', text: `${row(id).name} is yours!` });
        g.emit('changed');
        return { ok: true };
      },
      // One more row and column of plots.
      grow(id) {
        const f = field(id);
        if (!f) return { ok: false, why: 'bad' };
        const cost = nextSizeCost(id);
        if (cost === null) return { ok: false, why: 'max' };
        if (!g.spend('cash', cost, 'field')) return { ok: false, why: 'cash' };
        f.size += 1;
        const now = g.now();
        for (const i of places(f.size)) if (!f.plots[i]) f.wet[i] = Math.max(f.wet[i] || 0, now);
        g.emit('fieldGrown', { id, size: f.size });
        g.emit('changed');
        return { ok: true, size: f.size };
      },
      upgradeSprinkler(id) {
        const f = field(id);
        if (!f) return { ok: false, why: 'bad' };
        const cost = nextSprinklerCost(id);
        if (cost === null) return { ok: false, why: 'max' };
        if (!g.spend('cash', cost, 'field')) return { ok: false, why: 'cash' };
        f.sprinkler += 1;
        delete f.dryFromAway;
        const now = g.now();
        for (const i of places(f.size)) f.wet[i] = now;
        g.emit('fieldSprinkler', { id, level: f.sprinkler });
        g.emit('changed');
        return { ok: true, level: f.sprinkler };
      },

      plant(id, i, strainId) {
        const f = field(id);
        if (!f || !places(f.size).includes(i) || f.plots[i]) return false;
        if (!g.grow.isStrainUnlocked(strainId)) return false;
        const now = g.now();
        const grade = PE.Rng.pick(chances(strainId), g.nextRoll('fieldQuality'));
        f.plots[i] = { s: strainId, plantedMs: now, readyMs: now + cycleSeconds(strainId) * 1000, q: Math.min(F().maxGrade, grade) };
        f.lastStrain = strainId;
        if (state.plantedStrains) state.plantedStrains[strainId] = true;
        g.emit('fieldPlanted', { id, plot: i, strainId });
        g.emit('changed');
        return true;
      },
      harvest(id, i) {
        const f = field(id);
        const p = f && f.plots[i];
        if (!p || g.now() < p.readyMs) return null;
        const h = health(id, i);
        f.plots[i] = null;
        const result = pay(id, i, p, h);
        g.emit('harvest', result);
        g.emit('changed');
        return result;
      },
      // Watering a plot. A thirsty plant gets a growth boost (the same share as indoors), so watering by hand pays.
      water(id, i) {
        const f = field(id);
        if (!f || !places(f.size).includes(i)) return false;
        const now = g.now();
        const p = f.plots[i];
        const boosted = !!p && now < p.readyMs && wetness(id, i, now) < B.water.boostBelowMeter;
        if (boosted) {
          const off = (p.readyMs - now) * B.water.boostShare;
          p.readyMs -= off;
          p.plantedMs -= off;
        }
        f.wet[i] = now;
        if (f.dryFromAway && !places(f.size).some((k) => f.plots[k] && health(id, k, now).lost > 0)) delete f.dryFromAway;
        g.emit('fieldWatered', { id, plot: i, boosted });
        return true;
      },
      readyCount(id) {
        const f = field(id);
        if (!f) return 0;
        const now = g.now();
        return places(f.size).filter((i) => f.plots[i] && now >= f.plots[i].readyMs).length;
      },
      // For the map's bubble: ready to pick, thirsty, growing, or nothing planted.
      status(id) {
        const f = field(id);
        if (!f) return { kind: isAvailable(id) ? 'buy' : 'none' };
        const now = g.now();
        const ps = places(f.size);
        const ready = ps.filter((i) => f.plots[i] && now >= f.plots[i].readyMs).length;
        if (ready) return { kind: 'ready', count: ready };
        const dry = ps.filter((i) => f.plots[i] && wetness(id, i, now) <= 0).length;
        if (dry) return { kind: 'idle', count: dry, why: 'dry' };
        const growing = ps.filter((i) => f.plots[i]);
        if (growing.length) return { kind: 'busy', seconds: Math.min(...growing.map((i) => (f.plots[i].readyMs - now) / 1000)) };
        return { kind: 'idle', why: 'empty' };
      },
      tick: tickFields,
    };

    // The heartbeat: a return after time away is settled first, then the sprinklers.
    const baseTick = g.tick;
    g.tick = function tick() {
      const from = state.time.lastActiveMs;
      const now = g.now();
      if (now - from >= B.offline.minAwaySeconds * 1000) away(from, now);
      if (baseTick) baseTick();
      tickFields();
    };
    const baseSettle = g.offline.settle;
    g.offline.settle = function settle() {
      away(state.time.lastActiveMs, g.now());
      return baseSettle();
    };
  });
})(globalThis.PE = globalThis.PE || {});
