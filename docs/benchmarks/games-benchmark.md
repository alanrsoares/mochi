# The games in Firefox, Safari and on a phone

Do Flappy Mochi and Mochi Snake hold 60 frames per second outside Chromium on a laptop (issue
#432)? **Flappy Mochi does, in each browser here. Mochi Snake does in Firefox on the Mac. In Safari
it loses about 2% of its frames, and on the phone more.**

## Method

`scripts/measure-games.ts` builds the two games with a probe, opens them in a browser, and waits
for a report. The probe plays the game for 60 seconds after a warm-up of 7 seconds. It records the
time between frames and the time in the frame callback, and it takes two pictures.

```bash
bun scripts/measure-games.ts --browser Safari
bun scripts/measure-games.ts --android com.android.chrome   # a phone with USB debugging
```

A browser slows a hidden page, so only the time when the page shows counts. A frame is late when it
comes more than 20 ms after the one before. The clock of Safari moves a little, so some of its late
frames are only jitter, and the frames per second say more there.

## Results

Measured on 2027-01-01, one minute for each row. Mac: Apple M3 Max, macOS 27.0.1, Safari 27.0.1 and
Firefox 162.0.2. Phone: Xiaomi 14 Ultra (Snapdragon 8 Gen 3), Android 16, Chrome 159 and Firefox
162. Both screens can show 120 frames per second. Safari and Chrome gave the games 60, and Firefox
gave them 120.

| Game | Browser | Canvas | Frames per second | Late frames | Gap p99, longest (ms) | Callback p50, p99 (ms) |
|---|---|---|---:|---:|---:|---:|
| Flappy Mochi | Safari, Mac | 720x1280 | 60.0 | 26 | 18.3, 26.8 | 0.8, 5.7 |
| Flappy Mochi | Firefox, Mac | 720x1280 | 119.9 | 0 | 9.3, 16.7 | 0.8, 2.5 |
| Flappy Mochi | Chrome, phone | 720x1280 | 60.1 | 1 | 16.7, 33.4 | 1.1, 5.1 |
| Flappy Mochi | Firefox, phone | 720x1280 | 120.2 | 0 | 8.3, 16.6 | 1.1, 2.4 |
| Mochi Snake | Safari, Mac | 3024x1538 | 58.9 | 281 | 31.4, 34.5 | 1.4, 2.6 |
| Mochi Snake | Firefox, Mac | 2560x1392 | 119.9 | 1 | 9.2, 41.7 | 0.9, 2.9 |
| Mochi Snake | Chrome, phone | 822x1588 | 58.5 | 94 | 33.3, 33.4 | 2.2, 8.9 |
| Mochi Snake | Chrome, phone, again | 822x1588 | 56.2 | 245 | 33.3, 50.0 | 2.6, 10.8 |
| Mochi Snake | Firefox, phone | 816x1560 | 67.0 | 704 | 49.9, 58.2 | 2.8, 7.3 |
| Mochi Snake | Firefox, phone, again | 816x1560 | 78.3 | 361 | 41.6, 58.2 | 4.8, 17.1 |

- **Late frames of Snake on the phone** come in groups, and a longer snake does not bring more of
  them. In the second run in Chrome, the six parts of 10 seconds had 33, 0, 3, 75, 102 and 32. The
  callback is mostly much shorter than a frame, so the GPU is the probable cause. Nobody measured
  the GPU time.
- **Firefox on the phone** draws more than 60 frames per second on average, but not evenly.
- **Start and look:** both games start in all four browsers, without an error in the console. The
  pictures look the same.
- **Sound:** Snake has sound on the phone, in Chrome and in Firefox, after a real touch. **On the
  Mac it is not checked**, because no page got a click while it showed. Flappy Mochi has no sound.

## After the first changes for #500

Measured on 2027-01-02 in Chrome on the same phone, one minute for each run. Since then the probe
gives each run the same garden, so these rows do not compare with the table above.

| Mochi Snake | Late frames | Frames per second | Canvas at the end |
|---|---:|---:|---|
| Before, one run | 60 | 59.2 | 822x1588 |
| After, three runs | 20, 21, 1 | 59.8, 59.8, 60.1 | 822x1588, 822x1588, 658x1270 |

- A pixel outside a leaf no longer computes the boughs. One draw call of the crowns went from 10.4
  to 9.5 ms of GPU time, and one of the tree shadows from 5.9 to 4.9 ms.
- The canvas gets fewer pixels when the frames take more than 20.5 ms on average. Before, it was 24.
- The crowns, the shadows and the ground still take about 16 ms in that scene, and a frame has 16.7.

## Limits

- The probe plays by itself, and its search for a way made at most 4 frames late in each row.
- One phone, and a fast one. Nobody measured an iPhone or a cheaper phone.
- One minute does not show what a phone does when it becomes hot.
- The Mac and the phone ran at the same time, and the Mac also served the files of the phone.
