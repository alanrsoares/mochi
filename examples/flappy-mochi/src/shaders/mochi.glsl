// Mochi, the corgi with a rocket. The model looks along +x, with y up. The pose
// comes from game.mochi, one number for each joint.
uniform float uPitch;   // nose up, radians
uniform float uStretch; // 1 at rest; more is longer and thinner
uniform float uNod;     // the head against the body
uniform float uEars;    // 0 up, 1 folded back
uniform float uWag;     // -1 to 1
uniform float uPaddle;  // -1 to 1
uniform float uBlink;   // 1: closed
uniform float uMouth;   // 0 closed, 1 open
uniform float uDazed;   // 1 after a crash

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
  h.xz = turn(0.34) * h.xz;
  return h;
}
vec3 toEar(vec3 h) {
  vec3 e = vec3(h.xy, abs(h.z)) - vec3(-3.0, 12.5, 11.5);
  e.zy = turn(0.42 + 0.25 * uEars) * e.zy;
  e.xy = turn(-0.12 - 0.9 * uEars) * e.xy;
  return e;
}
vec3 toRocket(vec3 b) {
  vec3 r = b - vec3(-15.0, 20.0, 0.0);
  r.xy = turn(0.16) * r.xy;
  return r;
}

float headPart(vec3 h) {
  vec3 m = vec3(h.xy, abs(h.z));
  float d = ellipsoid(h, vec3(18.5, 17.0, 19.5));
  d = join(d, ellipsoid(m - vec3(3.0, -6.5, 9.5), vec3(12.5, 10.5, 11.0)), 6.0);
  d = join(d, ellipsoid(h - vec3(14.5, -5.5, 0.0), vec3(8.6, 6.8, 9.0)), 5.0);
  // Tufts at the cheeks.
  d = join(d, capsule(m, vec3(-2.0, -7.0, 17.0), vec3(-6.0, -11.0, 22.0), 4.0, 0.8), 4.0);
  return d;
}
float earPart(vec3 e) {
  vec3 q = vec3(e.x * 1.7, e.yz);
  float d = capsule(q, vec3(0.0), vec3(0.0, 18.0, 0.0), 9.2, 2.6) / 1.7;
  return carve(d, ellipsoid(e - vec3(5.8, 8.0, 0.0), vec3(4.6, 12.5, 5.8)), 1.5);
}
float tailPart(vec3 b) {
  float d = capsule(b, vec3(-30.0, 1.0, 0.0), vec3(-45.0, 3.0, uWag * 6.0), 5.0, 7.6);
  return join(d, capsule(b, vec3(-45.0, 3.0, uWag * 6.0), vec3(-56.0, 15.0, uWag * 13.0), 7.4, 1.2), 5.0);
}
float limbPart(vec3 b) {
  float side = b.z > 0.0 ? 1.0 : -1.0;
  float kick = uPaddle * side;
  vec3 m = vec3(b.xy, abs(b.z));
  float d = capsule(m, vec3(13.0, -10.0, 11.0), vec3(27.0 + kick * 2.5, -19.0 + kick * 3.0, 14.0), 6.6, 5.2);
  d = join(d, ellipsoid(m - vec3(30.0 + kick * 2.5, -19.5 + kick * 3.0, 14.0), vec3(6.6, 5.0, 5.8)), 3.0);
  d = min(d, ellipsoid(m - vec3(-19.0, -7.0, 9.0), vec3(13.0, 12.0, 9.0)));
  d = join(d, capsule(m, vec3(-24.0, -13.0, 11.0), vec3(-37.0 - kick * 2.0, -20.0 - kick * 2.5, 12.0), 6.0, 5.0), 4.0);
  return d;
}
float torsoPart(vec3 b) {
  float d = ellipsoid(b - vec3(-8.0, -3.0, 0.0), vec3(27.0, 16.5, 16.5));
  return join(d, ellipsoid(b - vec3(10.0, -3.0, 0.0), vec3(16.0, 16.5, 16.0)), 8.0);
}
float rocketPart(vec3 r) {
  vec3 q = vec3(r.x, length(r.yz), 0.0);
  float shell = capsule(r, vec3(-12.0, 0.0, 0.0), vec3(9.0, 0.0, 0.0), 10.0, 9.0);
  float d = max(shell, -(r.x + 17.0));
  // Bands round the shell.
  d = min(d, length(vec2(min(abs(r.x + 9.0), abs(r.x - 9.0)), q.y - 9.6)) - 1.1);
  // The nozzle.
  float bell = max(abs(q.y - mix(4.5, 7.0, clamp((-r.x - 16.0) / 7.0, 0.0, 1.0))) - 1.0, abs(r.x + 19.5) - 3.8);
  d = min(d, bell);
  // Four fins.
  vec2 a = abs(r.yz);
  a = a.x > a.y ? a : a.yx;
  float fin = max(max(abs(a.y) - 1.0, a.x - 19.0 - (r.x + 13.0) * 0.35), max(-(r.x + 23.0 + (a.x - 10.0) * 0.4), r.x + 4.0 + (a.x - 10.0) * 0.9));
  return min(d, fin * 0.8);
}
float strapPart(vec3 b, float torso) {
  return max(torso - 1.0, (abs(b.x - 4.0 + 0.45 * b.y) - 2.2) * 0.85);
}
float eyePart(vec3 h) {
  vec3 m = vec3(h.xy, abs(h.z)) - vec3(15.0, 1.6, 8.6);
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
  float head = join(headPart(h), earPart(toEar(h)), 2.5);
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
    float round_ = length(r.yz);
    vec3 c = rgb(0.72, 0.70, 0.86);
    float copper = min(abs(r.x + 9.0), abs(r.x - 9.0));
    if (copper < 1.3 && round_ > 9.0) c = rgb(0.93, 0.62, 0.42);
    if (round_ > 10.6 && r.x < -2.0) c = rgb(0.56, 0.50, 0.76);
    if (r.x < -16.6 && round_ < 9.0) c = rgb(0.36, 0.32, 0.48);
    // The steamed bun on the side.
    vec2 bun = r.xy - vec2(0.0, 2.6);
    if (r.z > 0.0) {
      float cover = 1.0 - smoothstep(4.6, 5.0, length(bun * vec2(0.86, 1.05)));
      float fold = smoothstep(0.35, 0.75, abs(sin(atan(bun.x, bun.y - 3.4) * 5.0))) * smoothstep(0.6, 2.4, bun.y + 1.0);
      c = mix(c, mix(rgb(0.99, 0.95, 0.88), rgb(0.80, 0.68, 0.66), fold * 0.6), cover);
    }
    vec3 lit = shade(c, p, n, rd, open, 0.75, 0.1);
    if (r.x < -17.0 && round_ < 7.0) lit += rgb(1.0, 0.55, 0.2) * 1.2;
    return lit;
  }
  if (strap < min(torso, min(limb, min(head, ear))) - 0.4)
    return shade(rgb(0.52, 0.46, 0.72), p, n, rd, open, 0.3, 0.2);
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
      float inside = smoothstep(0.7, 0.0, ellipsoid(e - vec3(5.8, 8.0, 0.0), vec3(4.9, 12.9, 6.2)));
      vec3 c = mix(ORANGE, rgb(0.98, 0.66, 0.64), inside);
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
    // The line of a smile when the mouth is closed.
    float smile = abs(h.y + 9.4 - side * side * 0.05) - 0.35;
    c *= 1.0 - 0.75 * (1.0 - smoothstep(0.0, 0.5, smile)) * step(side, 5.5) * step(16.0, h.x) * (1.0 - uMouth);
    return shade(c * (1.0 + hair * 0.16), p, normalize(n + hair * 0.10), rd, open, 0.05, 0.45);
  }
  if (tail < min(torso, limb)) cream = smoothstep(-1.0, 1.0, b.y - 6.0 + ragged - (b.x + 50.0) * 0.6);
  else if (limb < torso) cream = 1.0 - smoothstep(-1.0, 1.0, b.y + 16.0 + ragged);
  else cream = max(1.0 - smoothstep(-1.2, 1.2, b.y + 11.0 + ragged), smoothstep(-1.2, 1.2, b.x - 14.0 + ragged));
  return shade(mix(ORANGE, CREAM, cream) * (1.0 + hair * 0.18), p, normalize(n + hair * 0.12), rd, open, 0.05, 0.45);
}
