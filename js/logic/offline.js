// Offline: what happens to the time the game was closed.
//
// The promise: time away is counted exactly once, however many times the game is reopened, and
// the money from it can be claimed exactly once.
//   1. settle(): works out what was earned since lastActiveMs, moves lastActiveMs forward and puts
//      the result in state.pendingOffline. Pots are changed in the same step, so the save either
//      holds all of it or none of it.
//   2. claim(): pays state.pendingOffline once, guarded by its transaction id.
//
// While away:
//   - every plant keeps its timestamp, so it keeps growing, however long the game is closed
//   - a plant that finished is collected once and sold, on any station, so coming back always
//     pays out (no automation needed)
//   - a station with auto-harvest AND auto-replant keeps cycling, at the sprinkler's offline
//     efficiency, for up to the offline cap (8 hours, 12 when upgraded)
(function (PE) {
  const { Money } = PE;

  PE.Game.register('offline', (g) => {
    const { state, B } = g;

    function capSeconds() {
      const upgraded = g.research ? g.research.hasOfflineCapUpgrade() : false;
      return (upgraded ? B.growing.offlineCapHours.upgraded : B.growing.offlineCapHours.base) * 3600;
    }

    function efficiency(st, fid, si) {
      const base = B.hydroModels.offlineEfficiency[st.levels.sprinkler - 1];
      const bonus = g.effects.get('offlineEfficiency', g.grow.internals.contextFor(fid, si));
      return Math.min(1, base + bonus);
    }

    let lastThirsty = 0;
    function settle() {
      const now = g.now();
      const from = state.time.lastActiveMs;
      const awaySeconds = Math.max(0, (now - from) / 1000);
      state.time.lastActiveMs = now;
      if (awaySeconds < B.offline.minAwaySeconds) return null;

      // Job 38: extra hours bought for this one time away (never the permanent cap) are used up now.
      // Job 58: only when this time away is longer than the usual limit, and only the hours it needs (whole hours).
      const over = awaySeconds - capSeconds();
      const extraHours = g.gemSinks && over > 0 ? g.gemSinks.takeOfflineHours(Math.ceil(over / 3600)) : 0;
      const cap = capSeconds() + extraHours * 3600;
      const creditedSeconds = Math.min(awaySeconds, cap);
      const limit = from + creditedSeconds * 1000;
      const report = {
        txId: `offline:${from}:${now}`,
        fromMs: from, toMs: now,
        awaySeconds, creditedSeconds, capped: awaySeconds > cap, capSeconds: cap,
        cash: 0, xp: 0, harvests: 0, grades: [0, 0, 0, 0, 0], mastery: {},
        extras: [],
        thirsty: 0,
      };
      const { plantInto, nextReplantStrain } = g.grow.internals;

      g.grow.eachStation((fid, si, st) => {
        // An automatic sprinkler kept watering for a while after you left, by its level.
        if (g.grow.autoWaters(fid, si)) {
          const until = from + B.water.awayHoursBySprinkler[st.levels.sprinkler - 1] * 3600000;
          st.lastServiceMs = Math.max(st.lastServiceMs, Math.min(now, until));
          if (until < now) st.dryFromAway = true;   // it ran out before you came back
        }
        const cycling = st.auto.harvest && st.auto.replant
          && g.grow.hasStationFeature(st, 'autoHarvest') && g.grow.hasStationFeature(st, 'autoReplant');
        const eff = efficiency(st, fid, si);
        st.pots.forEach((p, pi) => {
          if (!p) {
            // An empty pot on a replanting station starts a plant the moment the player left.
            if (!cycling) return;
            const next = nextReplantStrain(st, pi);
            if (!next || !g.grow.isStrainUnlocked(next)) return;
            p = plantInto(fid, si, pi, next, from, true);
          }
          if (p.readyMs > now) return;           // still growing: its timestamp carries it on
          // Ripe and left too long: it stays in its pot, wilted, for you to come back to. It never dies.
          if (g.grow.plantHealth(fid, si, p, now).wilted) { report.thirsty += 1; return; }
          const s = g.grow.strainStats(p.s);
          // Job 58b: a plant left dry pays what it would have paid by hand at the moment it was harvested (when it
          // ripened, or when you left if it was already ripe). Before, closing the game dodged the watering penalty.
          const at = Math.min(now, Math.max(p.readyMs, from));
          const health = g.grow.plantHealth(fid, si, p, at);
          const q = health.grade;
          const value = g.grow.saleValue(fid, si, p.s, q) * health.valueMult;
          report.cash += value;
          report.xp += s.harvestXp;
          report.harvests += 1;
          report.grades[q] += 1;
          report.mastery[p.s] = (report.mastery[p.s] || 0) + s.masteryXp;
          state.stats.harvests += 1;
          st.harvests += 1;
          state.stats.bestGrade[p.s] = Math.max(state.stats.bestGrade[p.s] ?? 0, q);
          if (g.facilities) g.facilities.addLocalXp(fid, B.facilityEconomy.localXpPerHarvest);
          if (g.stock) g.stock.onHarvest(s, q, value, g.grow.internals.contextFor(fid, si, p.s));
          if (g.meta) g.meta.onHarvest(s, q, true, fid, value);
          // Job 58: that was today's first harvest. (This was never noted while away, so a "first harvest of the day"
          // bonus paid on every plant harvested while the game was closed.)
          state.stats.lastHarvestDay = Math.floor(g.now() / 86400000);

          if (!cycling) { st.pots[pi] = null; return; }

          // Further whole cycles, only inside the credited time. Paid at the average quality, so a
          // long absence doesn't need thousands of dice rolls.
          const strainId = p.s;
          const cycle = g.grow.cycleSeconds(fid, si, strainId) * 1000;
          const start = Math.max(p.readyMs, from);
          let extra = start < limit ? Math.floor((limit - start) / cycle) : 0;
          if (extra > 0) {
            const each = g.grow.expectedSale(fid, si, strainId);
            report.cash += each * extra * eff;
            report.xp += s.harvestXp * extra * eff;
            report.harvests += extra;
            report.mastery[strainId] = (report.mastery[strainId] || 0) + s.masteryXp * extra * eff;
            const chances = g.grow.chancesFor(fid, si, strainId);
            chances.forEach((c, i) => { report.grades[i] += Math.round(c * extra); });
            state.stats.harvests += extra;
            st.harvests += extra;
            if (g.facilities) g.facilities.addLocalXp(fid, B.facilityEconomy.localXpPerHarvest * extra * eff);
            if (g.stock) g.stock.onOfflineCycles(s, each * extra * eff, extra);
            if (g.meta) g.meta.onOfflineCycles(s, extra * eff, fid, each * extra * eff);
          }
          // Replant: partway through a cycle if the time ran out naturally, fresh if the cap cut it off.
          const next = nextReplantStrain(st, pi) || strainId;
          const replantAt = report.capped ? now : start + extra * cycle;
          plantInto(fid, si, pi, next, Math.min(now, replantAt), true);
        });
      });

      // Other businesses (shops, factories, deliveries) add theirs.
      if (g.business) g.business.settleOffline(from, now, creditedSeconds, report);

      report.cash = Money.toBig(report.cash).toString();   // text, so it can be any size
      report.xp = Math.round(report.xp * B.offline.xpShare);   // being away earns less XP than playing
      lastThirsty = report.thirsty;
      if (report.cash === '0' && report.harvests === 0 && !report.extras.length) return report;

      // Unclaimed money from an earlier return is rolled together, never lost and never doubled.
      const old = state.pendingOffline;
      if (old) {
        report.cash = Money.add(old.cash, report.cash);
        report.xp += old.xp;
        report.harvests += old.harvests;
        report.grades = report.grades.map((n, i) => n + old.grades[i]);
        for (const [k, v] of Object.entries(old.mastery)) report.mastery[k] = (report.mastery[k] || 0) + v;
        report.extras = old.extras.concat(report.extras);
        report.awaySeconds += old.awaySeconds;
        report.creditedSeconds += old.creditedSeconds;
        report.fromMs = old.fromMs;
      }
      state.pendingOffline = report;
      g.emit('offlineReady', report);
      return report;
    }

    g.offline = {
      settle,
      capSeconds,
      pending: () => state.pendingOffline,
      thirsty: () => lastThirsty,   // how many plants wilted while you were away

      // Pays what was earned. Safe to call any number of times.
      claim() {
        const r = state.pendingOffline;
        if (!r) return null;
        state.pendingOffline = null;
        const ran = g.once(r.txId, () => {
          g.earn('cash', r.cash, 'offline');
          for (const [id, xp] of Object.entries(r.mastery)) g.grow.addMastery(id, xp);
          g.progress.addXp(r.xp);
          state.stats.offlineClaims += 1;
          g.emit('offlineClaimed', r);
          g.emit('changed');
        });
        return ran ? r : null;
      },
    };

    // The regular heartbeat while the game is open.
    g.tick = function tick() {
      const now = g.now();
      const gap = (now - state.time.lastActiveMs) / 1000;
      if (gap >= B.offline.minAwaySeconds) {
        // The phone slept or the page was hidden: this is a return, not normal play.
        settle();
      } else {
        state.time.lastActiveMs = now;
        if (g.business) g.business.tick(now, gap);
        g.grow.tickWater();
      }
      g.grow.tickAuto();
      if (g.meta) g.meta.tick(now);
    };
  });
})(globalThis.PE = globalThis.PE || {});
