// One kind of "day" for the whole game (job 58c): the date on the player's own phone, changing at their own midnight.
// Everything that happens once a day or once a week asks here, and no other file works out a day for itself
// (tests/days.test.js looks). Before, the daily calendar, tasks, prize wheel, ad limits, map gifts, depot orders and
// festivals changed day at midnight in Greenwich (8 am in Perth), so someone in Sydney could play every single day and
// still lose their streak. Only the free gift, the deals and the Event Hub went by the phone's date.
//
// A day is a plain number that goes up by one each day. Things that were done save the day they were done on.
//
//   PE.Days.of(ms)         the day a moment falls on, by the phone's date
//   PE.Days.startMs(day)   the moment a day starts on this phone (its midnight; a clock-change day is 23 or 25 hours)
//   PE.Days.parts(day)     { y, m, d }, with m from 1
//   PE.Days.text(day)      2026-12-19
//   PE.Days.weekday(day)   0 Sunday to 6 Saturday
//
//   g.days.today()         today. It only ever goes forwards: a phone moved to a time zone where it's still yesterday
//                          stays on the later day until its own date catches up, so nothing daily can be had twice.
//   g.days.nextMs()        when tomorrow starts
//   g.days.isToday(x)      was the saved day x today?
//   g.days.overMs(x)       when x stops being today
//   g.days.since(x)        how many days ago x was
//   g.days.id(x)           x as text, for one-time reward ids
//   g.days.week()          this week: seven days, starting on a Thursday (as the weekly tasks always have)
//   g.days.isThisWeek(x)   was the saved week x this one?
//
// Saves from before job 58c counted their days in Greenwich, and one of those days can run over the player's own
// midnight, so it can't be told which side of it a thing was done. The save upgrade (save_schema.js, version 12) keeps
// both facts: { old: the Greenwich day, day: the latest date on the phone it can have been }. Such a thing counts as done
// today only while both agree, so nothing is lost and nothing is had twice; the next time it's done, a plain day is saved.
// tests/days_old_saves.test.js holds this against what the real old build would have given, in four cities.
(function (PE) {
  const DAY = 86400000;

  const of = (ms) => Math.floor((ms - new Date(ms).getTimezoneOffset() * 60000) / DAY);
  const parts = (day) => { const d = new Date(day * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
  const startMs = (day) => { const p = parts(day); return new Date(p.y, p.m - 1, p.d).getTime(); };
  const from = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
  const pad = (n) => String(n).padStart(2, '0');
  const text = (day) => { const p = parts(day); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
  const weekday = (day) => (((day + 4) % 7) + 7) % 7;   // day 0 was a Thursday
  const weekOf = (day) => Math.floor(day / 7);

  // For the save upgrade. seenMs, seenDay: the latest moment and the latest date the old save knows about.
  const oldDay = (ms) => Math.floor(ms / DAY);
  const oldStartMs = (day) => day * DAY;
  function fromOld(old, seenMs, seenDay) {
    if (!Number.isFinite(old)) return null;
    const o = Math.min(Math.floor(old), oldDay(seenMs));
    return { old: o, day: oldStartMs(o + 1) > seenMs ? seenDay : of(oldStartMs(o + 1) - 1) };
  }
  function weekFromOld(old, seenMs) {
    return Number.isFinite(old) ? { old: Math.min(Math.floor(old), weekOf(oldDay(seenMs))) } : null;
  }

  PE.Days = { of, startMs, parts, from, text, weekday, weekOf, oldStartMs, fromOld, weekFromOld };

  if (PE.Game) PE.Game.register('days', (g) => {   // (the save system's own tests load this file without the game)
    const { state } = g;
    const isOld = (x) => !!x && typeof x === 'object';
    const oldEndMs = (x) => oldStartMs(x.old + 1);
    const oldWeekEndMs = (x) => oldStartMs((x.old + 1) * 7);

    function today() {
      const t = state.time;
      const n = of(g.now());
      // Time zones are never more than two dates apart: further ahead than that is a damaged number, not a traveller.
      if (!Number.isInteger(t.dayHigh) || t.dayHigh < n || t.dayHigh > n + 2) t.dayHigh = n;
      return t.dayHigh;
    }
    const week = () => weekOf(today());

    g.days = {
      today,
      week,
      nextMs: () => startMs(today() + 1),
      isToday: (x) => (isOld(x) ? x.day === today() && g.now() < oldEndMs(x) : x === today()),
      overMs: (x) => (isOld(x) ? Math.min(startMs(today() + 1), oldEndMs(x)) : startMs(today() + 1)),
      // (For an older build's day: whichever is kinder, the phone's date or the way that build counted.)
      since: (x) => (isOld(x) ? Math.min(today() - x.day, oldDay(g.now()) - x.old) : Number.isFinite(x) ? today() - x : Infinity),
      isThisWeek: (x) => (isOld(x) ? x.old === week() && g.now() < oldWeekEndMs(x) : x === week()),
      id: (x) => (isOld(x) ? String(x.old) : text(x)),
      // The plain number of a saved day (it seeds the day's dice, and the depot's order numbers start with it).
      num: (x) => (isOld(x) ? x.old : x),
      // Today's tasks and this week's: a list an older build made stays until that build would have changed it, so a task
      // finished before the update can still be claimed.
      listIsToday: (x) => (isOld(x) ? g.now() < oldEndMs(x) : x === today()),
      listIsThisWeek: (x) => (isOld(x) ? week() <= x.old || g.now() < oldWeekEndMs(x) : x === week()),
      weekId: (x) => (isOld(x) ? String(x.old) : `w${x}`),
    };
  });
})(globalThis.PE = globalThis.PE || {});
