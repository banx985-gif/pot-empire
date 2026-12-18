// The opener (job 40, scene by scene since job 55). Aaron's five clips (data/videos.js) play one after another. Edit freely.
//   scenes      one per clip, in order: line = the headline the game draws over it (null: none), picture = shown instead
//               if the clip can't play, sting = a game sound when the scene starts, holdAt = stop and hold here (seconds
//               into the clip) instead of its last frame (the logo shot fades to dark at the very end)
//   rate        how fast the clips play (0.7 = a little slower than made)
//   lineAt      seconds into a scene (at that rate) before its headline fades in
//   music       one track under all the scenes; it fades out at the end
//   skipAfter   seconds before the "Skip intro" corner shows
//   shopLines   the first-shop video's headlines (at / until: seconds into that video)
(globalThis.PE = globalThis.PE || {}).Data = globalThis.PE.Data || {};
globalThis.PE.Data.opener = {
  scenes: [
    { line: 'A rich suit wants the whole town.', picture: 'assets/intro/INTRO-01.webp' },
    { line: 'He wants every shop.', picture: 'assets/intro/INTRO-02.webp' },
    { line: 'Uncle Haze has one thing left.', picture: 'assets/intro/INTRO-03.webp' },
    { line: 'Time to grow.', picture: 'assets/intro/INTRO-04.webp' },
    { line: null, picture: 'assets/ui/LOGO-01.webp', sting: 'celebrate', logo: true, holdAt: 2.4 },
  ],
  rate: 0.7,
  lineAt: 0.5,
  music: 'MUS-14',
  skipAfter: 1,
  shopLines: [{ at: 5.5, until: 7.5, text: 'Your first customer!' }],
};
