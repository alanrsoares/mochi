// Shared by every shader: the camera, the light, the sky and the water.
//
// The world is right-handed: x to the right, y up from the water, z to the viewer.
// The rules play in the plane z = 0, where one world unit is one unit of the stage.
precision highp float;

const vec3 EYE = vec3(180.0, 130.0, 900.0);
const float TAU = 6.283185307;
const int RINGS = 10;
const int POSTS = 3;

uniform float uTime;   // seconds
uniform float uTravel; // units flown
uniform float uPixel;  // units per device pixel, in the plane z = 0
uniform vec3 uRings[RINGS]; // x, age in seconds, strength (0: none)
uniform float uPosts[POSTS]; // x of each skewer in the water

const vec3 SUN = vec3(62.0, 40.0, 50.0); // from the middle of the horizon: x, y, radius
const vec3 KEY = vec3(-0.424, 0.707, 0.566);
const vec3 BACK = vec3(0.52, 0.42, -0.744);
const vec3 KEY_LIGHT = vec3(1.0, 0.95, 0.88);
const vec3 BACK_LIGHT = vec3(1.0, 0.62, 0.38);

// Colours are written as sRGB and mixed as light.
vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
vec3 display(vec3 light) { return pow(max(light, 0.0), vec3(1.0 / 2.2)); }

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise(p);
    p = p * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}

mat2 turn(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// The sky without its hills, `q` in units from the middle of the horizon.
vec3 skyGlow(vec2 q) {
  float h = clamp(q.y / 430.0, 0.0, 1.0);
  vec3 c = mix(rgb(1.0, 0.80, 0.60), rgb(0.98, 0.60, 0.56), smoothstep(0.0, 0.2, h));
  c = mix(c, rgb(0.72, 0.42, 0.66), smoothstep(0.14, 0.45, h));
  c = mix(c, rgb(0.36, 0.29, 0.60), smoothstep(0.38, 0.72, h));
  c = mix(c, rgb(0.17, 0.15, 0.38), smoothstep(0.66, 1.0, h));
  float glow = length((q - SUN.xy) * vec2(0.8, 1.0));
  return c + rgb(1.0, 0.62, 0.36) * exp(-glow / 90.0) * 0.55;
}

// Rings that a flap or a fall sends over the water. The slope is in xy, the height in z.
vec3 rings(vec2 at) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < RINGS; i++) {
    vec3 ring = uRings[i];
    if (ring.z <= 0.0) continue;
    vec2 off = at - vec2(ring.x, 0.0);
    float far = max(length(off), 1e-3);
    float x = far - 14.0 - ring.y * 105.0;
    float envelope = exp(-x * x / 700.0) * exp(-ring.y * 1.3) * smoothstep(0.0, 0.1, ring.y);
    // Longer waves run ahead of shorter ones, so a ring opens out as it travels.
    float height = -cos(TAU * x / (20.0 * (1.0 + 0.6 * ring.y))) * envelope * ring.z;
    sum += vec3(off / far * height, height);
  }
  // Each skewer stands in the water and keeps small rings round it.
  for (int i = 0; i < POSTS; i++) {
    vec2 off = at - vec2(uPosts[i], 0.0);
    float far = max(length(off), 1e-3);
    float height = cos(TAU * (far / 13.0 - uTime * 0.9)) * exp(-max(far - 20.0, 0.0) / 24.0) * 0.4;
    sum += vec3(off / far * height, height);
  }
  return sum;
}

// The slope of the water at a point (x, z), without the detail that is too fine to draw.
vec3 water(vec2 at) {
  float far = EYE.z - at.y;
  vec2 p = vec2(at.x + uTravel, at.y);
  float t = uTime;
  vec2 slope = vec2(0.0);
  slope += vec2(0.6, 0.8) * cos(dot(p, vec2(0.6, 0.8)) * 0.045 + t * 1.1) * 0.030;
  slope += vec2(-0.7, 0.7) * cos(dot(p, vec2(-0.7, 0.7)) * 0.085 + t * 1.6) * 0.026;
  slope += vec2(0.2, 1.0) * cos(dot(p, vec2(0.2, 1.0)) * 0.16 - t * 2.1) * 0.020;
  slope += (vec2(noise(p * 0.06 + t * 0.4), noise(p * 0.06 - t * 0.35 + 9.0)) - 0.5) * 0.075;
  slope *= 1.0 / (1.0 + far * far / 4.0e6);
  vec3 ring = rings(at);
  return vec3(slope + ring.xy * 0.30, ring.z);
}

// Light that the waves throw up on what is above them.
float caustic(vec2 p) {
  vec2 q = p * 0.055;
  float t = uTime * 0.8;
  for (int i = 1; i < 4; i++)
    q += vec2(sin(q.y * 1.7 + t + float(i)), cos(q.x * 1.5 - t * 0.9 + float(i) * 2.0)) * 0.6;
  return pow(0.5 + 0.5 * sin(q.x + q.y), 6.0);
}

// One look for all the sculpted pieces: soft light that goes a little under the
// surface, the sunset from behind, the sky in the gloss and the water from below.
vec3 shade(vec3 color, vec3 p, vec3 n, vec3 rd, float open, float gloss, float soft) {
  float key = dot(n, KEY);
  float wrap = clamp((key + soft) / (1.0 + soft), 0.0, 1.0);
  vec3 bleed = pow(color, vec3(0.55)) * vec3(1.0, 0.55, 0.45);
  vec3 light = KEY_LIGHT * 1.25 * mix(bleed * wrap, vec3(wrap), smoothstep(0.0, 0.55, wrap));
  light += mix(rgb(0.62, 0.38, 0.52), rgb(0.68, 0.66, 0.92), n.y * 0.5 + 0.5) * 0.75 * open;
  float low = exp(-max(p.y, 0.0) / 130.0) * clamp(0.35 - n.y, 0.0, 1.0);
  light += BACK_LIGHT * low * (0.25 + 1.1 * caustic(p.xz + p.xy + vec2(uTravel, 0.0)));

  float facing = clamp(dot(n, -rd), 0.0, 1.0);
  float edge = pow(1.0 - facing, 3.0);
  vec3 lit = color * light;
  lit += BACK_LIGHT * edge * smoothstep(-0.2, 0.7, dot(n, BACK)) * 1.7 * open;

  vec3 bounce = reflect(rd, n);
  float shine = pow(clamp(dot(bounce, KEY), 0.0, 1.0), mix(8.0, 90.0, gloss));
  lit += KEY_LIGHT * shine * gloss * 1.1;
  vec3 above = skyGlow(vec2(bounce.x, abs(bounce.y)) * 400.0);
  lit += above * gloss * (0.05 + 0.5 * edge) * open;
  return lit;
}
