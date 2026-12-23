// The far stage: a painted sunset, hills in the mist and the lake below them.
in vec2 vPlane;
in vec2 vLocal;
out vec4 outColor;

// A ridge of hills, `shift` for its place and `rough` for its trees.
float ridge(float x, float size, float rough) {
  return noise(vec2(x / size, 3.1)) + 0.45 * noise(vec2(x / size * 2.3, 7.7))
    + rough * noise(vec2(x * 0.32, 1.3));
}

vec3 sky(vec2 q, float softness) {
  vec3 c = skyGlow(q);
  vec2 v = q - SUN.xy;
  float d = length(v);

  // Painted ribbons round the sun. They wobble as they spread, and each hands
  // off softly to the next.
  vec2 origin = q + vec2(uTravel * 0.02, 0.0);
  float warp = fbm(origin * 0.0065 + vec2(uTime * 0.02, -uTime * 0.015)) - 0.5;
  float angle = atan(v.y, v.x);
  float phase = d / 58.0 + (warp * 2.2 + 0.2 * sin(angle * 5.0 + d * 0.012 + uTime * 0.15))
    * smoothstep(20.0, 150.0, d) - uTime * 0.045;
  float f = fract(phase);
  float parity = mod(floor(phase), 2.0);
  float band = mix(parity, 1.0 - parity, smoothstep(0.62, 0.98, f));
  c *= 0.90 + 0.22 * band;
  c = mix(c, c * vec3(1.12, 0.92, 1.04), band * 0.7);
  c *= 0.95 + 0.10 * sin(3.14159 * f);
  c *= 0.95 + 0.10 * fbm(origin * 0.09);

  // Stars, at most one to a cell, where the sky is dark.
  vec2 g = origin / 21.0;
  vec2 id = floor(g);
  float seed = hash(id);
  if (seed < 0.4) {
    vec2 at = 0.2 + 0.6 * vec2(hash(id + 7.1), hash(id + 3.7));
    vec2 off = (g - id - at) * 21.0;
    float size = mix(0.5, 1.4, pow(hash(id + 1.3), 2.5));
    float twinkle = 0.6 + 0.4 * sin(uTime * (0.8 + 2.0 * hash(id + 9.2)) + seed * 40.0);
    float cross = exp(-abs(off.x) * 2.2 / size) * exp(-abs(off.y) * 2.2 / size);
    c += rgb(1.0, 0.92, 0.82) * cross * twinkle * 1.6 * smoothstep(150.0, 330.0, q.y);
  }

  // The sun, split by thin bands of haze.
  float disc = 1.0 - smoothstep(-softness, softness, d - SUN.z);
  float haze = smoothstep(0.30, 0.55, noise(vec2(q.x * 0.012 + uTime * 0.03, q.y * 0.16)))
    * smoothstep(20.0, -40.0, v.y);
  vec3 sun = mix(rgb(1.0, 0.70, 0.45), rgb(1.0, 0.95, 0.80), smoothstep(-SUN.z, SUN.z, v.y)) * 1.25;
  c = mix(c, sun, disc * (1.0 - haze * 0.7));

  // Three ridges. The far ones take the colour of the air.
  for (int i = 0; i < 3; i++) {
    float near = float(i);
    float top = (ridge(q.x + uTravel * (0.03 + near * 0.045) + near * 331.0, 96.0 - near * 16.0,
      0.03 + near * 0.05) - 0.42) * (62.0 - near * 13.0);
    float cover = 1.0 - smoothstep(-softness, softness, q.y - top);
    vec3 hill = mix(rgb(0.80, 0.47, 0.60), rgb(0.33, 0.24, 0.47), near / 2.0);
    hill = mix(hill, skyGlow(vec2(q.x, 6.0)), 0.6 * exp(-max(q.y, 0.0) / (13.0 - near * 2.0)));
    // The sun catches the ridge.
    hill += BACK_LIGHT * 0.35 * smoothstep(-5.0, 0.0, q.y - top) * exp(-abs(q.x - SUN.x) / 90.0);
    c = mix(c, hill, cover);
  }
  return c;
}

void main() {
  vec3 rd = normalize(vec3(vPlane, 0.0) - EYE);
  vec2 q = vPlane - EYE.xy;
  vec3 color;
  if (q.y > 0.0) {
    color = sky(q, uPixel);
  } else {
    float t = -EYE.y / min(rd.y, -1e-5);
    vec3 p = EYE + rd * t;
    vec3 wave = water(p.xz);
    vec3 n = normalize(vec3(-wave.x, 1.0, -wave.y));
    vec3 r = reflect(rd, n);
    vec2 up = vec2(r.x, abs(r.y)) / max(-r.z, 0.05) * EYE.z;
    float fresnel = 0.10 + 0.90 * pow(1.0 - clamp(dot(-rd, n), 0.0, 1.0), 4.0);
    vec3 deep = mix(rgb(0.16, 0.17, 0.42), rgb(0.20, 0.42, 0.55), clamp(-q.y / 210.0, 0.0, 1.0));
    // Each crest gathers light on what is under it, and each trough spreads it.
    deep *= 1.0 + 0.5 * clamp(wave.z, -1.0, 1.0);
    deep += rgb(0.35, 0.62, 0.66) * caustic(p.xz * 0.6 + vec2(uTravel * 0.6, 0.0)) * 0.22
      * smoothstep(-20.0, -200.0, q.y);
    color = mix(deep, sky(up, uPixel * 3.0), clamp(fresnel + 0.12, 0.0, 1.0));
    // The path of the sun: the faces of the waves that lean to it.
    vec3 toSun = normalize(vec3(SUN.x, SUN.y + 10.0, -EYE.z));
    float glint = pow(clamp(dot(r, toSun), 0.0, 1.0), 260.0);
    color += rgb(1.0, 0.80, 0.55) * glint * 1.5;
    float tilt = dot(rings(p.xz).xy, normalize(vec2(-0.6, -0.8)));
    color += vec3(1.0, 0.93, 0.85) * (max(tilt, 0.0) * 0.10 + pow(max(tilt, 0.0), 4.0) * 0.7);
    // Mist where the lake meets the hills.
    color = mix(color, skyGlow(vec2(q.x, 8.0)), 0.75 * exp(q.y / 9.0));
  }
  vec2 frame = vLocal;
  color *= 1.0 - 0.22 * smoothstep(0.55, 1.5, dot(frame, frame));
  outColor = vec4(display(color) + (hash(gl_FragCoord.xy + fract(uTime) * 60.0) - 0.5) * 0.022, 1.0);
}
