/** The canvas under the game: `game.mochi` imports each of these functions. */
import cloud from "./art/cloud.png";
import dango from "./art/dango.png";
import far from "./art/far.png";
import font from "./art/font.png";
import mid from "./art/mid.png";
import mochi from "./art/mochi.png";
import near from "./art/near.png";
import noren from "./art/noren.png";
import sky from "./art/sky.png";
import sparkle from "./art/sparkle.png";
import title from "./art/title.png";

/** The game counts in units of a 360 by 640 stage; the canvas has 144 by 256 pixels. */
const UNIT = 2.5;
const WIDTH = 144;
const HEIGHT = 256;
/** The letters of `font.png`, from left to right. */
const LETTERS = "ABCEFGHIKLMNOPRSTWY!0123456789";
const LETTER = { width: 7, height: 9, step: 6 };
/** The width of one picture in each sheet. A sheet is one row of pictures. */
const CELLS: Readonly<Record<string, number>> = {
  cloud: 48,
  dango: 22,
  mochi: 64,
  noren: 18,
  sparkle: 7,
  title: 26,
};

const toPixel = (units: number): number => Math.round(units / UNIT);

const loadImage = async (src: string): Promise<HTMLImageElement> => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

export const createStage = async (canvas: HTMLCanvasElement) => {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no 2D canvas");
  const ctx = context;
  ctx.imageSmoothingEnabled = false;
  const letters = await loadImage(font);
  const images = Object.fromEntries(
    await Promise.all(
      Object.entries({ cloud, dango, far, mid, mochi, near, noren, sky, sparkle, title }).map(
        async ([name, src]) => [name, await loadImage(src)] as const,
      ),
    ),
  );
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  return {
    sprite: (name: string, frame: number, x: number, y: number) => {
      const image = images[name];
      const cell = CELLS[name];
      if (image === undefined || cell === undefined) return;
      const left = toPixel(x) - Math.floor(cell / 2);
      const top = toPixel(y) - Math.floor(image.height / 2);
      ctx.drawImage(image, frame * cell, 0, cell, image.height, left, top, cell, image.height);
    },
    scenery: (name: string, offset: number, y: number) => {
      const image = images[name];
      if (image === undefined) return;
      for (let x = -(toPixel(offset) % image.width); x < WIDTH; x += image.width)
        ctx.drawImage(image, x, toPixel(y));
    },
    box: (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(toPixel(x), toPixel(y), toPixel(w), toPixel(h));
    },
    petal: (x: number, y: number, isWide: boolean) => {
      if (calm.matches) return;
      ctx.fillStyle = "#f7c6da";
      ctx.fillRect(toPixel(x), toPixel(y), isWide ? 2 : 1, isWide ? 1 : 2);
    },
    label: (text: string, x: number, y: number, size: number) => {
      const step = LETTER.step * size;
      const left = toPixel(x) - Math.floor((text.length * step + size) / 2);
      [...text.toUpperCase()].forEach((letter, i) => {
        const index = LETTERS.indexOf(letter);
        if (index < 0) return;
        const { width, height } = LETTER;
        ctx.drawImage(
          letters,
          index * width,
          0,
          width,
          height,
          left + i * step,
          toPixel(y),
          width * size,
          height * size,
        );
      });
    },
  };
};
