/** The GPU under the game: `game.mochi` imports each function that `createStage` gives. */
import flakesFragment from "./shaders/flakes.frag?raw";
import flakesVertex from "./shaders/flakes.vert?raw";
import flame from "./shaders/flame.frag?raw";
import gate from "./shaders/gate.glsl?raw";
import label from "./shaders/label.frag?raw";
import lantern from "./shaders/lantern.glsl?raw";
import mochi from "./shaders/mochi.glsl?raw";
import quad from "./shaders/quad.vert?raw";
import scene from "./shaders/scene.frag?raw";
import shapes from "./shaders/shapes.glsl?raw";
import skewer from "./shaders/skewer.glsl?raw";
import solid from "./shaders/solid.glsl?raw";
import star from "./shaders/star.glsl?raw";
import world from "./shaders/world.glsl?raw";

/** The stage of the rules: 360 by 640 units, with y down. The water is at `WATER`. */
const WIDTH = 360;
const HEIGHT = 640;
const WATER = 560;
/** The sizes of the arrays in `world.glsl`. */
const RINGS = 10;
const POSTS = 3;
/** Far outside the stage, for an array entry that is not in use. */
const NOWHERE = -9999;
const MAX_PIXELS_HIGH = 1280;
const SLOW_FRAME = 24;
/** How far the nose of the rocket points above the back of Mochi, as the camera sees it. */
const ROCKET_TILT = 0.25;
const FONT = '800 96px ui-rounded, "Arial Rounded MT Bold", Outfit, system-ui, sans-serif';
/** Pixels of a letter texture that the distance covers on each side of an edge. */
const REACH = 13;

type Values = Readonly<Record<string, number | readonly number[]>>;
type Program = {
  readonly program: WebGLProgram;
  readonly at: Map<string, WebGLUniformLocation | null>;
  frame: number;
};
type Letters = { readonly texture: WebGLTexture; readonly width: number; readonly height: number };

const fragment = (...parts: readonly string[]): string =>
  ["#version 300 es", world, ...parts].join("\n");
const sculpted = (piece: string): string => fragment("uniform vec3 uCenter;", shapes, piece, solid);

const compile = (gl: WebGL2RenderingContext, vertex: string, source: string): Program => {
  const program = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, source],
  ] as const) {
    const shader = gl.createShader(kind);
    if (shader === null) throw new Error("the GPU is not available");
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? "a shader did not compile");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return { program, at: new Map(), frame: -1 };
};

/**
 * Draws `text` as a distance to its edges: mid grey on an edge, white inside.
 * Strokes from wide to narrow make the steps, outside first and then inside.
 */
const drawLetters = (text: string): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("no 2D canvas");
  ctx.font = FONT;
  canvas.width = Math.ceil(ctx.measureText(text).width) + REACH * 4;
  canvas.height = 96 + REACH * 4;
  const inside = document.createElement("canvas");
  inside.width = canvas.width;
  inside.height = canvas.height;
  const inner = inside.getContext("2d");
  if (inner === null) throw new Error("no 2D canvas");
  for (const layer of [ctx, inner]) {
    layer.font = FONT;
    layer.textAlign = "center";
    layer.textBaseline = "middle";
    layer.lineJoin = "round";
  }
  const x = canvas.width / 2;
  const y = canvas.height / 2;
  const grey = (level: number) => `rgb(${level} ${level} ${level})`;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  inner.fillStyle = "#fff";
  inner.fillText(text, x, y);
  inner.globalCompositeOperation = "source-atop";
  for (let far = REACH; far > 0; far -= 0.5) {
    const step = (far / REACH) * 127;
    ctx.lineWidth = far * 2;
    ctx.strokeStyle = grey(128 - step);
    ctx.strokeText(text, x, y);
    inner.lineWidth = far * 2;
    inner.strokeStyle = grey(128 + step);
    inner.strokeText(text, x, y);
  }
  ctx.drawImage(inside, 0, 0);
  return canvas;
};

export const createStage = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (context === null) throw new Error("no WebGL 2");
  const gl = context;
  // A phone can take the GPU away from a page that is in the background.
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => location.reload());

  const programs = {
    scene: compile(gl, quad, fragment(scene)),
    mochi: compile(gl, quad, sculpted(mochi)),
    skewer: compile(gl, quad, sculpted(skewer)),
    gate: compile(gl, quad, sculpted(gate)),
    lantern: compile(gl, quad, sculpted(lantern)),
    star: compile(gl, quad, sculpted(star)),
    flame: compile(gl, quad, fragment(flame)),
    label: compile(gl, quad, fragment(label)),
    flakes: compile(
      gl,
      flakesVertex.replace("WORLD", () => world),
      fragment(flakesFragment),
    ),
  };
  gl.bindVertexArray(gl.createVertexArray());
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const letters = new Map<string, Letters>();
  const pose: Record<string, number> = {};
  let rings: readonly number[] = [];
  let posts: readonly number[] = [];
  let shared: Values = {};
  let frame = 0;
  let quality = 1;
  let last = performance.now();
  let average = 16;

  const set = (target: Program, values: Values): void => {
    for (const [name, value] of Object.entries(values)) {
      const { program, at } = target;
      if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name));
      const place = at.get(name) ?? null;
      if (typeof value === "number") gl.uniform1f(place, value);
      else if (name === "uPosts") gl.uniform1fv(place, value);
      else if (value.length === 2) gl.uniform2fv(place, value);
      else gl.uniform3fv(place, value);
    }
  };
  const use = (target: Program, values: Values): void => {
    gl.useProgram(target.program);
    if (target.frame !== frame) {
      target.frame = frame;
      set(target, shared);
    }
    set(target, values);
  };
  const draw = (target: Program, values: Values): void => {
    use(target, values);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  /** A piece and, below it, its image in the water. */
  const place = (target: Program, values: Values): void => {
    draw(target, { ...values, uMirror: 1 });
    draw(target, { ...values, uMirror: 0 });
  };

  const resize = (): void => {
    const high = Math.min(canvas.clientHeight * devicePixelRatio, MAX_PIXELS_HIGH) * quality;
    const height = Math.max(Math.round(high), 320);
    if (canvas.height === height) return;
    canvas.height = height;
    canvas.width = Math.round((height * WIDTH) / HEIGHT);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  /** Fewer pixels for a GPU that cannot keep up. */
  const adapt = (now: number): void => {
    average += (Math.min(now - last, 100) - average) * 0.04;
    last = now;
    if (frame < 60 || average < SLOW_FRAME || quality < 0.4) return;
    quality *= 0.8;
    average = 16;
  };

  const lettersOf = (text: string): Letters => {
    const known = letters.get(text);
    if (known) return known;
    const image = drawLetters(text);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const made = { texture, width: image.width, height: image.height };
    letters.set(text, made);
    // The score makes a new text for each point, so the oldest texts go.
    const [oldest] = letters;
    if (letters.size > 24 && oldest) {
      gl.deleteTexture(oldest[1].texture);
      letters.delete(oldest[0]);
    }
    return made;
  };

  return {
    ring: (x: number, age: number, strength: number) => {
      rings = [...rings, x, age / 60, strength];
    },
    post: (x: number) => {
      posts = [...posts, x];
    },
    scene: (travel: number) => {
      const now = performance.now();
      frame += 1;
      adapt(now);
      resize();
      shared = {
        uTime: (now / 1000) % 3600,
        uTravel: travel,
        uPixel: HEIGHT / canvas.height,
        uRings: Array.from({ length: RINGS * 3 }, (_, i) => rings[i] ?? 0),
        uPosts: Array.from({ length: POSTS }, (_, i) => posts[i] ?? NOWHERE),
      };
      rings = [];
      posts = [];
      // The quad has a margin for the pieces; the scene does without it.
      const half = [WIDTH / 2 / 1.06, HEIGHT / 2 / 1.06];
      draw(programs.scene, {
        uCenter: [WIDTH / 2, WATER - HEIGHT / 2, 0],
        uHalf: half,
        uMirror: 0,
      });
    },
    gate: (x: number, z: number) => {
      place(programs.gate, { uCenter: [x, 75, z], uHalf: [104, 100], uDepth: 14 });
    },
    lantern: (x: number, z: number, flicker: number) => {
      place(programs.lantern, {
        uCenter: [x, 14, z],
        uHalf: [22, 22],
        uDepth: 22,
        uFlicker: flicker,
      });
    },
    skewer: (
      x: number,
      top: number,
      bottom: number,
      fright: number,
      shake: number,
      lookY: number,
    ) => {
      place(programs.skewer, {
        uCenter: [x, WATER - HEIGHT / 2, 0],
        uHalf: [34, HEIGHT / 2],
        uDepth: 30,
        uTop: WATER - top,
        uBottom: WATER - bottom,
        uFright: fright,
        uShake: shake,
        uLook: [112, WATER - lookY, 0],
      });
    },
    pose: (joint: string, value: number) => {
      pose[`u${joint}`] = value;
    },
    mochi: (x: number, y: number) => {
      const uCenter = [x, WATER - y, 0];
      const power = pose.uPower ?? 0;
      if (power > 0) {
        const pitch = pose.uPitch ?? 0;
        // The nozzle in the plane of the stage, turned with Mochi.
        const [back, up] = [-29, 14];
        const nozzle = [
          x + back * Math.cos(pitch) - up * Math.sin(pitch),
          WATER - y + back * Math.sin(pitch) + up * Math.cos(pitch),
          0,
        ];
        draw(programs.flame, {
          uCenter: nozzle,
          uHalf: [60, 60],
          uPitch: pitch + ROCKET_TILT,
          uPower: power,
          uMirror: 0,
        });
      }
      place(programs.mochi, { ...pose, uCenter, uHalf: [66, 62], uDepth: 58 });
    },
    star: (x: number, y: number, z: number, size: number, spin: number) => {
      draw(programs.star, {
        uCenter: [x, WATER - y, z],
        uHalf: [size * 1.1, size * 1.1],
        uDepth: size,
        uSize: size,
        uSpin: spin,
        uMirror: 0,
      });
    },
    splash: (x: number, age: number) => {
      use(programs.flakes, { uDrops: 1, uSplash: [x, age / 60] });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 46);
    },
    petals: () => {
      if (calm.matches) return;
      use(programs.flakes, { uDrops: 0 });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 34);
    },
    label: (text: string, x: number, y: number, size: number, wave: number) => {
      const { texture, width, height } = lettersOf(text);
      const unit = size / 96;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      draw(programs.label, {
        uCenter: [x, WATER - y, 0],
        uHalf: [(width * unit) / 2, (height * unit) / 2],
        uReach: REACH * unit,
        uWave: wave,
        uMirror: 0,
      });
    },
  };
};
