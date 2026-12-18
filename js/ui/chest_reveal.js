// The big chest reveal (job 5, Stage 4): a glow, cards flipping over, rarity colours, real manager
// portraits. Chests only ever come from playing (bible section 11): the rules send 'chestOpened', this
// draws it. One tap flips them all, the next tap closes it, and it closes by itself after a few seconds.
// Reduced motion: no glow or flipping, the cards are simply there.
(function (PE) {
  const { esc } = PE.Dom;
  const $ = (id) => document.getElementById(id);
  const still = () => PE.App.calm();
  const FLIP_GAP_MS = 320, FIRST_FLIP_MS = 520, STAY_MS = 6000;

  function face(c) {
    const pic = c.category === 'manager'
      ? PE.Dom.portrait(c.id, c.name, 'reveal-pic')
      : PE.Dom.hasItemArt && PE.Dom.hasItemArt(c.id) ? `<span class="reveal-ph has-art">${PE.Dom.itemPic(c.id, 96, 'reveal-art')}</span>`
        : `<span class="reveal-ph">${esc(c.id)}</span>`;
    let note = '<em class="new">NEW!</em>';
    if (c.duplicate) {
      note = `<em>+${c.tokens} tokens</em>`;
      if (c.category === 'manager') {
        note += c.leveled
          ? `<em class="up">${PE.Dom.icon('RWD-06', 16)}Level ${c.leveled}!</em>`
          : `<span class="dup-bar" title="Duplicates to next level"><i style="width:${Math.min(100, (c.fragments / c.need) * 100)}%"></i><b>${c.fragments}/${c.need}</b></span>`;
      }
    }
    return `${pic}<b class="reveal-name">${esc(c.name)}</b><small class="r-${c.rarity}">${PE.Dom.rarityIcon(c.rarity)}${esc(c.rarity)}</small>${note}`;
  }

  // Job 19B: Terpz brings the chest in his balloon: it floats across the top with a cheeky line. Not with reduced motion.
  function terpz(calm) {
    if (calm || !(PE.Data.animArt.chars['VEH-06'] || {}).DRIVERIGHT) return '';
    const lines = PE.Data.scenes.terpzArrive || ['Special delivery!'];
    // Job 25: Terpz himself rides along once his own wave is in (TERPZ-WAVE; job 32: only his walk is drawn so far).
    const rider = (PE.Data.animArt.chars.TERPZ || {}).WAVE && PE.AnimDom ? `<span class="terpz-rider">${PE.AnimDom.html('TERPZ', 54)}</span>` : '';
    return `<div class="terpz-fly" aria-hidden="true">${rider}<span class="terpz-bal"></span><b>${esc(lines[Math.floor(Math.random() * lines.length)])}</b></div>`;
  }

  const Reveal = {
    waiting: [],
    now: null,
    timers: [],
    add(e) {
      if (this.waiting.length >= 3) this.waiting.shift();   // keep the newest
      this.waiting.push(e);
    },
    pump() {
      if (this.now || !this.waiting.length || !PE.App || !PE.App.game) return;
      if (PE.Dom.isTouching() || PE.App.g.tutorial.active() || !PE.Moments.free('chest')) return;   // job 57: one big moment at a time
      const e = this.now = this.waiting.shift();
      const calm = still();
      PE.Sound.play('chest');
      const el = $('reveal');
      el.className = calm ? 'still' : '';
      el.innerHTML = `<div class="reveal-box" data-act="tap">
          <div class="reveal-glow"></div>
          ${PE.Dom.icon('RWD-02', 96, 'reveal-chest')}<h3>${esc(e.title || 'Chest opened!')}</h3>
          <div class="reveal-cards n${e.cards.length}">${e.cards.map((c, i) => `<div class="reveal-card rare-${c.rarity} ${calm ? 'flip' : ''}" data-i="${i}"><div class="inner"><div class="back">${PE.Dom.icon('RWD-01', 72)}</div><div class="front">${face(c)}</div></div></div>`).join('')}</div>
          <small class="reveal-skip">Tap to ${calm ? 'close' : 'skip'}</small>
        </div>${terpz(calm)}`;
      el.hidden = false;
      this.flipped = calm;
      if (!calm) {
        e.cards.forEach((_, i) => this.timers.push(setTimeout(() => this.flipOne(i), FIRST_FLIP_MS + i * FLIP_GAP_MS)));
        this.timers.push(setTimeout(() => { this.flipped = true; }, FIRST_FLIP_MS + e.cards.length * FLIP_GAP_MS));
      }
      this.timers.push(setTimeout(() => this.close(), STAY_MS + e.cards.length * FLIP_GAP_MS));
    },
    flipOne(i) {
      const card = document.querySelector(`#reveal .reveal-card[data-i="${i}"]`);
      if (card) {
        card.classList.add('flip');
        PE.Sound.play('reveal');
        if (/rare-(Epic|Legendary|Mythic)/.test(card.className)) {
          PE.Sound.play('rare');
          const r = card.getBoundingClientRect();
          PE.Juice.sparkle(r.left + r.width / 2, r.top + r.height / 2, 12);
        }
      }
    },
    tap() {
      if (!this.now) return;
      if (this.flipped) { this.close(); return; }
      this.flipped = true;
      document.querySelectorAll('#reveal .reveal-card:not(.flip)').forEach((c) => this.flipOne(Number(c.dataset.i)));
    },
    close() {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      this.now = null;
      const el = $('reveal');
      el.hidden = true;
      el.innerHTML = '';
    },
    // Job 57: gone to the title screen with a chest open: it waits and opens again back in the game.
    stepBack() {
      const e = this.now;
      this.close();
      if (e) this.waiting.unshift(e);
    },
    init() {
      PE.Dom.attachTaps($('reveal'), () => this.tap());
    },
  };
  PE.ChestReveal = Reveal;
})(globalThis.PE = globalThis.PE || {});
