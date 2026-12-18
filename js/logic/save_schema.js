// What a saved game looks like, and how to upgrade old saves.
//
// To change the save layout: raise CURRENT_VERSION, add a step to MIGRATIONS that turns the old
// layout into the new one, and add a test with a sample of the old layout. Never edit an old step.
//
// Saves hold plain facts only (ids, numbers, UTC times), never anything from Phaser.
(function (PE) {
  const CURRENT_VERSION = 12;

  function newCollections() {
    return { owned: {}, productsUnlocked: {}, relicsByDistrict: {}, stickersByBusiness: {}, decorByFacility: {}, packagingBySku: {}, loadouts: [] };
  }

  function newMeta() {
    return {
      counters: {}, districtEarned: {}, typicalHarvest: 0, lastDay: null, lastTaskDay: null, wheelDay: null,
      tasks: { day: null, daily: [], week: null, weekly: [] },
      achievements: {}, rivals: {}, inbox: [],
      festival: { id: null, theme: null, active: false, points: 0, claimed: {} },
      vip: { seed: 0, offers: [], history: [] },
    };
  }

  // Every setting with its default. Old saves get any missing ones filled in.
  function newSettings() {
    return { reducedMotion: false, helpers: true, sound: 0.8, music: 0.5, bigText: false, colourBlind: false, showFps: false, pretendShop: false, haptics: true,
      // Phone notifications (job 18): the main switch and one for each kind.
      notify: true, notifyHarvest: true, notifyTank: true, notifyOrders: true, notifyDaily: true, notifyEvents: true, notifyCap: true, notifyEventDay: true,
      // Job 24: Low power (fewer moving things, 30 frames a second when nothing moves) and the muted switch that sticks.
      lowPower: false, muted: false };
  }

  // The first-time guide and the one-time hints. done means the guide won't start by itself.
  function newTutorial() {
    return { step: 0, done: false, skipped: false, replay: false, hints: {} };
  }
  // The 18+ check at first start. Asked once, on this save and any save upgraded to this version.
  function newConsent() {
    return { ageOk: false, atUtc: null };
  }

  // The Empire map: which district is open and where you were looking. Status bubbles aren't saved:
  // they're worked out fresh every time.
  function newMapState() {
    return { district: 'D1', unlocked: { D1: true }, view: {}, introDone: false, gift: { day: null, count: 0, nextMs: 0 }, storySeen: {} };
  }

  // The daily login calendar. Missing days only pauses it.
  function newCalendar() {
    return { id: 'standard', round: 1, claimed: 0, lastClaimDay: null, lastShownDay: null };
  }

  function newHelpers() {
    return { seen: {}, firstDone: {}, lastMs: 0, lastId: null, said: 0, tries: 0 };
  }

  // Job 38: the money pass (js/logic/money_pass.js): the income boost, extra offline hours, the starter offer, pop-up
  // offer counts, the shop's free gift, the piggy bank, today's deals, the week's season track and doubled rewards.
  function newMoneyState() {
    return {
      boost: { untilMs: 0, startMs: 0 },
      offlineExtraHours: 0,
      starter: { shownMs: 0, endsMs: 0, bought: false },
      popups: { sessions: 0, session: null, shownThisSession: false, shown: [], milestoneDay: null, pending: null, milestones: 0 },
      freeGift: { day: null },
      piggy: { gems: 0, smashed: 0 },
      deals: { day: null, bought: {} },
      season: { week: null, paid: false, claimed: {} },
      doubled: { chest: {}, levelUp: {} },
    };
  }

  function newStation(nowMs) {
    return {
      model: 1,
      levels: { lights: 1, sprinkler: 1, pots: 1, computer: 1, capacity: 1 },
      pots: [null, null],     // each pot: null, or { s: strain id, plantedAtUtc, plantedMs, readyMs, q: quality }
      lastStrains: [],
      auto: { harvest: false, replant: false },
      queue: [],
      queueIndex: 0,
      lastServiceMs: nowMs,
      harvests: 0,
    };
  }

  function createNewState(nowUtc, balanceVersion) {
    const nowMs = Date.parse(nowUtc);
    return {
      createdAtUtc: nowUtc,
      lastSeenUtc: nowUtc,
      balanceTableVersion: balanceVersion,
      // Text rather than numbers, because these can grow beyond what a normal number holds exactly.
      currencies: {
        cash: '0', researchTokens: '0', empireShares: '0',
        collectionTokens: '0', festivalTickets: '0', rainbowGems: '0',
      },
      player: { level: 1, xp: '0', talentPoints: 1, talents: {}, pendingChoices: [], titles: [] },
      time: { offsetMs: 0, highWaterMs: nowMs, lastActiveMs: nowMs, rollbacks: 0, dayHigh: null },   // dayHigh: the latest day seen (js/logic/days.js)
      rng: { seed: nowUtc, counter: 0 },
      stats: { harvests: 0, lifetimeCash: '0', offlineClaims: 0, bestGrade: {}, lastHarvestDay: null, deliveries: 0 },
      unlockedStrains: { 'STR-001': true },
      pendingOffline: null,
      settings: newSettings(),
      helpers: newHelpers(),
      entitlements: { noAds: false, themes: {}, passUntilMs: 0 },
      ads: { day: null, counts: {}, qualityBoost: false },
      shopOwned: {},
      facilities: { F01: { unlocked: true, renovation: 0, localXp: 0, stations: { 0: newStation(nowMs), 1: newStation(nowMs) } } },
      mastery: {},
      managers: { owned: {}, assigned: {} },
      collections: newCollections(),
      meta: newMeta(),
      stock: { crop: 0, products: {}, contractCredit: 0, units: {} },
      map: newMapState(),
      tutorial: newTutorial(),
      consent: newConsent(),
      calendar: newCalendar(),
      depot: { day: null, seed: 0, rerolls: 0, offers: [] },
      research: {},
      contracts: { active: [], history: [] },
      events: {},
      prestigeHistory: [],
      purchases: [],
      appliedTransactionIds: [],   // so an offline claim or reward can never pay out twice
      profile: { businessName: '', username: '', avatarStrainId: null, favouriteStrainId: null, title: null },
      hallOfFameFeaturedStrainIds: [null, null, null, null, null, null],
      milestones: {},
      ui: { garageStrainId: 'STR-001' },
      money: newMoneyState(),
    };
  }

  // Each step takes a save at version N and returns it at version N+1.
  const MIGRATIONS = {
    // Version 1 was the very first layout and never shipped. It stays here so the upgrade path is
    // proven from day one: cash as a number, a single millisecond time, no transaction list.
    1(old) {
      const fresh = createNewState(new Date(old.lastSeenMs).toISOString(), old.balanceTableVersion || 1);
      fresh.createdAtUtc = new Date(old.createdMs ?? old.lastSeenMs).toISOString();
      fresh.currencies.cash = String(old.cash ?? 0);
      fresh.currencies.rainbowGems = String(old.gems ?? 0);
      fresh.player.level = old.level ?? 1;
      if (old.garageStrainId) fresh.ui.garageStrainId = old.garageStrainId;
      return fresh;
    },
    // Version 3 (overnight job 1, Stage 1): adds growing, game time, dice, stats. Only fills in what
    // is missing, because a version 1 save arrives here already in the newest layout.
    2(old) {
      const s = old;
      const nowMs = Date.parse(s.lastSeenUtc);
      s.player = { talentPoints: 1, talents: {}, pendingChoices: [], titles: [], ...s.player };
      s.time = s.time || { offsetMs: 0, highWaterMs: nowMs, lastActiveMs: nowMs, rollbacks: 0 };
      s.rng = s.rng || { seed: s.createdAtUtc, counter: 0 };
      s.stats = s.stats || { harvests: 0, lifetimeCash: s.currencies.cash, offlineClaims: 0, bestGrade: {}, lastHarvestDay: null };
      s.unlockedStrains = s.unlockedStrains || { 'STR-001': true };
      s.pendingOffline = s.pendingOffline || null;
      s.settings = s.settings || { reducedMotion: false };
      const f = s.facilities.F01;
      f.localXp = f.localXp || 0;
      if (!Object.keys(f.stations || {}).length) f.stations = { 0: newStation(nowMs), 1: newStation(nowMs) };
      return s;
    },
    // Version 4 (overnight job 1, Stage 3): stock, depot, collections.
    3(old) {
      const s = old;
      s.collections = { ...newCollections(), ...s.collections };
      s.stock = s.stock || { crop: 0, products: {}, contractCredit: 0 };
      s.depot = s.depot || { day: null, seed: 0, rerolls: 0, offers: [] };
      s.stats.deliveries = s.stats.deliveries || 0;
      return s;
    },
    // Version 5 (overnight job 1, M5): tasks, achievements, rivals, festivals, VIPs, prestige.
    4(old) {
      const s = old;
      s.meta = s.meta || newMeta();
      return s;
    },
    // Version 6 (big job 2, Stage 1): helpers, profile title, all settings with their defaults.
    5(old) {
      const s = old;
      s.settings = { ...newSettings(), ...(s.settings || {}) };
      s.helpers = s.helpers || newHelpers();
      s.profile = { businessName: '', username: '', avatarStrainId: null, favouriteStrainId: null, title: null, ...(s.profile || {}) };
      if (!Array.isArray(s.hallOfFameFeaturedStrainIds)) s.hallOfFameFeaturedStrainIds = [null, null, null, null, null, null];
      s.milestones = s.milestones || {};
      return s;
    },
    // Version 7 (big job 2, Stage 3): shop entitlements, rewarded-ad counters, gem shop items.
    6(old) {
      const s = old;
      s.settings = { ...newSettings(), ...(s.settings || {}) };
      s.entitlements = { noAds: false, themes: {}, passUntilMs: 0, ...(s.entitlements || {}) };
      s.ads = s.ads || { day: null, counts: {}, qualityBoost: false };
      s.shopOwned = s.shopOwned || {};
      if (!Array.isArray(s.purchases)) s.purchases = [];
      return s;
    },
    // Version 8 (job 5): the Empire map, the login calendar and counted strain harvests for recipes.
    7(old) {
      const s = old;
      s.map = { ...newMapState(), ...(s.map || {}) };
      s.calendar = { ...newCalendar(), ...(s.calendar || {}) };
      s.stock = { units: {}, ...s.stock };
      return s;
    },
    // Version 9 (big job 3): vibration switch, the guide and hints, the 18+ check, map event memory.
    // Someone with an old save has already played, so the guide doesn't start for them.
    8(old) {
      const s = old;
      s.settings = { ...newSettings(), ...(s.settings || {}) };
      s.tutorial = { ...newTutorial(), ...(s.tutorial || {}), done: true, oldSave: true };
      s.consent = { ...newConsent(), ...(s.consent || {}) };
      return s;
    },
    // Version 10 (job 24): everything jobs 19 to 26 added, filled in with its starting value, so an old save never meets
    // a missing piece. (Each of those parts also makes itself on first use, so saves from those jobs work either way.)
    //   job 21: play time, how many times the game's been opened, the notification question, tips already shown
    //   job 22: rooms visited and when the last phone call was;  job 23: the Event Hub;  job 26: the lounges
    //   job 24: Low power and mute
    9(old) {
      const s = old;
      s.settings = { ...newSettings(), ...(s.settings || {}) };
      s.ui = { garageStrainId: 'STR-001', ...(s.ui || {}) };
      const ui = s.ui;
      if (!Number.isFinite(ui.playMs)) ui.playMs = 0;
      if (!Number.isFinite(ui.opens)) ui.opens = 0;
      if (!Array.isArray(ui.tipsSeen)) ui.tipsSeen = [];
      if (!Array.isArray(ui.tipsOnce)) ui.tipsOnce = [];
      if (!Array.isArray(ui.roomsSeen)) ui.roomsSeen = Object.keys(s.facilities || {});   // rooms they've had: not a first visit
      s.eventHub = s.eventHub || { levels: {}, week: null, stars: 0, weekBest: {}, wins: {}, milestones: {}, paidDay: null, paid: { day: {}, week: {} }, force: false };
      s.lounge = s.lounge || { rooms: {} };
      return s;
    },
    // Version 11 (job 38): the money pass. Nothing bought or boosted yet; the pop-up session count starts at 0, so an
    // old save also gets its 3 quiet sessions first.
    10(old) {
      const s = old;
      s.money = { ...newMoneyState(), ...(s.money || {}) };
      return s;
    },
    // Version 12 (job 58c): one kind of day, the phone's own date (js/logic/days.js). Until now these counted their days
    // from midnight in Greenwich. Each keeps its old day and gets the date on the phone it was done on, so nothing done
    // today can be done again today, nothing waiting is lost, and a streak carries on. (The free gift, the deals and the
    // Event Hub went by the phone's date already: they stay as they are.)
    11(old) {
      const s = old;
      const t = s.time;
      // The latest moment this save knows about: nothing in it can have been done after that. (None at all: a damaged
      // save, which checkState below turns away.)
      const seen = t && [t.highWaterMs, t.lastActiveMs, Date.parse(s.lastSeenUtc)].find((x) => Number.isFinite(x));
      if (!seen) return s;
      // Job 58's guard (the date never goes back to one already seen) moves here from the money pass, for everything.
      const of = PE.Days.of(seen);
      t.dayHigh = s.money && Number.isInteger(s.money.dayHigh) ? Math.min(Math.max(of, s.money.dayHigh), of + 2) : of;
      if (s.money) delete s.money.dayHigh;
      const carry = (part, key) => { if (part && typeof part === 'object') part[key] = PE.Days.fromOld(part[key], seen, t.dayHigh); };
      const carryWeek = (part, key) => { if (part && typeof part === 'object') part[key] = PE.Days.weekFromOld(part[key], seen); };
      carry(s.calendar, 'lastClaimDay');
      carry(s.calendar, 'lastShownDay');
      carryWeek(s.calendar, 'catchUpWeek');
      carry(s.meta, 'wheelDay');
      carry(s.meta, 'lastTaskDay');
      carry(s.meta, 'lastDay');
      carry(s.ads, 'day');
      carry(s.map && s.map.gift, 'day');
      carry(s.depot, 'day');
      carry(s.stats, 'lastHarvestDay');
      carry(s.meta && s.meta.tasks, 'day');
      carryWeek(s.meta && s.meta.tasks, 'week');
      if (s.meta && s.meta.festival && s.meta.festival.active) s.meta.festival.fromOld = true;
      return s;
    },
  };

  // The minimum a save must have to be usable. Returns a list of what's wrong (empty = fine).
  function checkState(state) {
    const problems = [];
    if (!state || typeof state !== 'object') return ['not an object'];
    if (!Number.isFinite(Date.parse(state.lastSeenUtc))) problems.push('lastSeenUtc is not a valid time');
    if (!state.currencies || typeof state.currencies.cash !== 'string') problems.push('currencies missing');
    if (!state.facilities || !state.facilities.F01) problems.push('garage missing');
    if (!Array.isArray(state.appliedTransactionIds)) problems.push('transaction list missing');
    if (!state.time || !Number.isFinite(state.time.lastActiveMs)) problems.push('game time missing');
    return problems;
  }

  PE.SaveSchema = { CURRENT_VERSION, MIGRATIONS, createNewState, newMoneyState, newStation, newSettings, newMapState, newCalendar, newTutorial, newConsent, checkState };
})(globalThis.PE = globalThis.PE || {});
