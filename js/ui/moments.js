// Job 57 (studio screen clean-up standard, _studio/SCREEN_CLEANUP_STANDARD.md). Two things live here:
//
// 1. PE.Cleanup: ONE clean-up that runs on every screen change (Back included). Every extra thing the game puts on top
//    of a screen (a pop-up, a drag ghost, a guide hand, an arrow, a speech bubble) is listed here with three answers:
//      showing()    is it on screen right now?
//      belongs(to)  may it be on this screen?
//      clear(to)    take it away
//    and "always: true" if it must go on ANY change of screen (a seed pop-up never follows you to another room).
//    Nothing here waits for a timer or a top-bar refresh: those are switched off on the title screen.
//    A new pop-up adds itself with PE.Cleanup.add({ ... }). PE.Cleanup.leftovers() lists anything still showing that
//    doesn't belong (the browser checks call it after every screen change and fail if it isn't empty).
//
// 2. PE.Moments: ONE line for the big moments, so only one shows at a time and nothing opens under something else:
//    celebration, chest, story chapter, level-up pop-up, daily calendar, helper talk and hints, then tips.
//    Each waits until it can show on the screen it's meant for. Hints and tips keep 20 seconds between them.
//    Also here: the story chapters that must never be missed, and the one-time "this rival can be beaten" nudge.
(function (PE) {
  const $ = (id) => document.getElementById(id);
  const isScene = (name) => !!name && !!PE.Screens[name];
  const inRoom = (to) => !!to && (to.name === 'garage' || to.name === 'field');
  const inGame = (to) => !!to && to.name !== 'title';
  const onPlainScene = (to) => !!to && isScene(to.name) && to.name !== 'title';

  // ---- 1. The clean-up --------------------------------------------------------------------------------------------------
  const Cleanup = {
    list: [],
    add(entry) { Cleanup.list.push(entry); return entry; },
    // from: the screen being left (may be null at the very start). to: the screen now on top.
    run(from, to) {
      for (const e of Cleanup.list) {
        let on = true;
        try { on = !!e.showing(); } catch (err) { on = true; }
        if (!on) continue;
        if (e.always || !e.belongs(to, from)) { try { e.clear(to, from); } catch (err) { if (PE.Log) PE.Log.error('clean-up', `${e.name}: ${err.message}`); } }
      }
    },
    // The game went into the background: anything held by a finger is let go (the finger's lift never arrives).
    pause() {
      if (PE.GrowTools) PE.GrowTools.cancel();
      if (PE.BizHands && PE.BizHands.cancel) PE.BizHands.cancel();
    },
    // What's still on screen that shouldn't be. Empty means clean.
    leftovers(to = PE.App.router.current()) {
      const out = [];
      for (const e of Cleanup.list) {
        let on = false;
        try { on = !!e.showing(); } catch (err) { out.push(`${e.name} (its check failed: ${err.message})`); continue; }
        if (on && !e.belongs(to, null)) out.push(e.name);
      }
      return out;
    },
  };

  function register() {
    const T = PE.GrowTools, B = PE.BizHands;
    Cleanup.add({ name: 'seed pop-up', always: true, showing: () => !!$('seed-stash') || !!T.stashAt || !!T.hand, belongs: (to) => inRoom(to), clear: () => { T.closeStash(); const el = $('seed-stash'); if (el) el.remove(); document.querySelectorAll('.stash-hand').forEach((h) => h.remove()); } });
    Cleanup.add({ name: 'stash jar', showing: () => { const j = $('stash-jar'); return !!j && !j.hidden; }, belongs: (to) => inRoom(to), clear: () => T.syncJar(false) });
    Cleanup.add({ name: 'seed or harvest tool in the hand', always: true, showing: () => !!T.drag || !!T.flying || !!$('tool-ghost') || !!document.querySelector('.tool-trail, .tool-pop'),
      belongs: (to) => inRoom(to),
      clear: () => { T.cancel(); if (T.flying) { T.flying.ghost.remove(); T.flying = null; } document.querySelectorAll('#tool-ghost, .tool-trail, .tool-pop').forEach((x) => x.remove()); } });
    Cleanup.add({ name: 'shelf pop-up', always: true, showing: () => !!$('shelf-stash') || !!B.stashAt, belongs: (to) => !!to && to.name === 'bizroom', clear: () => { B.closeShelf(); const el = $('shelf-stash'); if (el) el.remove(); } });
    Cleanup.add({ name: 'product in the hand', always: true, showing: () => !!B.drag || !!document.querySelector('.biz-ghost'), belongs: (to) => !!to && to.name === 'bizroom', clear: () => { if (B.cancel) B.cancel(); document.querySelectorAll('.biz-ghost').forEach((x) => x.remove()); } });
    // The guide's own layer: the hand, the arrow and the dimming go with it. On a change of screen the guide looks again at
    // once (it hides on the title, and steps back if its step doesn't belong on the new screen).
    Cleanup.add({ name: 'guide hand and arrow', always: true, showing: () => !$('tutor').hidden,
      belongs: (to) => inGame(to) && PE.App.g.tutorial.active() && PE.App.g.tutorial.onScreen(to.name),
      clear: () => PE.Tutorial.routeChanged() });
    Cleanup.add({ name: 'edge arrows', always: true, showing: () => !!PE.EdgeArrows.sig || !!$('edges').children.length, belongs: (to) => onPlainScene(to), clear: () => { PE.EdgeArrows.clear(); $('edges').innerHTML = ''; } });
    // A helper who was talking steps back into the line and says it again on the new screen.
    Cleanup.add({ name: 'helper bubble', always: true, showing: () => !!PE.HelperUI.now || !$('helper').hidden, belongs: (to) => inGame(to), clear: () => PE.HelperUI.stepBack() });
    Cleanup.add({ name: 'tester music preview', showing: () => !!(PE.Panels.musicList && PE.Panels.musicList.hearing && PE.Panels.musicList.hearing()), belongs: (to) => !!to && to.name === 'musicList', clear: () => PE.Panels.musicList.stopHearing() });
    Cleanup.add({ name: 'celebration', showing: () => !!PE.Celebrate.now || !$('celebrate').hidden, belongs: (to) => inGame(to), clear: () => PE.Celebrate.stepBack() });
    Cleanup.add({ name: 'chest reveal', showing: () => !!PE.ChestReveal.now || !$('reveal').hidden, belongs: (to) => inGame(to), clear: () => PE.ChestReveal.stepBack() });
    Cleanup.add({ name: 'tip box', always: true, showing: () => !!PE.Tips.now || !$('tipbox').hidden, belongs: (to) => onPlainScene(to), clear: () => PE.Tips.hide(true) });
    // A story or talk pop-up that belongs to a menu goes when that menu is left (a story chapter comes back on the map).
    Cleanup.add({ name: 'story or talk pop-up from a menu', showing: () => PE.Dom.ownedModals().length > 0, belongs: (to) => PE.Dom.ownedModals().every((m) => !!to && m.owner === to.name), clear: (to) => PE.Dom.dropOwned(to ? to.name : null) });
    // Job 58b: any other pop-up. It may follow you around the game (it covers the screen and has its own buttons), but never
    // onto the title screen; one marked "anywhere" (the game opened somewhere else) may show there too. On the title it
    // goes, none of its buttons run.
    const plainModals = () => [PE.Dom.modalNow, ...PE.Dom.modalQueue].filter((m) => m && !m.owner);
    Cleanup.add({ name: 'pop-up', showing: () => !!PE.Dom.modalNow && !PE.Dom.modalNow.owner && !$('modal').hidden,
      belongs: (to) => inGame(to) || plainModals().every((m) => m.anywhere),
      clear: (to) => PE.Dom.dropPlain(inGame(to)) });
    // Job 58b: the walk to another district (its smoke and the district's name) only ever covers the map.
    Cleanup.add({ name: 'walk to another district', showing: () => !!(PE.Travel && PE.Travel.now) || !$('travel').hidden,
      belongs: (to) => !!to && to.name === 'empire', clear: () => PE.Travel.drop() });
    Cleanup.add({ name: 'messages', showing: () => $('toasts').children.length > 0, belongs: (to) => inGame(to), clear: () => { $('toasts').innerHTML = ''; } });
    Cleanup.add({ name: 'top and bottom bars', showing: () => !$('hud').hidden || !$('bottomnav').hidden || !$('actionbar').hidden, belongs: (to) => inGame(to), clear: () => { ['hud', 'bottomnav', 'actionbar'].forEach((id) => { $(id).hidden = true; }); } });
    Cleanup.add({ name: 'menu', showing: () => !$('panel').hidden, belongs: (to) => !!to && !isScene(to.name), clear: () => PE.Dom.closePanel() });
  }

  // ---- 2. The line for big moments --------------------------------------------------------------------------------------
  const GAP_MS = 20000;          // between two hints or tips
  const CATCH_UP_GAP_MS = 60000; // between two missed story chapters, so three in a row don't pile up
  const Moments = {
    GAP_MS,
    line: [],                  // waiting: { kind, where(top), show() }: the level-up pop-up and the daily calendar
    hintAt: -Infinity,         // when the last hint or tip was last on screen (performance.now())
    // The big thing on screen now, or null.
    showing() {
      if (PE.Opener && PE.Opener.now) return 'video';   // job 58b: nothing opens under the intro video
      if (PE.Travel && PE.Travel.now) return 'travel';  // job 58b: nor under the walk to another district
      if (PE.ChestReveal.now) return 'chest';
      if (PE.Dom.modalNow) return 'popup';
      if (PE.HelperUI.now) return 'helper';
      if (PE.Celebrate.now) return 'celebrate';
      const top = PE.App.router.current();
      if (top && top.name === 'calendar' && top.params.auto) return 'calendar';
      if (PE.Tips.now) return 'tip';
      return null;
    },
    inGame() { const app = PE.App; const top = app && app.game && app.router.current(); return !!top && top.name !== 'title' && PE.AgeGate.answered(); },
    // May this kind start now? Only if nothing bigger is on screen. (A tip steps aside for anything.)
    free(kind) {
      if (!Moments.inGame()) return false;
      const s = Moments.showing();
      if (!s || s === 'tip') return true;
      // A banner or a chest from something you just did in the daily calendar shows over it.
      return s === 'calendar' && (kind === 'celebrate' || kind === 'chest');
    },
    add(item) {
      if (item.once && Moments.line.some((x) => x.kind === item.kind)) return;
      Moments.line.push(item);
    },
    // Is anything waiting that could show on this screen? (Tips wait for it.)
    waitingHere() {
      const top = PE.App.router.current();
      return PE.Celebrate.waiting.length > 0 || PE.ChestReveal.waiting.length > 0 || PE.HelperUI.waiting.length > 0
        || Moments.line.some((x) => !x.where || x.where(top)) || !!PE.Story.due(top);
    },
    // The one pump. Order: celebration, chest, story chapter, level-up, calendar, helper talk. Each looks again at what's
    // showing, so the first one to start holds the rest back.
    pump() {
      const app = PE.App;
      if (!app || !app.game) return;
      PE.Celebrate.pump();
      PE.ChestReveal.pump();
      Moments.pumpLine();
      PE.HelperUI.pump();
      // A tip is the smallest moment: it steps aside the instant anything else is up.
      const s = Moments.showing();
      if (PE.Tips.now && s && s !== 'tip') PE.Tips.hide(true);
    },
    pumpLine() {
      if (!Moments.free('line') || PE.Dom.isTouching() || PE.Celebrate.waiting.length) return;
      const top = PE.App.router.current();
      const story = PE.Story.due(top);
      if (story) { PE.Story.play(story); return; }
      const i = Moments.line.findIndex((x) => !x.where || x.where(top));
      if (i < 0) return;
      const item = Moments.line.splice(i, 1)[0];
      item.show();
    },
    // Hints and tips: one at a time, 20 seconds apart.
    hintGapOk() { return performance.now() - Math.max(Moments.hintAt, PE.Tutorial.lastHint || -Infinity) >= GAP_MS; },
    hintShown() { Moments.hintAt = performance.now(); },

    // The daily calendar, first open of the day: it waits its turn like everything else, then slides up.
    calendarDue() {
      Moments.add({ kind: 'calendar', once: true,
        where: (top) => onPlainScene(top) && !top.params.test && !PE.Dom.panelRoute,
        show: () => {
          const g = PE.App.g;
          if (g.tutorial.active() || !g.calendar.shouldShow()) return;
          g.calendar.markShown();
          PE.App.router.go('calendar', { auto: true });
        } });
    },

    // ---- A rival can be beaten: said once, so the story isn't hidden in a menu -------------------------------------------
    nudgeTick() {
      const app = PE.App, g = app.g;
      if (g.tutorial.active() || PE.Tutorial.paused() || PE.Dom.isTouching() || PE.HelperUI.now || PE.HelperUI.waiting.length || PE.Tips.now) return;
      if (!Moments.hintGapOk()) return;
      const ui = app.state.ui;
      if (!ui.rivalNudged) ui.rivalNudged = {};
      const r = g.meta.rivalList().find((x) => g.meta.rivalReady(x) && !ui.rivalNudged[x.id]);
      if (!r) return;
      ui.rivalNudged[r.id] = true;
      PE.Tutorial.lastHint = performance.now();
      const text = `${r.name} is ready to be beaten! Tap Rivals on the map.`;
      const who = PE.Data.helpers.find((h) => h.id === 'BUDZ');
      if (app.state.settings.helpers) PE.HelperUI.add({ helper: 'BUDZ', name: who.name, text, move: 'cheer', hint: true });
      else PE.Dom.toast(text, 'big', 'GOL-05');
      app.saveGame();
    },

    init() {
      register();
      setInterval(() => Moments.pump(), 300);
      setInterval(() => Moments.nudgeTick(), 3000);
      document.addEventListener('visibilitychange', () => { if (document.hidden) Cleanup.pause(); });
    },
  };

  // ---- The story chapter for a beaten rival -----------------------------------------------------------------------------
  // The save remembers which chapters have played (map.storySeen). A chapter is story, not a joke: it plays even with
  // helper jokes switched off. Straight after a rival is beaten it plays once the celebration has finished, on the Rivals
  // menu or the map. Any beaten rival whose chapter was never seen plays at the next calm moment on the map.
  const Story = {
    fresh: null,      // the rival just beaten, waiting for the celebration to finish
    lastAt: -Infinity,
    has: (rivalId) => !!PE.Data.rivalStory[rivalId],
    seen: (rivalId) => !!((PE.App.state.map && PE.App.state.map.storySeen) || {})[rivalId],
    missed() {
      const beaten = (PE.App.state.meta && PE.App.state.meta.rivals) || {};
      return PE.Data.rivals.filter((r) => beaten[r.id] && Story.has(r.id) && !Story.seen(r.id)).map((r) => r.id);
    },
    // The chapter that should play on this screen now, or null.
    due(top) {
      if (!top || PE.App.g.tutorial.active()) return null;
      const calmMap = top.name === 'empire' && !PE.Dom.panelRoute && !(PE.Travel && PE.Travel.now);
      if (Story.fresh && Story.has(Story.fresh) && !Story.seen(Story.fresh)) {
        if (top.name === 'rivals' || calmMap) return Story.fresh;
        return null;
      }
      Story.fresh = null;
      if (!calmMap || performance.now() - Story.lastAt < CATCH_UP_GAP_MS) return null;
      const m = PE.App.game.scene.getScene('empire');
      if (!m || !m.ready) return null;
      return Story.missed()[0] || null;
    },
    beaten(rivalId) { if (Story.has(rivalId)) Story.fresh = rivalId; },
    // Plays now (the player tapped a beaten rival, or its turn came up). Marked seen when it's been read or skipped.
    play(rivalId) {
      const chapter = PE.Data.rivalStory[rivalId];
      if (!chapter) return;
      const rival = PE.Data.rivals.find((r) => r.id === rivalId);
      if (Story.fresh === rivalId) Story.fresh = null;
      // A rival makes a move: anyone on the map reacts as the chapter starts.
      const m = PE.App.game.scene.getScene('empire');
      if (m && m.ready && m.life && m.life.helperLife) m.life.helperLife.react('rival');
      const top = PE.App.router.current();
      PE.Talk.play({ title: chapter.title, cls: 'story', lines: chapter.lines, rivalId, rivalName: rival.name, owner: top ? top.name : null,
        onDone: () => { PE.App.g.map.markStorySeen(rivalId); Story.lastAt = performance.now(); PE.App.saveGame(); } });
    },
    show(rivalId) { Story.play(rivalId); },
  };

  PE.Cleanup = Cleanup;
  PE.Moments = Moments;
  PE.Story = Story;
})(globalThis.PE = globalThis.PE || {});
