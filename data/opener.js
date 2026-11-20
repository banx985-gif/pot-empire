// Job 40: the headlines the game draws over Aaron's opener video (the video itself has no words). Edit freely.
//   at / until   seconds into the video it fades in and out (each clip is 3 s; a line shows from 0.4 s into its clip)
//   text         the line, in the game's font on the plain plate
(globalThis.PE = globalThis.PE || {}).Data = globalThis.PE.Data || {};
globalThis.PE.Data.opener = {
  lines: [
    { at: 0.4, until: 2.8, text: 'A rich suit wants the whole town.' },
    { at: 3.4, until: 5.8, text: 'He wants every shop.' },
    { at: 6.4, until: 8.8, text: 'Uncle Haze has one thing left.' },
    { at: 9.4, until: 11.8, text: 'Time to grow.' },
  ],
  skipAfter: 1,          // seconds before the "Tap to skip" corner shows
  shopLines: [{ at: 5.5, until: 7.5, text: 'Your first customer!' }],
};
