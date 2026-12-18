// Every number the game's rules use. NOTHING HERE IS FINAL: the balance isn't locked until the
// simulator says so (reports/balance_sim.md). Version 4 (job 5) replaces balance.v3.js and adds the map,
// recipes, gift, calendar and speed-up tables; marked "v4:" below. Older versions are kept in this folder
// as history and are not loaded. "v3:" marks what changed from v2; see reports/balance_sim.md for why.
//
// Each table says where its numbers came from:
//   "bible ..."  = copied from docs/BUILD_BIBLE_V9.md (the bible calls these candidates)
//   "STAND-IN"   = the bible gives no number, so this is a made-up starting value. Aaron has not
//                  seen or approved these.
(globalThis.PE = globalThis.PE || {}).Data = globalThis.PE.Data || {};
globalThis.PE.Data.balance = {
  tableVersion: 4,
  status: 'provisional',

  facilities: {
    source: 'bible section 3',
    rows: [
      // Job 47 (Aaron, 27 Nov): a small room holds 4 setups, +2 per room upgrade, so the garage and the warehouse go to 8
      // (were 3 and 6). The rooms in data/room_spots.js hold 4 / 6 / 8.
      { id: 'F01', name: 'Garage Grow Den', mode: 'Grow', stations: 8, playerLevel: 1 },
      { id: 'F02', name: 'Backstreet Warehouse', mode: 'Grow', stations: 8, playerLevel: 3 },
      { id: 'F03', name: 'Hippie Greenhouse', mode: 'Grow', stations: 9, playerLevel: 8 },
      { id: 'F04', name: 'Corner Dispensary', mode: 'Retail', stations: 6, playerLevel: 12 },
      { id: 'F05', name: 'Processing Factory', mode: 'Factory', stations: 5, playerLevel: 17 },
      { id: 'F06', name: 'Research Lab', mode: 'Research', stations: 0, playerLevel: 22 },
      { id: 'F07', name: 'Commercial Grow Farm', mode: 'Grow', stations: 12, playerLevel: 28 },
      { id: 'F08', name: 'Downtown Dispensary', mode: 'Retail', stations: 8, playerLevel: 34 },
      { id: 'F09', name: 'Distribution Depot', mode: 'Logistics', stations: 6, playerLevel: 40 },
      { id: 'F10', name: 'Industrial Grow Complex', mode: 'Grow', stations: 12, playerLevel: 46 },
      { id: 'F11', name: 'Psychedelic Mega Farm', mode: 'Grow', stations: 15, playerLevel: 53 },
      { id: 'F12', name: 'Empire Headquarters', mode: 'Prestige', stations: 0, playerLevel: 60 },
    ],
    renovationAtLocalProgress: [0.25, 0.6, 1],
  },

  hydro: {
    source: 'bible section 4',
    potSlotsByCapacityLevel: [2, 3, 4, 5, 6, 7],
    lightTimeMultiplier: [1, 0.91, 0.83, 0.76, 0.7, 0.65],
    sprinklerMaintenanceInterval: [1, 1.25, 1.5, 1.8, 2.15, 2.5],
    potQualityBonus: [0, 6, 12, 19, 27, 36],
    // upgrade cost = round(base * modelGrowth^(model-1) * branchFactor * levelGrowth^(nextLevel-2))
    upgradeCost: {
      base: 75,
      modelGrowth: 14,
      levelGrowth: 1.8,
      branchFactor: { lights: 1, sprinkler: 0.8, pots: 1.2, computer: 1.3, capacity: 1.5 },
    },
    // main model cost = round(base * growth^(model-1))
    mainModelCost: { base: 12000, growth: 25 },
    mainModelGate: { branchesAtMaxLevel: 4, ofBranches: 5, maxLevel: 6 },
  },

  growing: {
    source: 'bible section 6',
    minCycleSeconds: 15,
    offlineCapHours: { base: 8, upgraded: 12 },
  },

  quality: {
    source: 'bible section 5',
    grades: [
      { id: 'standard', name: 'Standard', valueMultiplier: 1 },
      { id: 'fine', name: 'Fine', valueMultiplier: 1.5 },
      { id: 'premium', name: 'Premium', valueMultiplier: 2.2 },
      { id: 'top_shelf', name: 'Top Shelf', valueMultiplier: 3.5 },
      { id: 'exotic', name: 'Exotic', valueMultiplier: 5 },
    ],
  },

  mastery: {
    source: 'bible section 5',
    maxLevel: 50,
    rewardLevels: [10, 20, 30, 40, 50],
    avatarUnlockLevel: 10,
  },

  shopAud: {
    source: 'bible section 11 (proposed prices, not confirmed store tiers)',
    starterBundle: 2.99,
    noAds: 5.99,
    gemsSmall: 1.99,
    gemsMedium: 7.99,
    gemsLarge: 14.99,
    gemsMega: 29.99,
    eventPass: 6.99,
    facilityTheme: 3.99,
    // Job 38 (money pass): stand-in prices, to be set to Google Play price tiers. Gem packs: more gems a dollar each step up.
    gemsTiny: 0.99,
    gemsHuge: 49.99,
    doubleCash: 9.99,
    starterOffer: 4.99,
    piggyBank: 4.99,
    seasonPass: 2.99,
    eventPack: 3.99,
  },

  rewardedAdLimitsPerDay: {
    source: 'bible section 11',
    doubleOfflineClaim: 2,
    extraWheelSpins: 2,
    deliverySpeedUp: 1,
    harvestQualityReward: 1,
    // Job 38: the income boost (3 a day), and doubling a chest or a level-up reward (1 a day each).
    incomeBoost: 3,
    doubleChest: 1,
    doubleLevelUp: 1,
    total: 11,
  },

  // Job 38: the money pass (js/logic/money_pass.js). STAND-IN numbers, checked by tools/balance_sim.js and the first-hour sim.
  moneyPass: {
    source: 'STAND-IN, job 38 (docs/MONETISATION-REVIEW-18NOV.md)',
    // x2 cash from harvests and business sales while it runs. A rewarded ad adds adMinutes, stacked up to capMinutes.
    // Double Cash (bought once) makes every free boost longer and the cap bigger (never a permanent multiplier).
    // A tick more than liveGapSeconds after the last is catch-up (the game was closed or asleep): no boost on it.
    boost: { mult: 2, adMinutes: 20, capMinutes: 60, doubleCashAdMinutes: 40, doubleCashCapMinutes: 120, gemsPer30: 25, liveGapSeconds: 10 },
    offlineExtra: { gems: 30, hours: 4, maxHours: 8 },
    instantSell: { gems: 8, trayHarvests: 20, valuePerCrop: 1 },
    offers: {
      starterAfterMinutes: 60, starterHours: 48,
      quietSessions: 3,          // never in the first 3 sessions
      perWeek: 5,                // and at most 5 pop-ups a week, 1 a session
      freeGift: { gems: 3, cashHarvests: 4 },
    },
    piggy: { cap: 600, minToSmash: 100, gemsPer: { building: 12, upgrade: 3 } },
    deals: {
      pool: [
        { id: 'deal_boost', name: 'Income boost, 30 minutes', currency: 'rainbowGems', cost: 15, grants: { boostMinutes: 30 } },
        { id: 'deal_tokens', name: '25 Collection Tokens', currency: 'rainbowGems', cost: 20, grants: { collectionTokens: 25 } },
        { id: 'deal_offline', name: '+4 hours on your next time away', currency: 'rainbowGems', cost: 18, grants: { offlineHours: 4 } },
        { id: 'deal_cash', name: "Cash, 40 harvests' worth", currency: 'rainbowGems', cost: 12, grants: { cashHarvests: 40 } },
        { id: 'deal_gems', name: '6 Rainbow Gems', currency: 'cash', costHarvests: 30, grants: { gems: 6 } },
        { id: 'deal_tickets', name: '60 Festival Tickets', currency: 'cash', costHarvests: 25, grants: { festivalTickets: 60 } },
      ],
    },
    // The weekly Event Hub stars: each step has a free reward and a paid one (cosmetics, gems and time only).
    season: {
      steps: [
        { stars: 3, free: { gems: 3 }, paid: { gems: 20, boostMinutes: 20 } },
        { stars: 8, free: { cashHarvests: 15 }, paid: { gems: 30, festivalTickets: 50 } },
        { stars: 15, free: { gems: 5 }, paid: { gems: 40, offlineHours: 4 } },
        { stars: 25, free: { festivalTickets: 40 }, paid: { gems: 60, title: 'Season Star' } },
        { stars: 40, free: { gems: 8 }, paid: { gems: 100, boostMinutes: 60 } },
      ],
    },
    // The subscription club: design only, switched off (data/shop.js switches.clubEnabled).
    club: { priceAudMonth: 4.99, dailyGems: 20, adRewardsWithoutAds: true, offlineExtraHours: 4, renews: 'every month until cancelled', cancel: 'Google Play: Payments and subscriptions, Subscriptions, Pot Empire Club, Cancel' },
  },

  // ---- The bible gives no numbers for these. Made-up starting values, see top of file. --------
  strainBaseByRarity: {
    source: 'STAND-IN, tuned by tools/balance_sim.js',
    // i = position of the strain inside its rarity (0-9). Later strains in a rarity are worth more.
    // price = salePrice * (1 + priceStep * i), time = growSeconds * (1 + growStep * i)
    // unlock level = unlockLevel + floor(i * levelStep), unlock cost = round(unlockCost * costGrowth^i)
    Common: { growSeconds: 60, growStep: 0.1, yieldPerPot: 1, salePrice: 10, priceStep: 0.12, harvestXp: 5, masteryXp: 5, unlockLevel: 1, levelStep: 0.5, unlockCost: 60, costGrowth: 1.5, qualityScore: 0 },
    Uncommon: { growSeconds: 120, growStep: 0.08, yieldPerPot: 1, salePrice: 34, priceStep: 0.12, harvestXp: 8, masteryXp: 5, unlockLevel: 6, levelStep: 0.6, unlockCost: 2500, costGrowth: 1.45, qualityScore: 2 },
    Rare: { growSeconds: 240, growStep: 0.08, yieldPerPot: 1, salePrice: 110, priceStep: 0.12, harvestXp: 12, masteryXp: 6, unlockLevel: 13, levelStep: 0.7, unlockCost: 60000, costGrowth: 1.45, qualityScore: 4 },
    Epic: { growSeconds: 420, growStep: 0.08, yieldPerPot: 1, salePrice: 340, priceStep: 0.12, harvestXp: 18, masteryXp: 7, unlockLevel: 22, levelStep: 0.8, unlockCost: 1500000, costGrowth: 1.45, qualityScore: 6 },
    Legendary: { growSeconds: 720, growStep: 0.08, yieldPerPot: 1, salePrice: 1000, priceStep: 0.12, harvestXp: 26, masteryXp: 8, unlockLevel: 33, levelStep: 0.9, unlockCost: 40000000, costGrowth: 1.45, qualityScore: 8 },
    Mythic: { growSeconds: 1200, growStep: 0.08, yieldPerPot: 1, salePrice: 3000, priceStep: 0.12, harvestXp: 36, masteryXp: 10, unlockLevel: 45, levelStep: 1, unlockCost: 1000000000, costGrowth: 1.45, qualityScore: 10 },
  },

  // Bible section 5: six viable strain roles. Each strain gets one, in a repeating order.
  strainRoles: {
    source: 'bible section 5 for the six roles, STAND-IN for the numbers',
    order: ['speed', 'yield', 'quality', 'contracts', 'factory', 'festivals'],
    speed: { growMult: 0.85, priceMult: 0.92, label: 'Fast grower' },
    yield: { growMult: 1.1, yieldMult: 1.25, label: 'Heavy yield' },
    quality: { qualityScore: 8, priceMult: 0.97, label: 'Quality-prone' },
    contracts: { contractCredit: 1, priceMult: 0.98, label: 'Contract favourite' },
    factory: { cropMult: 1.5, priceMult: 0.98, label: 'Factory feed' },
    festivals: { festivalMult: 1.5, priceMult: 0.98, label: 'Festival star' },
  },

  player: {
    source: 'STAND-IN, tuned by tools/balance_sim.js',
    // XP for the next level = previous * growth, with growth chosen by level band.
    // Levels above 60 use the last band forever: there is no final rank (bible section 2).
    xpFirstLevel: 47,        // v3: was 34 (first automation came at 19 minutes for the 5-minute player)
    xpBands: [{ upTo: 10, growth: 1.36 }, { upTo: 30, growth: 1.33 }, { upTo: 60, growth: 1.105 }, { upTo: 1e9, growth: 1.035 }],
    talentPointsPerLevel: 1,
    // Bible section 2: Rank 61+ milestone rewards at every 10/25/50/100 ranks. Biggest match wins.
    rankMilestones: [
      { every: 100, cashLevels: 40, gems: 25, researchTokens: 50 },
      { every: 50, cashLevels: 25, gems: 10, researchTokens: 25 },
      { every: 25, cashLevels: 15, gems: 5, researchTokens: 10 },
      { every: 10, cashLevels: 8, gems: 0, researchTokens: 5 },
    ],
    // Job 56 (Aaron, 12 Dec): the last ranks a keen daily player reaches in about a year (pacing bots: rank ~116 on day 365).
    titleRanks: [100, 105, 110, 115],
  },

  chests: {
    source: 'STAND-IN',
    cashBase: 40,
    cashLevelGrowth: 1.22,
    collectionTokensBase: 3,
    collectionTokensPerLevel: 0.5,
    milestoneCashMult: 3,
    milestoneTokenMult: 3,
    researchTokensFromLevel: 22,
    researchTokensPerChest: 2,
  },

  talents: {
    source: 'STAND-IN. The bible gives a talent point per level but no talent list.',
    rows: [
      { id: 'green_thumb', name: 'Green Thumb', effectKey: 'growSpeed', perRank: 0.01, maxRanks: 20, text: 'Plants grow faster' },
      { id: 'salesman', name: 'Smooth Talker', effectKey: 'saleBonus', perRank: 0.015, maxRanks: 20, text: 'Harvests sell for more' },
      { id: 'heavy_hands', name: 'Heavy Hands', effectKey: 'yieldBonus', perRank: 0.01, maxRanks: 20, text: 'Bigger yields' },
      { id: 'keen_eye', name: 'Keen Eye', effectKey: 'qualityScore', perRank: 1, maxRanks: 20, text: 'Better quality odds' },
      { id: 'night_owl', name: 'Night Owl', effectKey: 'offlineEfficiency', perRank: 0.01, maxRanks: 15, text: 'Automation earns more while away' },
      { id: 'tight_fist', name: 'Tight Fist', effectKey: 'upgradeDiscount', perRank: 0.005, maxRanks: 20, text: 'Hydro upgrades cost less' },
    ],
  },

  // A hydro model's own strength. The bible's formula has modelFactor; its value isn't given.
  hydroModels: {
    source: 'names from bible section 4, numbers STAND-IN tuned by tools/balance_sim.js',
    rows: [
      { model: 1, name: 'Groovy Green', timeFactor: 1, valueMult: 1, color: 0x8fd63a },
      { model: 2, name: 'Purple Haze', timeFactor: 0.94, valueMult: 3, color: 0x9a5be0 },
      { model: 3, name: 'Cosmic Blue', timeFactor: 0.88, valueMult: 9, color: 0x2fc6e8 },
      { model: 4, name: 'Sunset Gold', timeFactor: 0.82, valueMult: 27, color: 0xf2a02e },
      { model: 5, name: 'Rainbow Madness', timeFactor: 0.76, valueMult: 81, color: 0xff4fa3 },
    ],
    // Sprinkler level: how much automation earns while the game is closed.
    offlineEfficiency: [0.65, 0.7, 0.75, 0.8, 0.85, 0.9],   // v3: was 0.5-0.8. Short-session players live mostly offline
    // Computer level that opens each feature on that station ahead of the player-level ladder.
    computerFeatures: { harvestAll: 2, preset: 3, autoHarvest: 4, autoReplant: 5, queue: 6 },
    computerSpeed: [0, 0.01, 0.02, 0.03, 0.04, 0.05],
    queueLength: 3,
    // Pot levels also raise the sale value a little, as the bible says ("improve quality/value").
    potValueBonus: [0, 0.05, 0.1, 0.16, 0.23, 0.3],
  },

  maintenance: {
    source: 'STAND-IN. Bible: sprinklers reduce maintenance. No plant death, no chore wall.',
    baseIntervalSeconds: 1800,
    slowdown: 1.1,
  },

  // Watering and wilting (Aaron decided, job 10). Plants never die. All hours here are easy to tune.
  water: {
    source: 'Aaron decided the rules, 5 Nov 2026. The numbers are STAND-INS.',
    // The meter runs down over maintenance.baseIntervalSeconds x the sprinkler's multiplier. Then it's dry.
    dropEverySeconds: 3600,       // once dry, a plant loses one quality grade per this long
    boostShare: 0.25,             // watering a thirsty station takes this share off what's left of its plants' growing
    boostBelowMeter: 0.5,         // only when the meter's under this, so tapping over and over does nothing
    wiltStartHours: 24,           // a ripe plant with no water or harvest for this long starts to wilt
    wiltFullHours: 72,            // and it's as low as it goes after this long
    // A plant that has lost more grades than it had is worth this much of a Standard: 1 step past, then all the way down.
    veryLowValue: [0.6, 0.25],
    autoFromSprinkler: 3,         // sprinkler level that waters by itself while you play.
    // While you're away, an automatic sprinkler only keeps watering for this many hours, by sprinkler level. After that
    // the station is dry and its plants can wilt, until you water or harvest them.
    awayHoursBySprinkler: [0, 0, 2, 6, 12, 24],
    // Job 18: each station has a water pump with a see-through tank. It fills by itself over one watering interval (the
    // same time the meter takes to run dry), a tap on the pump adds pumpTap of a tank, and once it's full the player taps
    // "Spray!" to water at once. Nobody tapping? The sprinklers go off by themselves autoSpraySeconds after it's full,
    // while you're playing. Only a spray you set off yourself gives a thirsty station its growth boost.
    pumpTap: 0.15,
    autoSpraySeconds: 6,
  },

  qualityOdds: {
    source: 'STAND-IN for the odds. Limits keep Exotic rare at any bonus (bible: capped).',
    // Weight of each grade at quality score 0, in grade order.
    base: [78, 16, 4.6, 1.2, 0.2],
    // Each grade's weight grows with score: weight * e^(gradeIndex * score / scale)
    scale: 90,
    // Hard limits on the final chance of each grade, whatever the bonuses.
    min: [0.08, 0.05, 0.01, 0.002, 0.0005],
    max: [0.9, 0.55, 0.4, 0.25, 0.12],
    maxScore: 200,
  },

  masteryTable: {
    source: 'STAND-IN for XP and rewards. Bible: permanent L1-50, rewards at L10/20/30/40/50.',
    xpFirstLevel: 30,
    growth: 1.2,             // job 43: was 1.16 (a 15-minute-a-day player mastered all 60 strains by day 58)
    rewards: {
      10: { text: 'Profile avatar unlocked, +2% sale value', saleBonus: 0.02, avatar: true },
      20: { text: '+3% grow speed', growSpeed: 0.03 },
      30: { text: '+6 quality score', qualityScore: 6 },
      40: { text: '+6% yield', yieldBonus: 0.06 },
      50: { text: '+8% sale value and a profile title', saleBonus: 0.08, title: true },
    },
  },

  facilityEconomy: {
    source: 'STAND-IN, tuned by tools/balance_sim.js. Bible: slots at even local milestones, R1/R2/R3 at 25/60/100%.',
    rows: {
      // Job 47: the garage and warehouse hold 8 benches now. Their slots open at set amounts of local XP (stationXp, one per
      // slot after the starting ones): the first ones exactly when they used to, the new ones spread over the first three
      // weeks, so the extra benches don't rush the first month (checked with tools/balance_sim.js).
      F01: { startStations: 2, cost: 0, valueMult: 1, upgradeScale: 1, stationCostBase: 150, localTarget: 60, stationXp: [30, 30000, 90000, 160000, 230000, 300000] },
      F02: { startStations: 1, cost: 300, valueMult: 1.4, upgradeScale: 1.4, stationCostBase: 800, localTarget: 240, stationXp: [40, 80, 120, 160, 200, 150000, 300000] },
      F03: { startStations: 1, cost: 6000, valueMult: 2, upgradeScale: 2, stationCostBase: 5000, localTarget: 700 },
      F04: { startStations: 2, cost: 40000, valueMult: 1, upgradeScale: 1, stationCostBase: 15000, localTarget: 300 },
      F05: { startStations: 1, cost: 250000, valueMult: 1, upgradeScale: 1, stationCostBase: 120000, localTarget: 300 },
      F06: { startStations: 0, cost: 2000000, valueMult: 1, upgradeScale: 1, stationCostBase: 0, localTarget: 100 },
      F07: { startStations: 1, cost: 25000000, valueMult: 3, upgradeScale: 3, stationCostBase: 8000000, localTarget: 2500 },
      F08: { startStations: 2, cost: 250000000, valueMult: 1.5, upgradeScale: 1.5, stationCostBase: 50000000, localTarget: 600 },
      F09: { startStations: 1, cost: 2500000000, valueMult: 1, upgradeScale: 1, stationCostBase: 800000000, localTarget: 300 },
      F10: { startStations: 1, cost: 30000000000, valueMult: 4.5, upgradeScale: 4.5, stationCostBase: 8000000000, localTarget: 5000 },
      F11: { startStations: 1, cost: 500000000000, valueMult: 7, upgradeScale: 7, stationCostBase: 120000000000, localTarget: 8000 },
      F12: { startStations: 0, cost: 2000000000000, valueMult: 1, upgradeScale: 1, stationCostBase: 0, localTarget: 100 },
    },
    stationCostGrowth: 1.7,
    // Cost of renovation R1/R2/R3 = stationCostBase * these; each adds this much local sale value.
    renovationCostMult: [1.5, 4, 10],
    renovationValueBonus: [0.05, 0.1, 0.15],
    localXpPerHarvest: 1,
    localXpPerUpgrade: 3,
    // Job 58b: the Research Lab and Empire HQ had no way to earn progress, so they could never be renovated. The lab
    // earns localXpPerUpgrade for each research rank or refinement bought; HQ earns this much for each prestige while
    // it is owned (25 = renovation 1 after one prestige, 2 after three, 3 after four).
    localXpPerPrestige: 25,
    // Their renovations cost this share of the building's price x renovationCostMult (they have no station price).
    renovationShareOfPrice: 0.01,
    // v3: endless grow-room expansions after R3: +valueBonus local value each,
    // cost = stationCostBase * renovationCostMult[2] * costMult * costGrowth^n.
    expansion: { valueBonus: 0.04, costMult: 2, costGrowth: 1.09 },
  },

  // Job 53: outdoor grow fields (js/logic/fields.js). Aaron: "squares of dirt to plant in, no hydro, water you can
  // upgrade to a better sprinkler, more plots. Same seeds, grows slower and not as good quality, but you can plant more."
  // The numbers are STAND-INS, checked by tests/fields.test.js (a full field never out-earns a grow room of the same
  // cost) and tools/long_game_sim.js (finishing everything still takes over a year).
  fields: {
    source: 'Aaron, 2 Dec 2026 (job 53). Numbers are STAND-INS.',
    // One field per district, on one of the district's spare clearings (lot: its place in the layout's spareLots).
    // cost: about two of the district's grow stations. valueMult: an extra for that field's plants (1 = none).
    rows: [
      { id: 'FLD-1', name: 'Sunny Patch', district: 'D1', lot: 3, level: 5, cost: 2000, valueMult: 1 },
      { id: 'FLD-2', name: 'Market Allotment', district: 'D2', lot: 2, level: 15, cost: 60000, valueMult: 1 },
      { id: 'FLD-3', name: 'Park Meadow', district: 'D3', lot: 4, level: 30, cost: 30000000, valueMult: 1 },
      { id: 'FLD-4', name: 'Heights Farm', district: 'D4', lot: 1, level: 48, cost: 30000000000, valueMult: 1 },
    ],
    startSize: 3,                       // 3 x 3 plots to start; each upgrade adds a row and a column, up to 6 x 6
    sizeCostMult: [3, 9, 27],           // the upgrade to 4 x 4, 5 x 5 and 6 x 6 costs the field's price times these
    sprinklerCostMult: [1, 2.5, 6, 15, 40],   // sprinkler levels 1 to 5, times the field's price
    sprinklerAwayHours: [1, 3, 6, 12, 24],    // how long each sprinkler level keeps watering after you leave
    growMult: 2,                        // grows twice as slowly as the same strain indoors
    valueMult: 0.7,                     // and a plant sells for a bit less (times your best grow station's model and building)
    qualityScore: -15,                  // a lower quality roll than indoors...
    maxGrade: 2,                        // ...and never above Premium (the top two grades, Top Shelf and Exotic, are indoor only)
    waterSeconds: 1800,                 // a watered plot stays wet this long (the same as a station's meter indoors)
    xpShare: 0.5,                       // a field plant gives half the player XP and mastery of an indoor harvest
  },

  districts: {
    source: 'STAND-IN. The bible has districts for relics and prestige but does not list them.',
    rows: [
      { id: 'D1', name: 'Old Town', facilities: ['F01', 'F02', 'F03'] },
      { id: 'D2', name: 'Market Quarter', facilities: ['F04', 'F05', 'F06'] },
      { id: 'D3', name: 'Commerce Park', facilities: ['F07', 'F08', 'F09'] },
      { id: 'D4', name: 'Empire Heights', facilities: ['F10', 'F11', 'F12'] },
    ],
  },

  businessEconomy: {
    source: 'STAND-IN, tuned by tools/balance_sim.js. Bible section 8 gives the loops, not the numbers.',
    cropShare: 0.35,            // share of a harvest's sale value that also becomes crop stock
    shelfDrainPerMinute: 0.05,  // share of a shelf's stock sold each minute at normal demand
    speedPerLevel: 0.2,
    valuePerLevel: 0.12,
    retailMarkup: 1.5,
    demandWindowHours: 6,
    demandMin: 0.8,
    demandMax: 1.3,
    reputationToDemand: 0.01,
    reputationToValue: 0.002,   // in grow rooms, factories and depots reputation adds to value instead
    lowStockValue: 2,
    offlineRetailScale: 0.3,
    capacityOfflinePerLevel: 0.08,
    maxUpgradeLevel: 20,          // v3: was 10. Levels 11-20 are the "deeper upgrades"
    deepUpgradeFromLevel: 10,     // v3: shelf/line levels past this one need Empire Rank deepUpgradeRank
    deepUpgradeRank: 61,
    upgradeGrowth: 1.6,
    upgradeFactor: { speed: 0.5, capacity: 0.4, value: 0.7, batch: 0.6 },
    batchShare: 0.25,           // share of crop stock one batch takes
    batchSharePerLevel: 0.05,
    factoryBoostSpeed: 0.2,
    productCostBase: 40000,
    productCostGrowth: 1.28,
    contractShare: 0.2,
    contractCreditCap: 100,
    creditPerHarvest: 0.2,
    creditToPayout: 0.002,
    offerCount: 4,
    rerollsPerDay: 3,
    reliableBonus: 0.5,
    recentContractSeconds: 1800,
    contractTypes: [
      { id: 'local', name: 'Local drop', seconds: 600, mult: 1.7 },
      { id: 'city', name: 'City run', seconds: 1800, mult: 2.1 },
      { id: 'regional', name: 'Regional haul', seconds: 3600, mult: 2.6 },
      { id: 'overnight', name: 'Overnight freight', seconds: 21600, mult: 3.6 },
      { id: 'express', name: 'Advanced express', seconds: 900, mult: 2.6, advanced: true },
      { id: 'national', name: 'Advanced national', seconds: 43200, mult: 5, advanced: true },
    ],
  },

  research: {
    source: 'Bible section 8: six branches, six ranks, 36 nodes. Numbers STAND-IN.',
    ranks: 6,
    tokenBase: 3,
    tokenGrowth: 1.6,
    cashBase: 1000000,
    cashGrowth: 12,
    maxDiscount: 0.5,
    // v3: endless refinements after rank 6. Each adds shareOfRank of one rank's effect, still capped.
    refine: { shareOfRank: 0.25, tokenBase: 20, tokenGrowth: 1.05, cashMult: 1, cashGrowth: 1.35 },
    boosterDiscount: 0.1,
    branches: [
      { id: 'Grow', effectKey: 'growSpeed', perRank: 0.05, text: 'Grow speed. Rank 3 raises the away cap to 12 hours.', flags: { offlineCap: 3 } },
      { id: 'Quality', effectKey: 'qualityScore', perRank: 5, text: 'Quality score on all harvests.' },
      { id: 'Retail', effectKey: 'retailDemand', perRank: 0.1, text: 'Customer demand in all shops.' },
      { id: 'Factory', effectKey: 'factorySpeed', perRank: 0.1, text: 'Factory speed. Rank 3 makes lines restart by themselves.', flags: { factoryAuto: 3 } },
      { id: 'Logistics', effectKey: 'deliveryPayout', perRank: 0.08, text: 'Delivery pay. Rank 3 opens auto-dispatch.', flags: { deliveryAuto: 3 } },
      { id: 'Events', effectKey: 'festivalPoints', perRank: 0.1, text: 'Festival points.' },
    ],
  },

  collectionRules: {
    source: 'Bible section 7 for the slot counts, STAND-IN for the rest.',
    stationManagerSlots: 1,
    businessManagerSlots: 1,
    managerLevelBonus: 0.1,
    managerMaxLevel: 5,
    fragmentsPerLevel: 3,
    // Job 43: Collection Tokens can buy another copy of a manager you own (counts as a duplicate, so it moves the card
    // towards its next level and gives back the usual duplicate tokens). Price = the card's token price x this.
    managerCopyPriceMult: 0.35,
    relicsPerDistrict: 3,
    stickersPerBusiness: 2,
    loadoutSlots: 3,
    chestCategories: ['managers', 'relics', 'stickers', 'vehicles', 'packaging', 'decorations'],
  },

  meta: {
    source: 'Counts from bible sections 8, 9 (6 themes, 7 days, 20 tiers, 3 daily, 5 weekly, 36 achievements, 12 rivals). All numbers STAND-IN.',
    inboxDays: 7,
    dailyCount: 3,
    weeklyCount: 5,
    dailyReward: { researchTokens: 1, cashHarvests: 5 },
    weeklyReward: { researchTokens: 4, collectionTokens: 10, cashHarvests: 40 },
    dailyTasks: [
      { id: 'd_harvest', metric: 'harvests', target: 15, text: 'Harvest 15 plants' },
      { id: 'd_harvest_big', metric: 'harvests', target: 40, text: 'Harvest 40 plants' },
      { id: 'd_premium', metric: 'premiumHarvests', target: 2, text: 'Harvest 2 Premium or better' },
      { id: 'd_upgrade', metric: 'hydroUpgrades', target: 2, text: 'Buy 2 hydro upgrades' },
      { id: 'd_batch', metric: 'batches', target: 2, text: 'Claim 2 factory batches', needs: 'F05' },
      { id: 'd_deliver', metric: 'deliveries', target: 1, text: 'Finish a delivery', needs: 'F09' },
    ],
    weeklyTasks: [
      { id: 'w_harvest', metric: 'harvests', target: 200, text: 'Harvest 200 plants' },
      { id: 'w_harvest_big', metric: 'harvests', target: 800, text: 'Harvest 800 plants' },
      { id: 'w_premium', metric: 'premiumHarvests', target: 20, text: 'Harvest 20 Premium or better' },
      { id: 'w_upgrade', metric: 'hydroUpgrades', target: 12, text: 'Buy 12 hydro upgrades' },
      { id: 'w_tasks', metric: 'tasksClaimed', target: 6, text: 'Claim 6 tasks' },
      { id: 'w_batch', metric: 'batches', target: 10, text: 'Claim 10 factory batches', needs: 'F05' },
      { id: 'w_deliver', metric: 'deliveries', target: 5, text: 'Finish 5 deliveries', needs: 'F09' },
      { id: 'w_vip', metric: 'vipDone', target: 2, text: 'Finish 2 VIP orders', needs: 'F04' },
    ],
    wheel: [
      { chance: 0.45, cashHarvests: 10 },
      { chance: 0.25, collectionTokens: 5 },
      { chance: 0.15, cashHarvests: 30 },
      { chance: 0.1, researchTokens: 1 },
      { chance: 0.05, gems: 2 },
    ],
    achievementTokens: 2,
    achievementGems: 5,
    achievements: [
      { id: 'harvester', name: 'Harvester', metric: 'harvests', tiers: [50, 500, 5000, 50000, 500000, 5000000] },
      { id: 'mogul', name: 'Mogul', metric: 'lifetimeCash', tiers: [1e4, 1e6, 1e8, 1e10, 1e12, 1e14] },
      { id: 'botanist', name: 'Botanist', metric: 'masteryTotal', tiers: [10, 50, 150, 400, 1000, 2000] },
      { id: 'builder', name: 'Builder', metric: 'hydroUpgrades', tiers: [10, 50, 150, 400, 1000, 2500] },
      { id: 'trader', name: 'Trader', metric: 'businessJobs', tiers: [5, 25, 100, 300, 1000, 3000] },
      { id: 'collector', name: 'Collector', metric: 'items', tiers: [5, 20, 60, 120, 200, 318] },
    ],
    rivalCashHarvests: 50,
    rivalTokens: 2,
    rivalChallenges: [
      { metric: 'harvests', target: 100, text: 'Harvest 100 plants' },
      { metric: 'level', target: 8, text: 'Reach level 8' },
      { metric: 'strains', target: 10, text: 'Unlock 10 strains' },
      { metric: 'facilities', target: 4, text: 'Own 4 facilities' },
      { metric: 'lifetimeCash', target: 10000000, text: 'Earn $10M in total' },
      { metric: 'items', target: 15, text: 'Collect 15 items' },
      { metric: 'facilities', target: 7, text: 'Own 7 facilities' },
      { metric: 'masteryTotal', target: 200, text: 'Reach 200 total mastery levels' },
      { metric: 'prestiges', target: 3, text: 'Complete 3 regional prestiges' },
      { metric: 'businessJobs', target: 300, text: 'Finish 300 batches and deliveries' },
      { metric: 'lifetimeCash', target: 1e13, text: 'Earn $10T in total' },
      { metric: 'facilities', target: 12, text: 'Own all 12 facilities' },
    ],
    festival: {
      themes: ['Rainbow Roadtrip', 'Cosmic Carnival', 'Neon Night Market', 'Peace & Petals', 'Disco Harvest', 'Galaxy Groove'],
      lengthDays: 7,
      startDay: 1,            // big job 3: one event each calendar month, from this day, for lengthDays
      tiers: 20,
      tierBase: 40,
      tierPower: 2,
      ticketsPerTier: 2,
      cashHarvestsPerTier: 10,
    },
    prestige: {
      unlockLevel: 33,          // job 13B: was 29 (the 45-minute player prestiged on day 1.4; Aaron wants day 3)
      thresholds: { D1: 2000000, D2: 100000000, D3: 10000000000, D4: 1000000000000 },
      repeatGrowth: 6,        // v3: each earlier prestige of the same district multiplies its threshold by this
      bonusPerShare: 0.02,
      cap: 25,
      boosterBonus: 0.15,
      hqBonus: 0.25,
    },
    vip: {
      maxOffers: 3,
      hours: 6,
      skuChance: 0.35,
      skuShare: 0.2,
      skuMult: 2.4,
      harvestsMin: 3,
      harvestsSpread: 6,
      harvestMult: 1.5,
      tokens: 3,
      refillHours: 2,         // job 58: a finished or cancelled order's seat stays empty this long (it used to refill at once)
    },
  },

  // Big job 2, Stage 1. The bible: occasional, short, skippable; never constant chatter.
  helpers: {
    source: 'STAND-IN. Bible sections 1, 9: helpers speak only at meaningful moments.',
    cooldownMinutes: 6,      // after a line, nothing more for this long (first-time events excepted)
    repeatChance: 0.35,      // after the first time, the chance an event gets a line at all
    idleReturnHours: 2,      // "welcome back" lines only after being away this long
    showSeconds: 9,          // a line closes by itself after this long; one tap closes it sooner
    secondFaceMinChars: 60,  // lines at least this long change expression partway through
    secondFaceAtShare: 0.4,  // how far through the time on screen that change happens
    blinkEverySeconds: 2.6,  // how often a blink/idle frame is swapped in
    blinkHoldMs: 170,        // how long that frame stays before going back
    celebrateHelperSize: 124, // how wide the cheering helper is on a banner, in screen points
  },
  celebrations: {
    source: 'STAND-IN. Bible section 10A: short and skippable, reduced-motion option.',
    rankEvery: 10,
    majorRanks: [25, 60, 100, 250, 500, 1000],
    seconds: 2.4,
    reducedMotionSeconds: 1.6,
    maxWaiting: 3,
  },
  profile: {
    source: 'Bible section 10A for the six slots, STAND-IN for the rest',
    hallSlots: 6,
    hallOfFameLevel: 4,      // "a simple early feature gate"
    nameMaxLength: 20,
  },

  // v4: the daily login calendar. Add a row to calendars for a seasonal one, and point "active" at it.
  // Rewards use the same words as tasks: cashHarvests (typical harvests of cash), collectionTokens,
  // researchTokens, festivalTickets, gems, title, plus chest (how many cards), manager (at least this
  // rarity) and decoration. Every 7th day is a bigger prize, and day 28 is the best.
  calendar: {
    source: 'STAND-IN. Job 5 card, Stage 6. Rewards made up by Claude Code.',
    active: 'standard',
    // Job 25: every 7th day in a row (one missed day forgiven a week) pays this as well.
    streak: { every: 7, reward: { gems: 2, cashHarvests: 5 } },
    calendars: {
      standard: {
        name: 'Grower\'s Calendar',
        days: [
          { cashHarvests: 5 },
          { collectionTokens: 5 },
          { researchTokens: 1 },
          { festivalTickets: 5 },
          { chest: 2 },
          { gems: 2 },
          { manager: 'Common', cashHarvests: 10 },   // day 7
          { cashHarvests: 8 },
          { collectionTokens: 8 },
          { researchTokens: 2 },
          { festivalTickets: 8 },
          { chest: 2 },
          { gems: 3 },
          { decoration: true, cashHarvests: 15 },   // day 14
          { cashHarvests: 10 },
          { collectionTokens: 10 },
          { researchTokens: 2 },
          { festivalTickets: 10 },
          { chest: 3 },
          { gems: 3 },
          { manager: 'Uncommon', gems: 5 },   // day 21
          { cashHarvests: 13 },
          { collectionTokens: 13 },
          { researchTokens: 3 },
          { festivalTickets: 13 },
          { chest: 3 },
          { gems: 5 },
          { manager: 'Rare', gems: 10, collectionTokens: 30, title: 'Calendar Keeper' },   // day 28
        ],
      },
    },
  },

  // v4: recipes. Storage never throws anything away: a full store only makes finished batches wait.
  factoryStore: {
    source: 'STAND-IN. Job 5 card: if a store is full, production waits and shows why.',
    minValue: 2000000,       // every product's store holds at least this much value
    typicalHarvests: 5000,   // and grows with the game: this many typical harvests of value
  },
  speedUp: {
    source: 'STAND-IN. Job 5 card: optional Rainbow Gems speed-up, never needed.',
    secondsPerGem: 900,      // one gem per this much time left, rounded up
  },

  // v4: the Empire map's free gift. Occasional, capped, never an ad.
  map: {
    source: 'STAND-IN. Job 5 card: free little-reward ticker, occasional, capped per day.',
    gift: {
      perDay: 5,             // the most that can be claimed in one day
      minMinutes: 8,         // shortest wait before the next one
      maxMinutes: 25,        // longest wait
      firstMinMinutes: 4,    // job 24: the first gift of a new game comes sooner (the first-hour "wow": Terpz's balloon)
      firstMaxMinutes: 10,
      missedMinutes: 6,      // if one flies past untapped, the next comes this soon (nothing is lost)
      flySeconds: 28,        // how long it stays on screen
      prizes: [
        { chance: 0.7, cashHarvests: 3 },
        { chance: 0.2, collectionTokens: 2 },
        { chance: 0.1, researchTokens: 1 },
      ],
    },
  },

  offline: {
    source: 'bible section 6 for the cap, STAND-IN for the rest',
    minAwaySeconds: 60,          // shorter gaps are treated as normal play
    xpShare: 1,                  // v3: was 0.25. Share of normal XP earned while away (helps short-session players reach Rank 60 in 4-6 weeks)
  },

  effectCaps: {
    source: 'STAND-IN. Bible: cap stacking, never apply a modifier twice.',
    growSpeed: 2, yieldBonus: 2, saleBonus: 4, qualityScore: 80, masteryXp: 2, extraHarvestChance: 0.3,
    offlineEfficiency: 0.2, maintenanceInterval: 1.5, upgradeDiscount: 0.4,
  },
};
