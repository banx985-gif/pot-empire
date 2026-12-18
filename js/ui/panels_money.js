// Job 38: the money pass on screen (rules: js/logic/money_pass.js). Test mode only: the pretend store and the pretend ad.
//   the Shop's front page with tabs: Offers, Gems, Boosts, Cosmetics, Free (Restore purchases on every tab)
//   the income boost: a chip under the top bar while it runs (or while a free one is waiting), and its own sheet
//   the piggy bank: its own sheet, from the map's side column and the Shop
//   pop-up offers: at most one a session, never in the first 3 sessions or while something's going on, always a free Close
//   a level-up chest's cash doubled by an optional ad; skip a plant's wait for gems; the season pass on the Event Hub
(function (PE) {
  const { esc, money, icon, duration } = PE.Dom;
  const { Money } = PE;
  const g = () => PE.App.g;
  const Store = () => PE.Store;
  const toast = (t) => PE.Dom.toast(t);
  const aud = (id) => `A$${g().purchases.priceAud(id).toFixed(2)}`;
  const mmss = (ms) => { const s = Math.ceil(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s % 60).padStart(2, '0')}`; };
  const buyBtn = (id, label) => {
    const P = g().purchases, pay = Store().paymentsOn();
    if (P.owns(id)) return '<span class="tag go">Owned</span>';
    if (id === 'season_pass' && g().season.paid()) return '<span class="tag go">Yours this week</span>';   // job 58: not twice a week
    return `<button class="btn small ${pay ? 'buy' : 'cant'}" data-act="buy:${id}" ${pay ? '' : 'aria-disabled="true"'}>${esc(label || aud(id))}</button>`;
  };
  const product = (id, extra = '') => {
    const p = g().purchases.product(id);
    return `<div class="item shop-row" data-product="${id}"><div class="grow"><b>${esc(p.name)}</b><small>${esc(p.text)}</small>${extra}</div>${buyBtn(id)}</div>`;
  };
  const gemCost = (n) => `${icon('CUR-02', 18)} ${n}`;

  // ---- The Shop ---------------------------------------------------------------------------------------------------------
  const TABS = [['offers', 'Offers'], ['gems', 'Gems'], ['boosts', 'Boosts'], ['cosmetics', 'Cosmetics'], ['free', 'Free']];
  const old = PE.Panels.shop;
  const itemRow = (it) => {
    const game = g(), P = game.purchases;
    const owned = !it.repeat && P.itemOwned(it.id);
    const cur = icon(it.currency === 'rainbowGems' ? 'CUR-02' : 'CUR-06', 18);
    return `<div class="item"><div class="grow"><b>${esc(it.name)}</b></div>${owned ? '<span class="tag go">Owned</span>' : `<button class="btn small ${game.canAfford(it.currency, it.cost) ? 'buy' : 'cant'}" data-act="item:${it.id}">${cur} ${it.cost}</button>`}</div>`;
  };
  // Job 58: a plain end date at the buy button.
  function seasonEnds() { const ms = g().season.endsMs(); return ms ? `Ends ${new Date(ms - 1000).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })} at midnight.` : ''; }
  function offersTab() {
    const game = g(), O = game.offers;
    const out = [];
    // The best offer first: the starter offer while it's open, then Double Cash.
    if (O.starterOpen()) out.push(product('starter_offer', `<small class="offer-timer">Ends in ${duration(O.starterLeftMs() / 1000)}</small>`).replace('class="item shop-row"', 'class="item shop-row best"'));
    if (!game.purchases.owns('double_cash')) out.push(product('double_cash'));
    out.push(piggyCard());
    out.push(product('season_pass', `<small>${game.season.paid() ? 'Yours this week: claim on the Event Hub.' : `This week's stars so far: ${game.season.stars()}.`} ${seasonEnds()}</small>`));
    if (!game.purchases.owns('event_pack')) out.push(product('event_pack'));
    if (!game.purchases.owns('starter_bundle')) out.push(product('starter_bundle'));
    out.push(product('no_ads'));
    if (game.club.enabled()) out.push(clubCard());
    return `<h4>Offers</h4>${out.join('')}`;
  }
  function piggyCard() {
    const P = g().piggy;
    const pct = Math.round((P.gems() / P.cap()) * 100);
    return `<div class="item shop-row piggy-row"><div class="grow"><b>${icon(P.full() ? 'PIGGY-02' : 'PIGGY-01', 26)} Piggy bank: ${P.gems()} / ${P.cap()} gems</b>
      <small>Fills as you buy buildings and upgrades. Smash it to take every gem inside.</small><div class="bar"><i style="width:${pct}%"></i></div></div>
      ${P.canSmash() ? buyBtn('piggy_bank', `Smash ${aud('piggy_bank')}`) : `<span class="tag">From ${PE.Data.balance.moneyPass.piggy.minToSmash}</span>`}</div>`;
  }
  function clubCard() {
    const C = g().club.design();
    return `<div class="item shop-row"><div class="grow"><b>Pot Empire Club</b><small>A$${C.priceAudMonth.toFixed(2)} a month, renews ${esc(C.renews)}. ${C.dailyGems} gems a day, ad rewards without ads, +${C.offlineExtraHours} hours away. Cancel any time: ${esc(C.cancel)}.</small></div></div>`;
  }
  function gemsTab() {
    const P = g().purchases;
    const packs = P.products().filter((p) => /^gems_/.test(p.id));
    const best = packs[packs.length - 1].id;
    return `<h4>Rainbow Gems</h4><p class="muted">Bigger packs give more gems for each dollar.</p>${packs.map((p) => {
      const per = (p.grants.gems / P.priceAud(p.id)).toFixed(0);
      // Job 36: the gems at the top land here, on the first pack.
      const anchor = p.id === packs[0].id ? ' id="gem-packs"' : '';
      return `<div class="item shop-row gem-pack" data-product="${p.id}"${anchor}><div class="grow"><b>${icon('CUR-02', 20)} ${Money.format(p.grants.gems)} gems</b><small>${per} gems per A$1${p.id === best ? ' · best value' : ''}</small></div>${buyBtn(p.id)}</div>`;
    }).join('')}`;
  }
  function boostsTab() {
    const game = g();
    const sinks = PE.Data.shop.gemItems.filter((it) => it.sink);
    const deals = game.deals.today();
    const tray = game.gemSinks.trayValue();
    const jobs = game.gemSinks.jobsCost();
    const extra = game.gemSinks.offlineExtraHours();
    const sinkRows = sinks.map((it) => {
      let note = '';
      if (it.grants.offlineGems) note = extra ? `<small>${extra} extra hours waiting for your next time away</small>` : '<small>Only your next time away. Your usual limit never changes.</small>';
      if (it.grants.instantSell) note = `<small>${tray >= 1 ? `Sells for ${money(tray)} now` : 'No crop stock to sell yet'}</small>`;
      if (it.grants.boostGems) note = `<small>${game.boost.active() ? `Running: ${mmss(game.boost.leftMs())} left` : 'Income x2 from harvests and sales'}</small>`;
      return `<div class="item"><div class="grow"><b>${esc(it.name)}</b>${note}</div><button class="btn small ${game.canAfford(it.currency, it.cost) ? 'buy' : 'cant'}" data-act="item:${it.id}">${gemCost(it.cost)}</button></div>`;
    }).join('');
    const jobRow = jobs ? `<div class="item"><div class="grow"><b>Finish every machine batch now</b></div><button class="btn small ${game.canAfford('rainbowGems', jobs) ? 'buy' : 'cant'}" data-act="finishJobs">${gemCost(jobs)}</button></div>` : '';
    const dealRows = deals.map((d) => `<div class="item deal-row" data-deal="${d.id}"><div class="grow"><b>${esc(d.name)}</b></div>${d.bought ? '<span class="tag go">Bought</span>' : `<button class="btn small ${game.canAfford(d.currency, d.price) ? 'buy' : 'cant'}" data-act="deal:${d.id}">${d.currency === 'cash' ? money(d.price) : gemCost(d.price)}</button>`}</div>`).join('');
    return `${boostCard()}<h4>Save time</h4>${sinkRows}${jobRow}
      <h4>Today's deals</h4><p class="muted">The same for everyone today. New ones in ${duration(game.deals.refreshMs() / 1000)}.</p>${dealRows}
      ${game.purchases.owns('double_cash') ? '' : product('double_cash')}`;
  }
  function boostCard() {
    const game = g(), B = game.boost;
    const on = B.active();
    const ad = Store().adButton('incomeBoost', `Watch an ad: income x${B.mult()} for ${Math.round(B.adMs() / 60000)} minutes`);
    return `<div class="boost-card ${on ? 'on' : ''}"><b>${icon('BOOST-01', 28)} Income x${B.mult()}</b>
      <small>${on ? `Running: ${mmss(B.leftMs())} left (up to ${Math.round(B.capMs() / 60000)} minutes stacked)` : 'Doubles cash from harvests and shop sales while you play. Not on time away.'}</small>
      ${ad || (Store().adsOn() ? `<small class="muted">${game.ads.left('incomeBoost') ? 'Full: it can\'t stack any higher right now.' : 'No more free boosts today.'}</small>` : '')}</div>`;
  }
  function cosmeticsTab(params) {
    const game = g(), P = game.purchases;
    const items = P.shopItems().filter((it) => !it.sink && !it.grants.finishDelivery).map(itemRow).join('');
    const ev = game.meta.currentEvent();
    const evShop = ev ? `<h4>${icon('GOL-03', 22)} ${esc(ev.name)} shop</h4><p class="muted">Only during this event, for Festival Tickets. Cosmetic.</p>${P.eventItems().map(itemRow).join('')}` : '';
    const themes = P.themes().map((t) => `<button class="chip ${P.theme().name === t.name ? 'on' : ''}" data-act="theme:${t.id}" ${t.owned ? '' : 'aria-disabled="true"'}>${t.owned ? '' : icon('SYS-06', 16)}${esc(t.name)}</button>`).join('');
    return `${evShop}<h4>Looks</h4>${product('event_pass')}${product('theme_neon')}${items}<h4>Room theme</h4><div class="chips">${themes}</div>`;
  }
  function freeTab() {
    const game = g(), O = game.offers;
    const G = PE.Data.balance.moneyPass.offers.freeGift;
    const gift = `<div class="item shop-row free-gift"><div class="grow"><b>${icon('RWD-04', 22)} Free daily gift</b><small>${G.gems} Rainbow Gems and a little cash, once a day. Miss a day and nothing is lost.</small></div>
      ${O.freeGiftReady() ? '<button class="btn small go" data-act="freeGift">Claim</button>' : '<span class="tag go">Claimed today</span>'}</div>`;
    const ads = Store().adsOn() ? `<h4>Optional ads</h4><p class="muted">Never needed. ${game.ads.usedToday()} of ${game.B.rewardedAdLimitsPerDay.total} used today.</p>
      ${Store().adButton('incomeBoost', `Income x${game.boost.mult()} for ${Math.round(game.boost.adMs() / 60000)} minutes`)}
      ${Store().adButton('harvestQualityReward', 'Next seed you plant is at least Premium')}
      ${Store().adButton('deliverySpeedUp', 'Finish the next delivery now')}` : '';
    return `<h4>Free</h4>${gift}${ads}`;
  }

  PE.Panels.shop = {
    title: 'Shop',
    live: true,
    render(params) {
      const game = g();
      const st = game.state.currencies;
      const tab = params.tab || (params.focus === 'gems' ? 'gems' : 'offers');
      const pay = Store().paymentsOn();
      const head = PE.Data.shop.switches.realPaymentsEnabled ? ''
        : pay ? '<p class="test-banner">TEST SHOP: pretend payments and ads. No real money.</p>'
          : '<p class="muted">Real purchases and ads are switched off in this build. Everything that helps you play can be earned for free.</p>';
      const dot = (id) => (id === 'free' && game.offers.freeGiftReady()) || (id === 'offers' && game.offers.starterOpen()) ? icon('STA-03', 14, 'tab-dot') : '';
      const tabs = `<div class="chips shop-tabs">${TABS.map(([id, label]) => `<button class="chip ${tab === id ? 'on' : ''}" data-act="tab:${id}">${label}${dot(id)}</button>`).join('')}</div>`;
      const body = tab === 'gems' ? gemsTab() : tab === 'boosts' ? boostsTab() : tab === 'cosmetics' ? cosmeticsTab(params) : tab === 'free' ? freeTab() : offersTab();
      return `${head}<p><b>${icon('CUR-02', 22)} ${Money.format(st.rainbowGems)} Rainbow Gems · ${icon('CUR-06', 22)} ${Money.format(st.festivalTickets)} Festival Tickets</b></p>
        ${tabs}<div class="shop-tab shop-${tab}">${body}</div>
        <button class="btn wide plain restore" data-act="restore">Restore purchases</button>`;
    },
    actions: {
      ...old.actions,
      tab(id) { PE.App.router.replace('shop', { tab: id }); },
      deal(id) { const r = g().deals.buy(id); if (r.ok) toast(r.text); else if (r.why === 'gems') PE.Dom.noGems(); else toast(r.why === 'cash' ? 'Not enough cash yet' : r.why === 'cap' ? 'That\'s as much as it can stack right now' : 'Already bought today'); PE.App.saveGame(); },
      finishJobs() { const r = g().gemSinks.finishJobs(); if (r.ok) toast('Every machine batch is done'); else if (r.why === 'gems') PE.Dom.noGems(); PE.App.saveGame(); },
      freeGift() { const r = g().offers.claimFreeGift(); if (r.ok) { toast(`Free gift: ${r.text}`); PE.Sound.play('gift'); } PE.App.saveGame(); },
      item(id) {
        const r = g().purchases.buyItem(id);
        if (r.ok) toast(r.text || 'Done'); else if (r.why === 'gems') PE.Dom.noGems(); else toast(r.why === 'tickets' ? 'Not enough Festival Tickets' : r.why === 'cap' ? 'That\'s as much as it can stack right now' : r.why === 'empty' ? 'No crop stock to sell yet' : 'Already owned');
        PE.App.saveGame();
      },
    },
  };

  // ---- The income boost: chip and sheet -----------------------------------------------------------------------------------
  PE.MoneyUI = {
    // Under the top bar: while a boost runs (its timer), or while a free one is waiting to be watched.
    chip() {
      const game = g();
      if (game.tutorial.active() || game.state.player.level < 3) return '';
      const B = game.boost;
      if (B.active()) return `<button class="boost-chip on" data-act="boost">${icon('BOOST-01', 20)}x${B.mult()} ${mmss(B.leftMs())}</button>`;
      if (Store().adsOn() && game.ads.canOffer('incomeBoost')) return `<button class="boost-chip" data-act="boost">${icon('BOOST-01', 20)}x${B.mult()} free</button>`;
      return '';
    },
  };
  PE.Hud.actions.boost = () => PE.App.openPanel('boost', {});
  PE.Panels.boost = {
    title: 'Income boost',
    sheet: true,
    live: true,
    render() {
      const game = g();
      const gem = PE.Data.shop.gemItems.find((x) => x.id === 'gem_boost');
      return `${boostCard()}
        <div class="item"><div class="grow"><b>30 minutes for gems</b><small>Stacks up to ${Math.round(game.boost.capMs() / 60000)} minutes.</small></div><button class="btn small ${game.canAfford('rainbowGems', gem.cost) ? 'buy' : 'cant'}" data-act="item:gem_boost">${gemCost(gem.cost)}</button></div>
        ${game.purchases.owns('double_cash') ? '<p class="muted">Double Cash: your free boosts last longer.</p>' : product('double_cash')}`;
    },
    actions: { ad(kind) { Store().watchAd(kind); }, item: (id) => PE.Panels.shop.actions.item(id), buy: (id) => Store().buy(id) },
  };

  // ---- The piggy bank ----------------------------------------------------------------------------------------------------
  PE.Panels.piggy = {
    title: 'Piggy bank',
    sheet: true,
    live: true,
    render() { return `${piggyCard()}<p class="muted">The gems inside are only yours once you smash it. It keeps filling up to ${g().piggy.cap()}.</p>`; },
    actions: { buy: (id) => Store().buy(id) },
  };
  if (PE.MapMenu) PE.MapMenu.push({ id: 'piggy', label: 'Piggy', icon: 'PIGGY-01', iconFull: 'PIGGY-02', dot: () => g().piggy.full() && Store().paymentsOn() });

  // ---- Pop-up offers --------------------------------------------------------------------------------------------------------
  const POPUP = {
    starter: () => ({ title: 'Starter offer', id: 'starter_offer', html: `<p>${esc(g().purchases.product('starter_offer').text)}</p><p class="bigcash">${aud('starter_offer')}</p><p class="muted center">Once only. Ends in ${duration(Math.max(g().offers.starterLeftMs(), PE.Data.balance.moneyPass.offers.starterHours * 3600000) / 1000)}.</p>` }),
    milestone: () => ({ title: 'Nice milestone!', id: 'event_pack', html: `<p>${esc(g().purchases.product('event_pack').text)}</p><p class="bigcash">${aud('event_pack')}</p>` }),
    piggy: () => ({ title: 'Your piggy bank is full', id: 'piggy_bank', html: `<p class="center">${icon('PIGGY-02', 96)}</p><p>${g().piggy.gems()} Rainbow Gems inside. Smash it to take them all.</p><p class="bigcash">${aud('piggy_bank')}</p>` }),
  };
  PE.Offers = {
    // Each time the game is opened is a session.
    start() { g().offers.newSession(`s${Date.now()}`); },
    busy() {
      const top = PE.App.router.current();
      const gs = PE.App.game && PE.App.game.scene.getScene('garage');
      return !top || (top.name !== 'empire' && top.name !== 'garage') || !!PE.Dom.panelRoute || !!PE.Dom.modalNow || PE.Dom.isTouching()
        || !!(gs && gs.harvestAnims && gs.harvestAnims.length) || !!(PE.ChestReveal && PE.ChestReveal.now) || !!(PE.HelperUI && PE.HelperUI.now) || !!(PE.Celebrate && PE.Celebrate.now) || !!(PE.Moments && PE.Moments.line.length);
    },
    check() {
      const game = g();
      if (!Store().paymentsOn()) return null;
      let kind = game.offers.duePopup({ busy: PE.Offers.busy() });
      if (kind === 'milestone' && game.purchases.owns('event_pack')) kind = null;
      if (!kind) return null;
      const o = POPUP[kind]();
      game.offers.markShown(kind);
      PE.App.saveGame();
      PE.Dom.modal({ title: o.title, html: o.html, cls: 'offer-pop', noGems: true,
        buttons: [{ label: 'No thanks', style: 'plain' }, { label: 'Get it', style: 'go', onTap: () => Store().buy(o.id) }] });
      return kind;
    },
  };

  // ---- A level-up chest's cash, doubled by an optional ad ---------------------------------------------------------------------
  PE.MoneyUI.levelUp = (e) => {
    if (!e.cash || !Store().adsOn()) return;
    const kind = e.chest ? 'doubleChest' : 'doubleLevelUp';
    const ctx = { id: `level:${e.level}`, cash: e.cash };
    if (!g().ads.canOffer(kind, ctx)) return;
    PE.Dom.modal({ title: `Level ${e.level}!`, noGems: true, html: `<p>${e.chest ? 'Your chest' : 'Your reward'} paid ${money(e.cash)}.</p><p class="muted">Want it doubled? It's an optional ad.</p>`,
      buttons: [{ label: 'No thanks', style: 'plain' }, { label: `Watch an ad: +${money(e.cash)}`, style: 'go', icon: 'STA-05', onTap: () => Store().watchAd(kind, null, ctx) }] });
  };

  // ---- The season pass on the Event Hub ------------------------------------------------------------------------------------
  const hub = PE.Panels.eventHub;
  if (hub) {
    const base = hub.render;
    hub.render = (p) => {
      const game = g(), S = game.season;
      const rewardText = (gr) => [gr.gems ? `${gr.gems} gems` : '', gr.cashHarvests ? 'cash' : '', gr.festivalTickets ? `${gr.festivalTickets} tickets` : '', gr.boostMinutes ? `${gr.boostMinutes} min boost` : '', gr.offlineHours ? `+${gr.offlineHours} h away` : '', gr.title ? `"${gr.title}"` : ''].filter(Boolean).join(', ');
      const cell = (i, track, gr) => S.canClaim(i, track) ? `<button class="btn small go" data-act="season:${i}:${track}">${esc(rewardText(gr))}</button>`
        : `<span class="tag ${S.stars() >= S.steps()[i].stars && (track === 'free' || S.paid()) ? 'go' : ''}">${esc(rewardText(gr))}</span>`;
      const rows = S.steps().map((st, i) => `<div class="item season-row"><b class="season-stars">${st.stars}${icon('RWD-05', 14)}</b><div class="grow"><small>Free</small>${cell(i, 'free', st.free)}</div><div class="grow"><small>Pass</small>${cell(i, 'paid', st.paid)}</div></div>`).join('');
      const buy = S.paid() ? '<p class="muted">Season pass: yours this week.</p>' : `<div class="item"><div class="grow"><b>Season pass</b><small>${esc(game.purchases.product('season_pass').text)}</small></div>${buyBtn('season_pass')}</div>`;
      return `${base(p)}<h4>${icon('RWD-05', 20)} Season: free and pass rewards</h4>${rows}${buy}`;
    };
    hub.actions.season = (i, track) => { const r = g().season.claim(Number(i), track); if (r.ok) toast(r.text); PE.App.saveGame(); };
    hub.actions.buy = (id) => Store().buy(id);
  }

  // ---- Skip a plant's wait for gems ----------------------------------------------------------------------------------------
  const plant = PE.Panels.plant;
  if (plant) {
    const base = plant.render;
    plant.render = (p) => {
      const html = base(p);
      const cost = g().gemSinks.plantCost(p.fid, Number(p.si), Number(p.pi));
      if (!cost) return html;
      return html + `<button class="btn buy wide skip-wait" data-act="skipWait">${icon('CUR-02', 22)}Grow it now: ${cost} gem${cost > 1 ? 's' : ''}</button>`;
    };
    plant.actions.skipWait = () => {
      const r = PE.App.router.current().params;
      const res = g().gemSinks.skipPlant(r.fid, Number(r.si), Number(r.pi));
      if (res.ok) toast('Ready to harvest'); else if (res.why === 'gems') PE.Dom.noGems();
      PE.App.saveGame();
    };
  }
})(globalThis.PE = globalThis.PE || {});
