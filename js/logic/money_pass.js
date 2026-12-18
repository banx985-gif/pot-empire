// Job 38: the money pass (docs/MILESTONE_JOB38_MONEY.md, docs/MONETISATION-REVIEW-18NOV.md). Rules only, no drawing.
// Everything here runs in test mode: the pretend store and the pretend ad (data/release.js). Banx rules hold throughout:
// every ad starts with a tap and says what you get; saying no, skipping or a failed ad gives nothing; someone who never
// pays can finish the game (paying only makes it faster); prices, renewals and what's inside are always shown.
//
//   g.boost    the income boost: x2 cash from harvests and business sales for a while. Free by rewarded ad (20 minutes a
//              view, up to 60 minutes stacked, 3 a day), or for gems per 30 minutes. "Double Cash" (bought once) makes
//              every free boost longer and raises the cap. Never applies to offline earnings or catch-up after a gap.
//   g.gemSinks skip a plant's wait, finish every running machine job, +4 offline hours on the next claim, instant sell
//   g.offers   the starter offer (once, after about an hour played, 48 hours to take it), pop-up rules, the daily free
//              gift, the after-milestone pack
//   g.piggy    fills with gems as you buy buildings and upgrades; smash it (a purchase) to take them
//   g.deals    3 daily deals, the same for everyone that day, picked from the phone's date
//   g.season   the weekly Event Hub stars as a free track and a paid track (buy late, get every step already reached)
//   g.club     the subscription club: design only, switched off
(function (PE) {
  const { Money } = PE;
  const DAY = 86400000, HOUR = 3600000, MIN = 60000;

  const newMoneyState = () => PE.SaveSchema.newMoneyState();
  PE.MoneyPass = { newMoneyState };

  PE.Game.register('moneyPass', (g) => {
    const { state, data, B } = g;
    const M = () => {
      if (!state.money) state.money = newMoneyState();
      const fresh = newMoneyState();
      for (const k of Object.keys(fresh)) if (state.money[k] === undefined) state.money[k] = fresh[k];
      return state.money;
    };
    const P = () => B.moneyPass;
    const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
    // Job 58: today by the phone's own date, but never an earlier day than one already seen. (Game time itself never
    // goes back, but the DATE could: switching the phone to a time zone where it's still yesterday handed out the
    // free gift and the daily deals a second time.)
    const dayNum = (ms) => { const d = new Date(ms); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
    function today() { const m = M(); const n = dayNum(g.now()); if (!(m.dayHigh >= n)) m.dayHigh = n; return m.dayHigh; }
    const todayKey = () => { const d = new Date(today() * DAY); return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`; };
    const owns = (id) => state.purchases.some((x) => x.productId === id);
    const doubleCash = () => owns('double_cash');

    // ---- Income boost --------------------------------------------------------------------------------------------
    // The tick a big gap is caught up in (the game was closed or asleep) isn't "playing": no boost on that money.
    let lastTick = g.now(), catchingUp = false;
    const baseTick = g.tick;
    g.tick = function tick() {
      const now = g.now();
      catchingUp = now - lastTick > P().boost.liveGapSeconds * 1000;
      lastTick = now;
      baseTick();
      catchingUp = false;
    };
    // Job 58: the same for the time-away sums run straight at start-up (js/ui/app.js calls settle outside a tick), where a
    // boost still running used to double the deliveries that finished while the game was closed.
    if (g.offline && g.offline.settle) {
      const baseSettle = g.offline.settle;
      g.offline.settle = function settle() { const was = catchingUp; catchingUp = true; try { return baseSettle.apply(this, arguments); } finally { catchingUp = was; } };
    }
    // Job 58: field harvests too ("Doubles cash from harvests and shop sales").
    const BOOSTED = new Set(['harvest', 'autoHarvest', 'retail', 'delivery', 'field']);
    const baseEarn = g.earn;
    g.earn = function earn(cur, amount, why) {
      if (cur === 'cash' && BOOSTED.has(why) && g.boost.active() && !catchingUp) {
        amount = typeof amount === 'number' ? amount * P().boost.mult : Money.toBig(amount) * BigInt(P().boost.mult);
        g.boost.earned = (g.boost.earned || 0) + 1;
      }
      return baseEarn(cur, amount, why);
    };
    const capMs = () => (doubleCash() ? P().boost.doubleCashCapMinutes : P().boost.capMinutes) * MIN;
    const adMs = () => (doubleCash() ? P().boost.doubleCashAdMinutes : P().boost.adMinutes) * MIN;
    function addBoost(ms) {
      const b = M().boost;
      const now = g.now();
      const from = Math.max(now, b.untilMs);
      if (b.untilMs <= now) b.startMs = now;
      // Never past the cap from now. Job 58: and never shorter than it already is (a bought day-long boost used to be
      // cut down to the one-hour cap by the next small boost).
      b.untilMs = Math.max(b.untilMs, Math.min(from + ms, now + capMs()));
      g.emit('boost', { untilMs: b.untilMs });
      g.emit('changed');
      return b.untilMs;
    }
    g.boost = {
      mult: () => P().boost.mult,
      active: () => M().boost.untilMs > g.now(),
      leftMs: () => Math.max(0, M().boost.untilMs - g.now()),
      capMs,
      adMs,
      // How much a view or a purchase would still add before the cap.
      roomMs: () => Math.max(0, capMs() - Math.max(0, M().boost.untilMs - g.now())),
      gemCost: () => P().boost.gemsPer30,
      // Boost for gems: 30 minutes (up to the cap).
      buyWithGems() {
        // Job 58: only when the whole 30 minutes fits under the cap (it used to take all 25 gems for one minute).
        if (g.boost.roomMs() < 30 * MIN) return { ok: false, why: 'cap' };
        if (!g.spend('rainbowGems', P().boost.gemsPer30, 'boost')) return { ok: false, why: 'gems' };
        addBoost(30 * MIN);
        return { ok: true, text: `Income x${P().boost.mult} until ${new Date(M().boost.untilMs).toLocaleTimeString()}` };
      },
      add: addBoost,
      // Job 58: something paid for or earned as a prize (a daily deal, a season pass step): every minute it names is
      // added, even past the cap, so the words on the button are always true.
      addFull(ms) { const b = M().boost; const now = g.now(); if (b.untilMs <= now) b.startMs = now; b.untilMs = Math.max(now, b.untilMs) + ms; g.emit('boost', { untilMs: b.untilMs }); g.emit('changed'); return b.untilMs; },
      // A purchase's boost (the starter offer's day): runs from now for that long, past the cap, never shortening one.
      addUncapped(ms) { const b = M().boost; const now = g.now(); if (b.untilMs <= now) b.startMs = now; b.untilMs = Math.max(b.untilMs, now + ms); g.emit('changed'); },
      isCatchingUp: () => catchingUp,
    };

    // ---- Gem sinks -----------------------------------------------------------------------------------------------
    const perGem = () => B.speedUp.secondsPerGem;
    g.gemSinks = {
      // Skip one plant's wait: one gem per secondsPerGem left, at least one.
      plantCost(fid, si, pi) {
        const p = g.grow.stationOf(fid, si) && g.grow.stationOf(fid, si).pots[pi];
        if (!p) return null;
        const left = (p.readyMs - g.now()) / 1000;
        return left > 0 ? Math.max(1, Math.ceil(left / perGem())) : null;
      },
      skipPlant(fid, si, pi) {
        const cost = g.gemSinks.plantCost(fid, si, pi);
        if (cost === null) return { ok: false, why: 'notGrowing' };
        if (!g.spend('rainbowGems', cost, 'skipPlant')) return { ok: false, why: 'gems' };
        const p = g.grow.stationOf(fid, si).pots[pi];
        p.readyMs = g.now();
        g.emit('changed');
        return { ok: true, cost };
      },
      // Every running machine and shop job, finished now.
      jobsCost() {
        let n = 0;
        for (const fid of g.business.ids('Factory')) g.business.slots(fid).forEach((_, i) => { const c = g.business.speedUpCost(fid, i); if (c) n += c; });
        return n || null;
      },
      finishJobs() {
        const cost = g.gemSinks.jobsCost();
        if (!cost) return { ok: false, why: 'notRunning' };
        if (!g.spend('rainbowGems', cost, 'speedUp')) return { ok: false, why: 'gems' };
        for (const fid of g.business.ids('Factory')) g.business.slots(fid).forEach((line) => { if (line.job && line.job.endMs > g.now()) line.job.endMs = g.now(); });
        g.emit('changed');
        return { ok: true, cost };
      },
      // +4 hours on the NEXT offline claim only (the permanent cap never changes). Stacks up to a limit.
      offlineExtraHours: () => M().offlineExtraHours,
      addOfflineHours() {
        if (M().offlineExtraHours >= P().offlineExtra.maxHours) return { ok: false, why: 'cap' };
        if (!g.spend('rainbowGems', P().offlineExtra.gems, 'offlineHours')) return { ok: false, why: 'gems' };
        M().offlineExtraHours = Math.min(P().offlineExtra.maxHours, M().offlineExtraHours + P().offlineExtra.hours);
        g.emit('changed');
        return { ok: true, text: `+${P().offlineExtra.hours} hours on your next time away` };
      },
      // From a purchase or a deal (not the gem item): past the gem item's limit, up to twice it.
      // Job 58: bought with real money (noLimit): never less than was paid for.
      giveOfflineHours(h, noLimit) { M().offlineExtraHours = noLimit ? M().offlineExtraHours + h : Math.min(P().offlineExtra.maxHours * 2, M().offlineExtraHours + h); },
      offlineHoursRoom: () => Math.max(0, P().offlineExtra.maxHours * 2 - M().offlineExtraHours),
      // Used by the next time away that is longer than the usual limit (js/logic/offline.js asks for what it needs).
      // Job 58: only the hours that time away really needs are used; the rest wait. (Any break of a minute used to
      // use them all up for nothing.)
      takeOfflineHours(need) { const h = Math.min(M().offlineExtraHours, need === undefined ? Infinity : Math.max(0, need)); M().offlineExtraHours -= h; return h; },
      // Instant sell: one tray of crop stock (up to traySize harvests' worth) straight to cash.
      trayValue() {
        const crop = state.stock ? state.stock.crop : 0;
        const tray = Math.max(1, (state.meta.typicalHarvest || 10) * P().instantSell.trayHarvests);
        return Math.floor(Math.min(crop, tray) * P().instantSell.valuePerCrop);
      },
      instantSell() {
        const cash = g.gemSinks.trayValue();
        if (cash < 1) return { ok: false, why: 'empty' };
        if (!g.spend('rainbowGems', P().instantSell.gems, 'instantSell')) return { ok: false, why: 'gems' };
        state.stock.crop = Math.max(0, state.stock.crop - cash / P().instantSell.valuePerCrop);
        g.earn('cash', cash, 'instantSell');
        g.emit('changed');
        return { ok: true, text: `+$${Money.format(cash)}` };
      },
    };

    // ---- Offers: starter, pop-up rules, free gift, after-milestone pack -------------------------------------------
    const O = () => P().offers;
    function starter() {
      const s = M().starter;
      if (owns('starter_offer')) s.bought = true;
      return s;
    }
    g.offers = {
      // The starter offer: it appears once, after about an hour played, and lasts 48 hours from then (game time; a
      // clock wound back never makes it last longer, because the end is fixed the moment it first shows).
      starterState() {
        const s = starter();
        const now = g.now();
        if (s.bought) return 'bought';
        if (!s.shownMs) return (state.ui.playMs || 0) >= O().starterAfterMinutes * MIN ? 'ready' : 'notYet';
        return now < s.endsMs ? 'open' : 'gone';
      },
      showStarter() {
        const s = starter();
        if (s.shownMs) return false;
        s.shownMs = g.now();
        s.endsMs = s.shownMs + O().starterHours * HOUR;
        g.emit('changed');
        return true;
      },
      starterLeftMs: () => Math.max(0, starter().endsMs - g.now()),
      starterOpen: () => g.offers.starterState() === 'open',
      // A new session (each time the game is opened).
      newSession(id) {
        const p = M().popups;
        if (p.session === id) return;
        p.session = id;
        p.sessions += 1;
        p.shownThisSession = false;
      },
      // Can a pop-up offer show right now? ctx.busy: a harvest, the guide, a pop-up or a menu is open.
      popupAllowed(ctx = {}) {
        const p = M().popups;
        const now = g.now();
        if (p.sessions <= O().quietSessions) return false;
        if (p.shownThisSession) return false;
        p.shown = p.shown.filter((t) => now - t < 7 * DAY && t <= now);
        if (p.shown.length >= O().perWeek) return false;
        if (ctx.busy || (g.tutorial && g.tutorial.active())) return false;
        return true;
      },
      // Which pop-up offer is due (or null): the starter, the after-milestone pack, then a full piggy bank.
      duePopup(ctx = {}) {
        if (!g.offers.popupAllowed(ctx)) return null;
        const st = g.offers.starterState();
        if (st === 'ready' || (st === 'open' && !M().popups.starterSeenSession)) return 'starter';
        const p = M().popups;
        if (p.pending === 'milestone' && p.milestoneDay !== todayKey()) return 'milestone';
        if (g.piggy.full() && p.piggySeen !== M().piggy.smashed) return 'piggy';
        return null;
      },
      markShown(kind) {
        const p = M().popups;
        p.shownThisSession = true;
        p.shown.push(g.now());
        if (kind === 'starter') { g.offers.showStarter(); p.starterSeenSession = p.session; }
        if (kind === 'milestone') { p.milestoneDay = todayKey(); p.pending = null; }
        if (kind === 'piggy') p.piggySeen = M().piggy.smashed;
        g.emit('changed');
      },
      // A milestone reached (a level-up every 5 levels, a new district): the after-milestone pack may pop up, once a day.
      milestone() { M().popups.pending = 'milestone'; M().popups.milestones += 1; },
      // The shop's free daily gift: once a day (the phone's date), no streak, nothing lost for missing a day.
      freeGiftReady: () => M().freeGift.day !== todayKey(),
      claimFreeGift() {
        if (!g.offers.freeGiftReady()) return { ok: false, why: 'today' };
        const day = todayKey();
        let text = '';
        g.once(`freeGift:${day}`, () => {
          M().freeGift.day = day;
          const G = O().freeGift;
          g.earn('rainbowGems', G.gems, 'freeGift');
          const cash = Math.max(10, Math.round((state.meta.typicalHarvest || 10) * G.cashHarvests));
          g.earn('cash', cash, 'freeGift');
          text = `${G.gems} Rainbow Gems and $${Money.format(cash)}`;
          g.emit('changed');
        });
        return text ? { ok: true, text } : { ok: false, why: 'today' };
      },
    };

    // ---- Piggy bank ----------------------------------------------------------------------------------------------
    const PG = () => P().piggy;
    const WHY_FILLS = { station: 'building', facility: 'building', expansion: 'building', renovation: 'building', hydro: 'upgrade', business: 'upgrade', research: 'upgrade' };
    const baseSpend = g.spend;
    g.spend = function spend(cur, amount, why) {
      const ok = baseSpend(cur, amount, why);
      if (ok && cur === 'cash' && WHY_FILLS[why]) g.piggy.add(PG().gemsPer[WHY_FILLS[why]]);
      return ok;
    };
    g.piggy = {
      gems: () => M().piggy.gems,
      cap: () => PG().cap,
      full: () => M().piggy.gems >= PG().cap,
      add(n) {
        const pg = M().piggy;
        const before = pg.gems;
        pg.gems = Math.min(PG().cap, pg.gems + n);
        if (pg.gems !== before) g.emit('piggy', { gems: pg.gems });
      },
      // Smashing is a purchase (piggy_bank): the receipt pays it (purchases.js calls this).
      smash() {
        const pg = M().piggy;
        const n = pg.gems;
        if (n <= 0) return 0;
        g.earn('rainbowGems', n, 'piggy');
        pg.gems = 0;
        pg.smashed += 1;
        g.emit('changed');
        return n;
      },
      canSmash: () => M().piggy.gems >= PG().minToSmash,
    };

    // ---- Daily deals ---------------------------------------------------------------------------------------------
    // 3 a day, the same for everyone that day: picked from the date alone (no save data, no server).
    function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
    g.deals = {
      today() {
        const day = todayKey();
        const pool = P().deals.pool;
        const picked = [];
        let n = 0;
        while (picked.length < Math.min(3, pool.length) && n < 50) {
          const d = pool[hash(`${day}:${n++}`) % pool.length];
          if (!picked.includes(d)) picked.push(d);
        }
        const D = M().deals;
        if (D.day !== day) { D.day = day; D.bought = {}; }
        return picked.map((d) => ({ ...d, bought: !!D.bought[d.id], price: g.deals.price(d) }));
      },
      // A cash price scales with the player's harvests, so it's fair at every level.
      price(d) { return d.currency === 'cash' ? Math.max(50, Math.round((state.meta.typicalHarvest || 10) * d.costHarvests)) : d.cost; },
      buy(id) {
        const d = g.deals.today().find((x) => x.id === id);
        if (!d) return { ok: false, why: 'notToday' };
        if (d.bought) return { ok: false, why: 'bought' };
        // Job 58: extra hours away that wouldn't fit under their limit aren't sold (it used to take the gems for nothing).
        if (d.grants.offlineHours && g.gemSinks.offlineHoursRoom() < d.grants.offlineHours) return { ok: false, why: 'cap' };
        if (!g.spend(d.currency, d.price, 'deal')) return { ok: false, why: d.currency === 'cash' ? 'cash' : 'gems' };
        M().deals.bought[id] = true;
        const text = grant(d.grants, 'deal');
        g.emit('changed');
        return { ok: true, text };
      },
      // When today's deals change: local midnight.
      refreshMs() { const d = new Date(g.now()); d.setHours(24, 0, 0, 0); return d.getTime() - g.now(); },
    };
    // What a deal, a pack or a season step gives.
    function grant(gr, why) {
      const text = [];
      if (gr.gems) { g.earn('rainbowGems', gr.gems, why); text.push(`${gr.gems} gems`); }
      if (gr.cashHarvests) { const c = Math.max(10, Math.round((state.meta.typicalHarvest || 10) * gr.cashHarvests)); g.earn('cash', c, why); text.push(`$${Money.format(c)}`); }
      if (gr.collectionTokens) { g.earn('collectionTokens', gr.collectionTokens, why); text.push(`${gr.collectionTokens} Collection Tokens`); }
      if (gr.festivalTickets) { g.earn('festivalTickets', gr.festivalTickets, why); text.push(`${gr.festivalTickets} Festival Tickets`); }
      if (gr.boostMinutes) { g.boost.addFull(gr.boostMinutes * MIN); text.push(`${gr.boostMinutes} min income boost`); }
      if (gr.offlineHours) { g.gemSinks.giveOfflineHours(gr.offlineHours); text.push(`+${gr.offlineHours} h offline`); }
      if (gr.title && !state.player.titles.includes(gr.title)) { state.player.titles.push(gr.title); text.push(`Title: ${gr.title}`); }
      return text.join(', ');
    }
    g.moneyPass = { grant, state: M, dayOf, todayKey };

    // ---- Season pass: the weekly Event Hub stars as two tracks ----------------------------------------------------
    const SP = () => P().season;
    function week() { return state.eventHub && state.eventHub.week; }
    function seasonState() {
      const s = M().season;
      const w = week();
      if (s.week !== w) { s.week = w; s.paid = false; s.claimed = {}; }
      return s;
    }
    g.season = {
      steps: () => SP().steps,
      stars: () => (state.eventHub && state.eventHub.stars) || 0,
      paid: () => seasonState().paid,
      // Reached and not yet claimed, on one track.
      canClaim(i, track) {
        const st = SP().steps[i];
        const s = seasonState();
        if (!st || g.season.stars() < st.stars) return false;
        if (track === 'paid' && !s.paid) return false;
        return !s.claimed[`${track}:${i}`];
      },
      claim(i, track) {
        if (!g.season.canClaim(i, track)) return { ok: false, why: 'no' };
        const s = seasonState();
        s.claimed[`${track}:${i}`] = true;
        return { ok: true, text: grant(SP().steps[i][track], 'season') };
      },
      // Bought (season_pass receipt): every paid step already reached is there to claim straight away.
      unlockPaid() { seasonState().paid = true; g.emit('changed'); },
      // Job 58: when this week's pass ends (the next Monday, at midnight by the phone's own date).
      endsMs() { const [y, mo, d] = String(week() || '').split('-').map(Number); return y ? new Date(y, mo - 1, d + 7).getTime() : 0; },
      // Was this moment in the week the pass is for? (restoring a pass bought earlier this week)
      inThisWeek: (ms) => !!g.eventHub && g.eventHub.weekKey(ms) === week(),
      claimable: () => SP().steps.reduce((n, st, i) => n + (g.season.canClaim(i, 'free') ? 1 : 0) + (g.season.canClaim(i, 'paid') ? 1 : 0), 0),
    };

    // ---- Doubling a chest or a level-up reward with an ad -----------------------------------------------------------
    g.doubleReward = {
      // A chest (by its id) or a level-up (by level): pays its cash once more, once, by ad (limits in g.ads).
      give(kind, id, cash) {
        const D = M().doubled[kind];
        if (D[id]) return { ok: false, why: 'already' };
        D[id] = true;
        g.earn('cash', cash, 'ad');
        g.emit('changed');
        return { ok: true, text: `+$${Money.format(cash)}` };
      },
      done: (kind, id) => !!M().doubled[kind][id],
    };

    // A milestone (every 5th level): the after-milestone pack may pop up, once a day at most.
    g.on((type, e) => { if (type === 'levelUp' && e.level % 5 === 0) g.offers.milestone(); });

    // ---- Club (subscription): design only ----------------------------------------------------------------------------
    g.club = {
      enabled: () => !!(data.shop.switches.clubEnabled),
      design: () => P().club,
    };
  });
})(globalThis.PE = globalThis.PE || {});
