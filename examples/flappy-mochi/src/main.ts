/** Starts the WebAssembly game: loads it, sends it taps, and asks it for frames. */
import { wasmImports, wasmModule } from "@mochi/compiler/wasm/host";
import gameUrl from "./game.wasm?url";
import { createStage } from "./stage";

const STEP = 1000 / 60;
const BEST_KEY = "flappy-mochi-best";

/** A game state lives in WebAssembly; the page only passes it back. */
type State = { readonly state: unique symbol };
type Game = {
  start: (seed: number) => State;
  flap: (state: State) => State;
  tick: (state: State) => State;
  draw: (state: State) => number;
};

// Storage can be turned off, and the game must work without it.
const readBest = (): number => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};
const saveBest = (best: number): void => {
  try {
    localStorage.setItem(BEST_KEY, String(best));
  } catch {}
};

const run = async (canvas: HTMLCanvasElement, note: HTMLElement): Promise<void> => {
  const [stage, bytes] = await Promise.all([
    createStage(canvas),
    fetch(gameUrl).then((response) => response.arrayBuffer()),
  ]);
  const module = wasmModule(bytes);
  const instance = new WebAssembly.Instance(module, {
    ...wasmImports(module),
    "./stage.ts": stage,
  });
  const game = instance.exports as unknown as Game;

  let state = game.start(Date.now() % 65536);
  let best = readBest();
  let last = performance.now();
  let due = 0;

  const flap = () => {
    state = game.flap(state);
  };
  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    window.focus();
    flap();
  });
  addEventListener("keydown", (event) => {
    if (event.repeat || (event.code !== "Space" && event.code !== "ArrowUp")) return;
    event.preventDefault();
    flap();
  });

  const showBest = () => {
    note.textContent = best > 0 ? `Best: ${best}` : "Fly between the dango.";
  };
  showBest();

  const frame = (now: number) => {
    due = Math.min(due + now - last, 100);
    last = now;
    for (; due >= STEP; due -= STEP) state = game.tick(state);
    const score = game.draw(state);
    if (score > best) {
      best = score;
      saveBest(best);
      showBest();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

const canvas = document.querySelector("canvas");
const note = document.getElementById("note");
if (canvas && note)
  run(canvas, note).catch((error: unknown) => {
    console.error(error);
    note.textContent =
      "The game did not start. It needs a browser that has WebAssembly with garbage collection.";
  });
