// Job 34: things stand on the ground. Edit freely: the game and tools/browser_job34.js read these.
//
// shadows: the contact shadow under each kind of thing, a tight dark oval hugging its base (never a wide pale halo).
//   w      how wide, as a part of the thing's width (for people: of how tall they stand)
//   d      how deep (front to back), as a part of its own width
//   a      how dark in daylight (0 to 1)
//   up     how far its middle sits above the foot line, as a part of its depth (0.5: the foot line is its bottom edge)
// night / evening: shadows are this much as dark then (the phone's clock, the same as the map's sky).
//
// rooms: what's painted into each room picture that nobody may walk into (the counter, the sofa corner, the tables and
// boxes along the walls), as boxes in percent of the picture [left, top, right, bottom] (like tools/room_floors.js), and
// for shops the serving spot: where a customer stands to pay, on the floor IN FRONT of the counter.
(globalThis.PE = globalThis.PE || {}).Data = globalThis.PE.Data || {};
globalThis.PE.Data.ground = {
  shadows: {
    person:   { w: 0.34, d: 0.24, a: 0.46, up: 0.15 },
    vehicle:  { w: 0.82, d: 0.2, a: 0.46, up: 0.2 },
    bench:    { w: 0.86, d: 0.1, a: 0.42, up: 0.25 },
    shelf:    { w: 0.94, d: 0.12, a: 0.44, up: 0.3 },
    machine:  { w: 0.92, d: 0.13, a: 0.44, up: 0.3 },
    couch:    { w: 0.94, d: 0.13, a: 0.4, up: 0.3 },
    tv:       { w: 0.86, d: 0.12, a: 0.36, up: 0.3 },
    prop:     { w: 0.82, d: 0.18, a: 0.4, up: 0.3 },
    stand:    { w: 0.9, d: 0.22, a: 0.42, up: 0.3 },
    crate:    { w: 0.96, d: 0.16, a: 0.4, up: 0.3 },
    building: { w: 0.8, d: 0.12, a: 0.3, up: 0.35 },
    sign:     { w: 0.5, d: 0.2, a: 0.32, up: 0.3 },
  },
  night: 0.55,
  evening: 0.8,
  rooms: {
    'F04-1': { blocks: [[33, 26, 66, 40.5]], serve: [50, 44] },
    'F04-2': { blocks: [[23, 24, 66, 35.5], [9, 20, 18, 66], [84, 44, 97, 70]], serve: [45, 39] },
    'F04-3': { blocks: [[32, 20, 61, 35.5], [70, 22, 87, 38]], serve: [46, 39] },
    'F08-1': { blocks: [[30, 24, 70, 37.5]], serve: [50, 41] },
    'F08-2': { blocks: [[19, 23, 44, 35.5], [55, 23, 81, 35.5]], serve: [31, 39] },
    'F08-3': { blocks: [[36, 21, 62, 31.5], [70, 20, 88, 37], [8, 24, 19, 70], [86, 30, 97, 70]], serve: [49, 35] },
    'F05-1': { blocks: [[13, 12, 81, 41], [3, 56, 13, 88], [86, 60, 97, 88]] },
    'F05-2': { blocks: [[78, 26, 97, 72], [2, 70, 12, 90], [89, 66, 98, 88]] },
    'F05-3': { blocks: [[9, 37, 17, 58], [76, 14, 86, 37], [81, 36, 88, 48], [3, 62, 9, 78], [90, 64, 97, 80]] },
  },
};
