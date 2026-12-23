// Mochi, the corgi with a rocket. The model looks along +x, with y up. The pose
// comes from game.mochi, one number for each joint.
uniform float uPitch;   // nose up, radians
uniform float uStretch; // 1 at rest; more is longer and thinner
uniform float uNod;     // the head against the body, nose up
uniform float uTilt;    // the head to one side, radians
uniform float uEars;    // 0 up, 1 folded back
uniform float uFlop;    // 0 up, 1 out to the sides
uniform float uTwitch;  // the near ear alone, 0 to 1
uniform float uReach;   // the front legs: 0 forward, less is down, radians
uniform float uTrail;   // the hind legs: 0 straight back, more is down, radians
uniform float uSpread;  // the four legs out to the sides, radians
uniform float uPaddle;  // the legs of the two sides apart, -1 to 1
uniform float uTail;    // 0 level, 1 up
uniform float uWag;     // -1 to 1
uniform float uBlink;   // 1: closed
uniform float uMouth;   // 0 closed, 1 open

const float YAW = 0.66;
const float HEAD = 1.12;

vec3 toBody(vec3 p) {
  p -= uCenter;
  p.xy = turn(uPitch) * p.xy;
  p.xz = turn(YAW) * p.xz;
  p.x /= uStretch;
  p.yz *= sqrt(uStretch);
  return p + vec3(2.0, 3.0, 0.0);
}
vec3 toHead(vec3 b) {
  vec3 h = (b - vec3(20.0, 17.0, 0.0)) / HEAD;
  h.xy = turn(uNod) * h.xy;
  h.xz = turn(0.46) * h.xz;
  h.zy = turn(uTilt) * h.zy;
  return h;
}
// An ear: y to the tip, x out of its open side, z to the outer edge.
vec3 toEar(vec3 h) {
  vec3 e = vec3(h.xy, abs(h.z)) - vec3(-2.0, 11.0, 11.5);
  float fold = uEars + (h.z > 0.0 ? uTwitch * 0.5 : 0.0);
  e.zy = turn(-0.34 - 0.95 * uFlop) * e.zy;
  e.xy = turn(0.06 + 0.95 * fold) * e.xy;
  e.xz = turn(0.30) * e.xz;
  // The tip is soft, so it lags behind the root.
  float up = max(e.y, 0.0);
  e.x += 0.012 * fold * up * up;
  return e;
}
// A leg: x to the toes, y to the back of the paw. The front legs and the hind
// legs are the same leg, and the hind ones look back.
vec3 toArm(vec3 b) {
  float side = b.z > 0.0 ? 1.0 : -1.0;
  vec3 l = vec3(b.xy, abs(b.z)) - vec3(11.0, -9.0, 10.5);
  l.xy = turn(uReach + uPaddle * side * 0.22) * l.xy;
  l.xz = turn(0.10 + uSpread) * l.xz;
  return l;
}
vec3 toLeg(vec3 b) {
  float side = b.z > 0.0 ? 1.0 : -1.0;
  vec3 l = vec3(b.xy, abs(b.z)) - vec3(-22.0, -11.0, 10.0);
  l.x = -l.x;
  l.xy = turn(uPaddle * side * 0.22 - uTrail) * l.xy;
  l.xz = turn(0.06 + uSpread * 0.7) * l.xz;
  return l;
}
// The rocket: x to its nose.
const vec3 ROCKET = vec3(-14.0, 21.0, 0.0);
vec3 toRocket(vec3 b) {
  vec3 r = b - ROCKET;
  r.xy = turn(0.20) * r.xy;
  return r;
}

float headPart(vec3 h) {
  vec3 m = vec3(h.xy, abs(h.z));
  float d = ellipsoid(h, vec3(18.5, 17.0, 19.5));
  d = join(d, ellipsoid(m - vec3(3.0, -6.5, 9.5), vec3(12.5, 10.5, 11.0)), 6.0);
  d = join(d, ellipsoid(h - vec3(14.5, -5.5, 0.0), vec3(8.6, 6.8, 9.0)), 5.0);
  // Tufts at the cheeks.
  d = join(d, capsule(m, vec3(-2.0, -7.0, 17.0), vec3(-6.5, -10.5, 20.5), 4.0, 1.0), 4.0);
  return d;
}
// The outline of an ear: a leaf between two arcs, with a rounder outer edge.
float earLeaf(vec3 e) {
  vec2 v = vec2(e.z, e.y - 9.5);
  float outer = length(v + vec2(8.6, 0.0)) - 18.4;
  float inner = length(v - vec2(13.2, 0.0)) - 21.0;
  return -join(-outer, -inner, 1.8);
}
float earPart(vec3 e) {
  float leaf = earLeaf(e);
  // The edges curl to the front, and the root is thicker than the tip.
  float x = e.x - 0.030 * e.z * e.z;
  float thick = mix(2.4, 0.5, clamp(e.y / 24.0, 0.0, 1.0));
  vec2 w = vec2(leaf + 1.6, abs(x) - thick);
  float d = length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 1.6;
  return carve(d, max(leaf + 2.6, 1.0 - x), 1.6) * 0.8;
}
float tailPart(vec3 b) {
  vec3 root = vec3(-30.0, -2.0, 0.0);
  vec3 bend = vec3(-41.0, -3.0 + uTail * 6.0, uWag * 4.0);
  vec3 tip = vec3(-52.0, 3.0 + uTail * 17.0, uWag * 11.0);
  float d = capsule(b, root, bend, 5.0, 7.4);
  return join(d, capsule(b, bend, tip, 7.4, 1.6), 3.0);
}
float legPart(vec3 l, float reach) {
  float d = capsule(l, vec3(-1.0, 0.0, 0.0), vec3(reach, 0.0, 0.0), 7.0, 5.2);
  vec3 paw = l - vec3(reach + 3.5, 0.0, 0.0);
  d = join(d, ellipsoid(paw, vec3(6.0, 5.0, 6.2)), 2.5);
  // Three toes, with a groove between them.
  vec3 toe = vec3(paw.x - 4.2, paw.y + 0.6, abs(paw.z));
  float toes = min(length(toe - vec3(0.9, 0.0, 0.0)) - 3.0, length(toe - vec3(0.0, 0.0, 3.9)) - 2.7);
  return join(d, toes, 0.9);
}
float limbPart(vec3 b) { return min(legPart(toArm(b), 13.0), legPart(toLeg(b), 9.0)); }
float torsoPart(vec3 b) {
  float d = ellipsoid(b - vec3(-8.0, -3.0, 0.0), vec3(26.0, 16.0, 16.0));
  d = join(d, ellipsoid(b - vec3(10.0, -3.0, 0.0), vec3(16.0, 16.5, 16.0)), 8.0);
  // The thighs.
  return join(d, ellipsoid(vec3(b.xy, abs(b.z)) - vec3(-19.0, -6.0, 8.5), vec3(12.5, 12.0, 9.5)), 4.0);
}
// The outline of the shell in the plane of x and the distance from the axis.
float shellPart(vec2 q) {
  float bend = q.x > 0.0 ? 8.5 : 4.0;
  vec2 w = vec2(abs(q.x) - 16.0, q.y - 10.5) + bend;
  return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - bend;
}
float bandPart(vec2 q) {
  vec2 w = abs(vec2(abs(q.x + 1.0) - 8.0, q.y - 10.4)) - vec2(0.9, 0.3);
  return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 0.6;
}
float bellPart(vec2 q) {
  float wide = mix(4.6, 7.6, clamp((-q.x - 15.0) / 7.0, 0.0, 1.0));
  return max(abs(q.y - wide) - 1.0, abs(q.x + 19.0) - 4.0) * 0.9;
}
// Three swept fins with round edges: one to the viewer, one up, one hidden.
float finPart(vec3 r) {
  float at = mod(atan(r.z, r.y) - 1.72 + TAU / 6.0, TAU / 3.0) - TAU / 6.0;
  vec2 f = length(r.yz) * vec2(cos(at), sin(at));
  vec2 plan = abs(vec2(r.x + 10.0 + (f.x - 10.0) * 0.75, f.x - 12.5)) - vec2(5.2, 7.5) + 3.4;
  float leaf = length(max(plan, 0.0)) + min(max(plan.x, plan.y), 0.0) - 3.4;
  vec2 w = vec2(leaf + 1.3, abs(f.y) - 0.2);
  return (length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 1.3) * 0.75;
}
float rocketPart(vec3 r) {
  // Far from the rocket, a ball round it is enough.
  float ball = length(r + vec3(3.0, 0.0, 0.0)) - 26.0;
  if (ball > 4.0) return ball;
  vec2 q = vec2(r.x, length(r.yz));
  float d = min(shellPart(q), min(bandPart(q), bellPart(q)));
  d = min(d, join(length(vec2(r.x - 16.5, q.y)) - 3.4, shellPart(q), 1.0));
  return min(d, finPart(r));
}
// The harness: over the shoulder, behind the front leg, and round the belly.
float strapPart(vec3 b, float torso) {
  float band = min(abs(b.x - 3.5 + 0.40 * b.y), min(abs(b.x - 15.0 + 0.85 * b.y), abs(b.x + 5.0 - 0.45 * b.y)));
  return max(torso - 1.1, (band - 1.8) * 0.75);
}
float eyePart(vec3 h) {
  vec3 m = vec3(h.xy, abs(h.z)) - vec3(15.0, 1.6, 8.6);
  // A closed eye is a happy arc.
  m.y += uBlink * (m.z * m.z * 0.16 - 0.8);
  return ellipsoid(m, vec3(2.6, mix(5.0, 0.8, uBlink), 3.9));
}
float nosePart(vec3 h) { return ellipsoid(h - vec3(22.8, -2.4, 0.0), vec3(2.8, 2.4, 3.6)); }
float mouthPart(vec3 h) {
  if (uMouth < 0.05) return 1e3;
  // The corners go up, so that an open mouth is a smile.
  return ellipsoid(h - vec3(19.5, -9.3 - 1.3 * uMouth + min(h.z * h.z, 30.0) * 0.07, 0.0),
    vec3(6.0, 0.7 + 3.0 * uMouth, 2.8 + 2.4 * uMouth));
}

float tonguePart(vec3 h) {
  if (uMouth < 0.05) return 1e3;
  return ellipsoid(h - vec3(15.4, -10.2 - 3.2 * uMouth, 0.0), vec3(5.4, 1.7, 3.2));
}

float map(vec3 p) {
  vec3 b = toBody(p);
  vec3 h = toHead(b);
  float torso = torsoPart(b);
  float fur = join(torso, limbPart(b), 5.0);
  fur = join(fur, tailPart(b), 4.0);
  float head = join(headPart(h), earPart(toEar(h)), 3.0);
  fur = join(fur, carve(head, mouthPart(h), 1.0) * HEAD, 5.0);
  float d = min(fur, min(strapPart(b, torso), rocketPart(toRocket(b))));
  d = min(d, min(eyePart(h), nosePart(h)));
  d = min(d, tonguePart(h));
  return d / max(uStretch, 1.0);
}

const vec3 ORANGE = vec3(0.84, 0.30, 0.065);
const vec3 CREAM = vec3(0.97, 0.84, 0.70);

vec3 paint(vec3 p, vec3 n, vec3 rd, float open) {
  vec3 b = toBody(p);
  vec3 h = toHead(b);
  vec3 r = toRocket(b);
  vec3 e = toEar(h);
  float torso = torsoPart(b);
  float limb = limbPart(b);
  float tail = tailPart(b);
  float ear = earPart(e);
  float head = headPart(h);
  float rocket = rocketPart(r);
  float eye = eyePart(h);
  float nose = nosePart(h);
  float strap = strapPart(b, torso);
  float fur = min(min(torso, limb), min(tail, min(ear, head)));

  if (min(eye, nose) < 0.3) {
    vec3 c = shade(rgb(0.13, 0.07, 0.11), p, n, rd, open, 1.0, 0.1);
    // Two lights in each eye keep it alive.
    vec3 m = vec3(h.xy, abs(h.z)) - vec3(17.0, 3.6, h.z > 0.0 ? 7.4 : 9.6);
    float spark = 1.0 - smoothstep(1.3, 1.7, length(m.yz));
    spark = max(spark, 0.7 * (1.0 - smoothstep(0.6, 1.0, length(m.yz + vec2(4.2, -1.8)))));
    return c + vec3(1.1) * spark * (1.0 - uBlink) * step(eye, nose);
  }
  if (rocket < min(fur, strap) - 0.05) {
    vec2 q = vec2(r.x, length(r.yz));
    float shell = min(shellPart(q), length(vec2(r.x - 16.5, q.y)) - 3.4);
    float band = bandPart(q);
    float bell = bellPart(q);
    float fin = finPart(r);
    vec3 c = rgb(0.76, 0.75, 0.89);
    if (r.x > 15.2) c = rgb(0.90, 0.87, 0.95);
    if (fin < shell) c = rgb(0.58, 0.51, 0.78);
    if (band < min(shell, fin)) c = rgb(0.95, 0.63, 0.44);
    if (bell < min(shell, fin)) c = r.x < -21.4 ? rgb(0.95, 0.63, 0.44) : rgb(0.44, 0.38, 0.58);
    // The steamed bun on the side to the viewer: a round body, a knot, three folds.
    if (shell < min(fin, band)) {
      vec2 bun = vec2(r.x - 0.5, 10.5 * (1.08 - atan(r.z, r.y)));
      float body = length(bun * vec2(0.92, bun.y > 0.0 ? 1.0 : 1.18)) - 4.9;
      body = join(body, length(bun - vec2(0.0, 4.9)) - 1.3, 1.6);
      float fold = abs(abs(bun.x) - 0.42 * (4.6 - bun.y)) * step(0.3, bun.y);
      fold = min(fold, abs(bun.x)) + 9.0 * step(bun.y, 1.2);
      vec3 dough = mix(rgb(0.72, 0.56, 0.56), rgb(1.0, 0.96, 0.89), smoothstep(0.25, 0.65, fold));
      dough = mix(dough, rgb(0.62, 0.50, 0.62), smoothstep(-0.9, -0.3, body));
      c = mix(c, dough, 1.0 - smoothstep(-0.2, 0.3, body));
    }
    vec3 lit = shade(c, p, n, rd, open, 0.75, 0.1);
    if (r.x < -17.0 && q.y < 6.6) lit += rgb(1.0, 0.55, 0.2) * 1.2;
    return lit;
  }
  if (strap < min(torso, min(limb, min(head, ear))) - 0.4)
    return shade(rgb(0.62, 0.55, 0.81), p, n, rd, open, 0.3, 0.2);
  if (mouthPart(h) < 0.4) {
    float tongue = 1.0 - smoothstep(0.1, 0.5, tonguePart(h));
    return shade(mix(rgb(0.38, 0.10, 0.16), rgb(0.95, 0.47, 0.50), tongue), p, n, rd, 0.8, 0.4, 0.3);
  }

  // The coat: orange, with a cream face, belly, paws and tip of the tail.
  float hair = noise(vec2(b.x * 0.9 + b.z * 0.5, b.y * 0.9 - b.z * 0.4) * vec2(0.7, 1.6)) - 0.5;
  float ragged = hair * 2.4;
  float cream = 0.0;
  if (min(head, ear) < min(torso, min(limb, tail))) {
    if (ear < head) {
      float front = step(0.0, e.x - 0.030 * e.z * e.z);
      float inside = smoothstep(-2.0, -3.0, earLeaf(e)) * front;
      vec3 c = mix(ORANGE, rgb(0.98, 0.64, 0.62), inside);
      // Fluff grows out of the root of the ear.
      float tuft = noise(vec2(e.z * 1.1 + e.y * 0.25, e.y * 0.12)) * 7.0 + noise(vec2(e.z * 3.0, 4.0)) * 2.0;
      c = mix(c, CREAM, front * (1.0 - smoothstep(-1.4, 1.4, e.y - 1.5 - tuft + abs(e.z + 1.0) * 0.5)));
      return shade(c, p, n, rd, open, 0.04, 0.5);
    }
    float side = abs(h.z);
    float blaze = 1.0 - smoothstep(-0.7, 0.7, side - mix(2.4, 5.5, smoothstep(15.0, -2.0, h.y)) - ragged * 0.3);
    blaze *= step(0.0, h.x);
    float mask = 1.0 - smoothstep(-0.9, 0.9, h.y + 3.4 + ragged * 0.5 - 4.0 * smoothstep(9.0, 2.0, side) + side * 0.10);
    float brow = 1.0 - smoothstep(-0.4, 0.4, length((vec2(side, h.y) - vec2(8.4, 9.8)) * vec2(0.7, 1.1)) - 1.7);
    cream = max(max(blaze, mask), brow * step(0.0, h.x));
    vec3 c = mix(ORANGE, CREAM, cream);
    float blush = 1.0 - smoothstep(1.5, 4.8, length(vec2(side, h.y) - vec2(13.6, -4.6)));
    c = mix(c, rgb(0.99, 0.55, 0.52), blush * 0.75 * step(0.0, h.x));
    // The line of a smile, up to the nose in the middle.
    float smile = abs(h.y + 8.6 - (side - 3.2) * (side - 3.2) * 0.12) - 0.30;
    c = mix(c, rgb(0.34, 0.15, 0.19), 0.9 * (1.0 - smoothstep(0.0, 0.5, smile)) * step(side, 7.4) * step(10.0, h.x));
    return shade(c * (1.0 + hair * 0.16), p, normalize(n + hair * 0.10), rd, open, 0.05, 0.45);
  }
  if (tail < min(torso, limb)) cream = smoothstep(-1.0, 1.0, -b.x - 45.0 + ragged);
  else if (limb < torso) {
    vec3 arm = toArm(b);
    vec3 leg = toLeg(b);
    bool isArm = legPart(arm, 13.0) < legPart(leg, 9.0);
    vec3 l = isArm ? arm : leg;
    vec3 paw = l - vec3(isArm ? 16.5 : 12.5, 0.0, 0.0);
    cream = smoothstep(-1.0, 1.0, paw.x + 6.5 + ragged);
    // The pads below the paw: a big one, and one on each toe.
    float pad = length((paw.xz - vec2(-0.4, 0.0)) * vec2(1.0, 0.8)) - 2.3;
    pad = min(pad, length(vec2(paw.x - 5.6, abs(abs(paw.z) - 1.9) - 1.9)) - 1.3);
    if (paw.y < -2.0)
      return shade(mix(mix(ORANGE, CREAM, cream), rgb(0.97, 0.58, 0.58), 1.0 - smoothstep(-0.3, 0.3, pad)), p, n, rd, open, 0.05, 0.45);
  }
  else cream = max(1.0 - smoothstep(-1.2, 1.2, b.y + 11.0 + ragged), smoothstep(-1.2, 1.2, b.x - 14.0 + ragged));
  return shade(mix(ORANGE, CREAM, cream) * (1.0 + hair * 0.18), p, normalize(n + hair * 0.12), rd, open, 0.05, 0.45);
}
