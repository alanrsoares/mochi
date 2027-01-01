// Runs in the page before a game, for `scripts/measure-games.ts`. It plays the game, measures
// each frame, listens to the sound, and posts one report. `__seconds` comes from the script.
(() => {
  const warmUp = 7000;
  const frames = [];
  const shots = {};
  const errors = [];
  const sound = { contexts: 0, state: "none", loudest: 0, heard: 0, samples: 0 };
  const game = { deaths: 0, best: 0 };
  const begun = performance.now();
  let phase = "warm-up";
  // A browser slows a hidden page, so only frames of a shown page count. `part` goes up at each
  // change, and a gap between two parts is no gap between frames.
  let hides = 0;
  let part = 0;
  let shownAt = 0;
  let measured = 0;
  let before;
  let wasOver = false;
  let lastKey = 0;

  addEventListener("error", (e) => errors.push(String(e.message)));
  addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
  const logError = console.error;
  console.error = (...args) => {
    errors.push(args.map(String).join(" "));
    logError(...args);
  };
  document.addEventListener("visibilitychange", () => {
    hides += document.hidden ? 1 : 0;
    part++;
    shownAt = performance.now();
  });
  navigator.wakeLock?.request("screen").catch(() => {});

  // All sound goes through an analyser, and then to the speakers.
  const connect = AudioNode.prototype.connect;
  let analyser;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
    if (!analyser) {
      sound.contexts++;
      analyser = this.context.createAnalyser();
      connect.call(analyser, to);
    }
    return connect.call(this, analyser);
  };
  setInterval(() => {
    if (!analyser) return;
    const wave = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(wave);
    const loud = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
    sound.state = analyser.context.state;
    sound.samples++;
    sound.heard += loud > 0.0001 ? 1 : 0;
    sound.loudest = Math.max(sound.loudest, loud);
  }, 250);

  // The same garden and the same dangos in each run, so that two runs compare.
  let luck = 1;
  Math.random = () => {
    luck = (luck * 48271) % 2147483647;
    return luck / 2147483647;
  };

  const press = (key, code) =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true }));
  const slowly = (time, run) => {
    if (time - lastKey < 700) return;
    lastKey = time;
    run();
  };
  const markOver = (isOver) => {
    game.deaths += isOver && !wasOver && phase === "measure" ? 1 : 0;
    wasOver = isOver;
  };

  // Snake: the shortest way to the dango around the body and the stones. The probe searches once
  // for each dango and then follows the way, because a search at each step makes frames late.
  const keys = { Up: "ArrowUp", Down: "ArrowDown", Left: "ArrowLeft", Right: "ArrowRight" };
  const ways = Object.keys(keys).map((_tag) => ({ _tag }));
  const id = ([x, y]) => x * 65536 + y;
  const wayTo = (s) => {
    const { isBlocked, nextHead } = globalThis.__rules;
    const been = new Set(s.snake.map(id));
    const queue = [{ cell: s.snake[0] }];
    let last = queue[0];
    for (let i = 0; i < queue.length && i < 1500; i++) {
      last = queue[i];
      // Without a way to the dango, the last cell is the one farthest away.
      if (id(last.cell) === id(s.food)) break;
      for (const dir of ways) {
        const cell = nextHead(last.cell, dir);
        if (been.has(id(cell)) || isBlocked(s, cell)) continue;
        been.add(id(cell));
        queue.push({ cell, dir, from: last });
      }
    }
    const turns = new Map();
    for (let at = last; at.from; at = at.from) turns.set(id(at.from.cell), at.dir._tag);
    return turns;
  };
  let seen;
  let food;
  let turns = new Map();
  const playSnake = (time) => {
    const s = globalThis.__snake?.getState();
    if (!s) return;
    game.best = Math.max(game.best, s.snake.length);
    markOver(s.status._tag === "GameOver");
    if (s.status._tag !== "Playing") return slowly(time, () => press(" ", "Space"));
    if (seen === s.snake || s.dirQueue.length > 0) return;
    seen = s.snake;
    const head = id(s.snake[0]);
    if (food !== s.food || !turns.has(head)) {
      food = s.food;
      turns = wayTo(s);
    }
    const way = turns.get(head);
    if (way && way !== s.dir._tag) press(keys[way], keys[way]);
  };

  // Flappy: the module gives each skewer and the height of Mochi to the stage, and the probe reads
  // them on the way.
  let skewers = [];
  let asksTap = false;
  let isFlappy = false;
  const instantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = (module, imports, ...rest) => {
    const { stage } = imports;
    isFlappy = true;
    const watched = {
      ...stage,
      skewer: (...args) => {
        skewers.push(args);
        return stage.skewer(...args);
      },
      label: (text, ...args) => {
        asksTap ||= String(text).startsWith("Tap");
        if (/^\d+$/.test(text)) game.best = Math.max(game.best, Number(text));
        return stage.label(text, ...args);
      },
    };
    return instantiate.call(WebAssembly, module, { ...imports, stage: watched }, ...rest);
  };
  const playFlappy = (time) => {
    const ahead = skewers.filter(([x]) => x > 70).sort((a, b) => a[0] - b[0])[0];
    markOver(asksTap);
    if (asksTap) slowly(time, () => press(" ", "Space"));
    else if (ahead && ahead[5] > (ahead[1] + ahead[2]) / 2 + 24) press(" ", "Space");
    skewers = [];
    asksTap = false;
  };

  const shoot = (name) => {
    shots[name] = document.querySelector("canvas").toDataURL("image/png");
  };
  const report = () => {
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      agent: navigator.userAgent,
      canvas: [canvas.width, canvas.height],
      pixelRatio: devicePixelRatio,
      isolated: crossOriginIsolated,
      hides,
      errors,
      gpu: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      sound,
      game,
      frames,
      shots,
    };
  };

  // A hidden page gets no frames, and then no report comes. So say it.
  let drawn = 0;
  setInterval(() => {
    if (document.hidden || drawn === 0)
      fetch("/stuck", { method: "POST", body: `${document.visibilityState} ${errors.join("; ")}` });
    drawn = 0;
  }, 6000);

  const raf = requestAnimationFrame.bind(globalThis);
  const afterFrame = (time) => {
    const at = time - begun;
    if (!shots.ready && at > 1500) return shoot("ready");
    if (at < 2000) return;
    if (phase === "warm-up" && at > warmUp) phase = "measure";
    if (phase === "measure" && measured > globalThis.__seconds * 1000) {
      phase = "done";
      shoot("play");
      fetch("/report", { method: "POST", body: JSON.stringify(report()) });
    }
    if (phase !== "done") (isFlappy ? playFlappy : playSnake)(time);
  };
  globalThis.requestAnimationFrame = (draw) =>
    raf((time) => {
      const start = performance.now();
      draw(time);
      drawn++;
      const spent = performance.now() - start;
      if (phase === "measure" && !document.hidden && performance.now() - shownAt > 1000) {
        measured += before?.part === part ? time - before.time : 0;
        before = { time, part };
        frames.push([time, spent, part, 0]);
      }
      const own = performance.now();
      const last = frames.at(-1);
      afterFrame(time);
      if (last) last[3] = performance.now() - own;
    });
})();
