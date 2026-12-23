// Two sticks of dango with a gap between them. The dango beside the gap have faces,
// and turn to look at Mochi.
uniform float uTop;    // the highest and lowest free point of the gap
uniform float uBottom;
uniform float uFright; // 0 smiles, 1 is afraid
uniform float uShake;  // how much the stick shakes
uniform vec3 uLook;    // where Mochi is

const float STEP = 45.0;

// The place in one ball: x, y, z from its middle, and its number from the gap.
vec4 ball(vec3 p) {
  bool above = p.y > (uTop + uBottom) * 0.5;
  float along = above ? p.y - uTop - 25.0 : uBottom - 25.0 - p.y;
  float i = max(floor(along / STEP + 0.5), 0.0);
  float y = along - i * STEP;
  float sway = uShake * sin(uTime * 34.0 - i * 1.3) * 3.0 * exp(-i * 0.3);
  return vec4(p.x - uCenter.x - sway, above ? y : -y, p.z, i);
}
float stick(vec3 p) {
  bool above = p.y > (uTop + uBottom) * 0.5;
  float along = above ? p.y - uTop : uBottom - p.y;
  float r = 3.4 * clamp((along + 13.0) / 9.0, 0.12, 1.0);
  return max(length(vec2(p.x - uCenter.x, p.z)) - r, -(along + 13.0)) * 0.9;
}
float map(vec3 p) {
  vec4 q = ball(p);
  vec3 r = vec3(25.0, 23.2, 25.0);
  r *= 1.0 + vec3(1.0, -1.2, 1.0) * uShake * 0.05 * sin(uTime * 41.0 + q.w * 2.0);
  float d = ellipsoid(q.xyz, r);
  d = join(d, ellipsoid(q.xyz - vec3(0.0, q.y > 0.0 ? STEP : -STEP, 0.0) , r), 3.0);
  bool above = p.y > (uTop + uBottom) * 0.5;
  // There is no ball in the gap.
  float edge = above ? q.y : -q.y;
  if (q.w < 0.5 && edge < 0.0) d = ellipsoid(q.xyz, r);
  return min(d, stick(p));
}

vec3 paint(vec3 p, vec3 n, vec3 rd, float open) {
  vec4 q = ball(p);
  if (stick(p) < 0.2 && length(q.xz) < 5.0)
    return shade(rgb(0.86, 0.66, 0.42) * (0.9 + 0.2 * noise(vec2(p.y * 0.4, q.x * 2.0))), p, n, rd, open, 0.15, 0.2);

  float kind = mod(q.w, 3.0);
  vec3 c = kind < 0.5 ? rgb(0.98, 0.62, 0.70) : kind < 1.5 ? rgb(0.93, 0.87, 0.82) : rgb(0.62, 0.78, 0.46);
  // Leaf in the green, and a little flour on all of them.
  float speck = noise(q.xy * 1.3 + q.w * 7.0);
  if (kind > 1.5) c *= 1.0 - 0.28 * smoothstep(0.72, 0.82, speck);
  float flour = smoothstep(0.45, 0.8, fbm(q.xy * 0.09 + q.w * 3.0)) * smoothstep(0.0, 0.8, n.y);
  c = mix(c, vec3(0.94, 0.90, 0.88), flour * 0.45);

  float ink = 0.0;
  float glint = 0.0;
  if (q.w < 0.5) {
    vec3 look = normalize(uLook - (p - q.xyz) + vec3(0.0, 0.0, 150.0));
    vec3 f = normalize(q.xyz);
    f.xz = turn(-clamp(atan(look.x, look.z), -0.75, 0.75)) * f.xz;
    f.yz = turn(-asin(clamp(look.y, -0.45, 0.45))) * f.yz;
    if (f.z > 0.0) {
      vec2 s = vec2(abs(f.x), f.y);
      float blush = 1.0 - smoothstep(0.05, 0.17, length((s - vec2(0.56, -0.13)) * vec2(1.0, 1.4)));
      c = mix(c, rgb(0.97, 0.36, 0.46), blush * 0.65);
      float open_ = step(mod(uTime + uCenter.x * 0.001, 3.4), 3.25);
      vec2 eye = (s - vec2(0.29, 0.07)) / vec2(0.082, mix(0.014, mix(0.122, 0.145, uFright), open_));
      ink = 1.0 - smoothstep(0.9, 1.06, length(eye));
      glint = 1.0 - smoothstep(0.030, 0.040, length(vec2(f.x, f.y) - vec2(f.x > 0.0 ? 0.265 : -0.315, 0.125)));
      float smile = abs(f.y + 0.15 - f.x * f.x * 4.0) - 0.018;
      smile = max(smile, abs(f.x) - 0.12);
      float gasp = abs(length((f.xy + vec2(0.0, 0.16)) * vec2(1.1, 0.85)) - 0.025) - 0.045;
      ink = max(ink, 1.0 - smoothstep(0.0, 0.014, mix(smile, gasp, uFright)));
    }
  }
  c = mix(c, rgb(0.20, 0.10, 0.17), ink);
  return shade(c, p, n, rd, open, mix(0.42, 0.8, ink), 0.6) + vec3(1.0) * glint * ink;
}
