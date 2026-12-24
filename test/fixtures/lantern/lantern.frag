#version 300 es
precision highp float;
precision highp int;

struct Option_vec4 { bool some; vec4 value; };
struct Ray { vec3 ro; vec3 rd; float gone; float strength; };
struct Option_Ray { bool some; Ray value; };
struct Option_vec3 { bool some; vec3 value; };
struct Option_float { bool some; float value; };
struct Record { float nearest; float at; };

uniform float uTime;
uniform float uTravel;
uniform float uPixel;
uniform vec3 uRings[10];
uniform float uPosts[3];
uniform vec3 uCenter;
uniform float uDepth;
uniform float uMirror;
uniform float uFlicker;

in vec2 vPlane;
in vec2 vLocal;
out vec4 outColor;

const vec3 eye = vec3(180.0, 130.0, 900.0);
const float tau = 6.283185307;
const vec3 key = vec3(-0.424, 0.707, 0.566);
const vec3 keyLight = vec3(1.0, 0.95, 0.88);
const vec3 backLight = vec3(1.0, 0.62, 0.38);
const vec3 sun = vec3(62.0, 40.0, 50.0);
const vec3 back = vec3(0.52, 0.42, -0.744);

float hash(vec2 p) {
  vec2 a = fract(p * vec2(123.34, 456.21));
  vec2 b = a + dot(a, a + 45.32);
  return fract(b.x * b.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - f * 2.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), u.x), u.y);
}

vec3 rings(vec2 at) {
  vec3 sent;
  float i = 0.0;
  vec3 sum = vec3(0.0, 0.0, 0.0);
  while (true) {
    Option_vec3 ring = Option_vec3(false, vec3(0.0));
    if (i >= 0.0 && i < 10.0 && i == floor(i)) {
      ring = Option_vec3(true, uRings[int(i)]);
    }
    if (!ring.some) {
      sent = sum;
      break;
    }
    if (ring.some && ring.value.z <= 0.0) {
      i = i + 1.0;
    } else {
      vec2 off = at - vec2(ring.value.x, 0.0);
      float far = max(length(off), 0.001);
      float x = far - 14.0 - ring.value.y * 105.0;
      float envelope = exp(-x * x / 700.0) * exp(-ring.value.y * 1.3) * smoothstep(0.0, 0.1, ring.value.y);
      float height = -cos(tau * x / (20.0 * (1.0 + 0.6 * ring.value.y))) * envelope * ring.value.z;
      vec2 slope = off * (1.0 / far) * height;
      float next_i = i + 1.0;
      sum = sum + vec3(slope.x, slope.y, height);
      i = next_i;
    }
  }
  float i_2 = 0.0;
  vec3 sum_2 = sent;
  vec3 result;
  while (true) {
    Option_float post = Option_float(false, 0.0);
    if (i_2 >= 0.0 && i_2 < 3.0 && i_2 == floor(i_2)) {
      post = Option_float(true, uPosts[int(i_2)]);
    }
    if (!post.some) {
      result = sum_2;
      break;
    }
    vec2 off_2 = at - vec2(post.value, 0.0);
    float far_2 = max(length(off_2), 0.001);
    float height_2 = cos(tau * (far_2 / 13.0 - uTime * 0.9)) * exp(-max(far_2 - 20.0, 0.0) / 24.0) * 0.4;
    vec2 slope_2 = off_2 * (1.0 / far_2) * height_2;
    float next_i_2 = i_2 + 1.0;
    sum_2 = sum_2 + vec3(slope_2.x, slope_2.y, height_2);
    i_2 = next_i_2;
  }
  return result;
}

vec3 water(vec2 at) {
  float far = eye.z - at.y;
  vec2 p = vec2(at.x + uTravel, at.y);
  vec2 dir = vec2(0.6, 0.8);
  float freq = 0.045;
  float phase = uTime * 1.1;
  float size = 0.03;
  vec2 dir_2 = vec2(-0.7, 0.7);
  float freq_2 = 0.085;
  float phase_2 = uTime * 1.6;
  float size_2 = 0.026;
  vec2 dir_3 = vec2(0.2, 1.0);
  float freq_3 = 0.16;
  float phase_3 = -uTime * 2.1;
  float size_3 = 0.02;
  vec2 slow = dir * cos(dot(p, dir) * freq + phase) * size + dir_2 * cos(dot(p, dir_2) * freq_2 + phase_2) * size_2 + dir_3 * cos(dot(p, dir_3) * freq_3 + phase_3) * size_3;
  vec2 grain = vec2(noise(p * 0.06 + uTime * 0.4), noise(p * 0.06 - uTime * 0.35 + 9.0));
  vec2 slope = (slow + (grain - 0.5) * 0.075) * (1.0 / (1.0 + far * far / 4000000.0));
  vec3 ring = rings(at);
  vec2 bent = slope + ring.xy * 0.3;
  return vec3(bent.x, bent.y, ring.z);
}

Option_Ray look(vec2 plane) {
  vec3 rd = normalize(vec3(plane.x, plane.y, 0.0) - eye);
  if (uMirror <= 0.5) {
    return Option_Ray(true, Ray(eye, rd, 0.0, 1.0));
  }
  if (rd.y > -0.0001) {
    return Option_Ray(false, Ray(vec3(0.0), vec3(0.0), 0.0, 0.0));
  }
  float gone = -eye.y / rd.y;
  vec3 ro = eye + rd * gone;
  vec3 wave = water(ro.xz);
  vec3 n = normalize(vec3(-wave.x, 1.0, -wave.y));
  float strength = mix(0.42, 0.8, pow(1.0 - max(dot(-rd, n), 0.0), 3.0));
  vec3 bent = reflect(rd, n);
  if (bent.z > -0.05) {
    return Option_Ray(false, Ray(vec3(0.0), vec3(0.0), 0.0, 0.0));
  }
  return Option_Ray(true, Ray(ro, bent, gone, strength));
}

vec2 turn(float a, vec2 v) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * v.x + s * v.y, c * v.y - s * v.x);
}

vec3 place(vec3 p) {
  vec3 q = p - uCenter;
  vec3 q_2 = q;
  q_2.xy = turn(0.07 * sin(uTime * 1.3 + uCenter.z), q.xy);
  vec3 result = q_2;
  result.xz = turn(0.6 + 0.2 * sin(uTime * 0.4 + uCenter.z), q_2.xz);
  return result;
}

float block(vec3 p, vec3 half_2, float round_2) {
  vec3 q = abs(p) - half_2 + round_2;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - round_2;
}

float distance_2(vec3 p) {
  vec3 q = place(p);
  float d = block(q, vec3(10.0, 13.0, 10.0), 3.0);
  float d_2 = min(d, block(q - vec3(0.0, -13.0, 0.0), vec3(14.0, 2.2, 14.0), 1.0));
  return min(d_2, block(q - vec3(0.0, 13.0, 0.0), vec3(10.5, 1.4, 10.5), 0.6));
}

Record march(Ray ray, float from, float end) {
  float i = 0.0;
  float t = from;
  float nearest = 1000000000.0;
  float at = from;
  Record result;
  while (true) {
    if (i == 72.0 || t >= end) {
      result = Record(nearest, at);
      break;
    }
    float d = distance_2(ray.ro + ray.rd * t);
    float pixel = (ray.gone + t) * uPixel / eye.z;
    bool closer = d / pixel < nearest;
    float best = closer ? d / pixel : nearest;
    float where = closer ? t : at;
    if (d < pixel * 0.25) {
      result = Record(best, where);
      break;
    }
    float next_i = i + 1.0;
    float next_t = t + d * 0.85;
    float next_nearest = best;
    at = where;
    i = next_i;
    t = next_t;
    nearest = next_nearest;
  }
  return result;
}

vec3 normalAt(vec3 p) {
  vec3 a = vec3(0.35, -0.35, -0.35);
  vec3 b = vec3(-0.35, -0.35, 0.35);
  vec3 c = vec3(-0.35, 0.35, -0.35);
  vec3 d = vec3(0.35, 0.35, 0.35);
  return normalize(a * distance_2(p + a) + b * distance_2(p + b) + c * distance_2(p + c) + d * distance_2(p + d));
}

vec3 rgb(float r, float g, float b) {
  return pow(vec3(r, g, b), vec3(2.2));
}

float caustic(vec2 p) {
  float t = uTime * 0.8;
  vec2 q;
  float i = 1.0;
  vec2 q_2 = p * 0.055;
  while (true) {
    if (i == 4.0) {
      q = q_2;
      break;
    }
    float next_i = i + 1.0;
    q_2 = q_2 + vec2(sin(q_2.y * 1.7 + t + i), cos(q_2.x * 1.5 - t * 0.9 + i * 2.0)) * 0.6;
    i = next_i;
  }
  return pow(0.5 + 0.5 * sin(q.x + q.y), 6.0);
}

vec3 skyGlow(vec2 q) {
  float h = clamp(q.y / 430.0, 0.0, 1.0);
  vec3 c = mix(rgb(1.0, 0.8, 0.6), rgb(0.98, 0.6, 0.56), smoothstep(0.0, 0.2, h));
  vec3 c_2 = mix(c, rgb(0.72, 0.42, 0.66), smoothstep(0.14, 0.45, h));
  vec3 c_3 = mix(c_2, rgb(0.36, 0.29, 0.6), smoothstep(0.38, 0.72, h));
  vec3 c_4 = mix(c_3, rgb(0.17, 0.15, 0.38), smoothstep(0.66, 1.0, h));
  float glow = length((q - sun.xy) * vec2(0.8, 1.0));
  return c_4 + rgb(1.0, 0.62, 0.36) * exp(-glow / 90.0) * 0.55;
}

vec3 shade(vec3 color, vec3 p, vec3 n, vec3 rd, float open, float gloss, float soft) {
  float wrap = clamp((dot(n, key) + soft) / (1.0 + soft), 0.0, 1.0);
  vec3 bleed = pow(color, vec3(0.55)) * vec3(1.0, 0.55, 0.45);
  vec3 direct = keyLight * 1.25 * mix(bleed * wrap, vec3(wrap), vec3(smoothstep(0.0, 0.55, wrap)));
  vec3 sky = mix(rgb(0.62, 0.38, 0.52), rgb(0.68, 0.66, 0.92), n.y * 0.5 + 0.5);
  float low = exp(-max(p.y, 0.0) / 130.0) * clamp(0.35 - n.y, 0.0, 1.0);
  float wet = caustic(p.xz + p.xy + vec2(uTravel, 0.0));
  vec3 light = direct + sky * 0.75 * open + backLight * low * (0.25 + 1.1 * wet);
  float facing = clamp(dot(n, -rd), 0.0, 1.0);
  float edge = pow(1.0 - facing, 3.0);
  vec3 bounce = reflect(rd, n);
  float shine = pow(clamp(dot(bounce, key), 0.0, 1.0), mix(8.0, 90.0, gloss));
  vec3 above = skyGlow(vec2(bounce.x, abs(bounce.y)) * 400.0);
  return color * light + backLight * edge * smoothstep(-0.2, 0.7, dot(n, back)) * 1.7 * open + keyLight * shine * gloss * 1.1 + above * gloss * (0.05 + 0.5 * edge) * open;
}

vec3 paint(vec3 p, vec3 n, vec3 rd, float open) {
  vec3 q = place(p);
  vec2 a = abs(q.xz);
  if (abs(q.y) > 11.4 || min(a.x, a.y) > 8.4) {
    return shade(rgb(0.42, 0.25, 0.24), p, n, rd, open, 0.1, 0.2);
  }
  float low = exp(-length((q - vec3(0.0, -4.0, 0.0)) * vec3(1.0, 0.8, 1.0)) / 11.0);
  float weave = 0.93 + 0.07 * sin(q.y * 3.0);
  return (rgb(1.0, 0.66, 0.34) * 0.8 + rgb(1.0, 0.82, 0.5) * low * 2.6) * weave * uFlicker;
}

vec3 display(vec3 light) {
  return pow(max(light, 0.0), vec3(1.0 / 2.2));
}

Option_vec4 sculpt() {
  Option_Ray ray = look(vPlane);
  if (!ray.some) {
    return Option_vec4(false, vec4(0.0));
  }
  float from = max((uCenter.z + uDepth - ray.value.ro.z) / ray.value.rd.z, 0.0);
  float end = (uCenter.z - uDepth - ray.value.ro.z) / ray.value.rd.z;
  Record hit = march(ray.value, from, end);
  if (hit.nearest > 1.0) {
    return Option_vec4(false, vec4(0.0));
  }
  vec3 p = ray.value.ro + ray.value.rd * hit.at;
  float edge = clamp(1.25 - hit.nearest, 0.0, 1.0);
  float cover = p.y < 0.0 ? edge * (uMirror > 0.5 ? 0.0 : 0.4 * exp(p.y / 14.0)) : edge;
  vec3 n = normalAt(p);
  float near = distance_2(p + n * 3.0) / 3.0 + distance_2(p + n * 8.0) / 8.0;
  float open = clamp(0.35 + 0.65 * near * 0.5, 0.0, 1.0);
  vec3 c = display(paint(p, n, ray.value.rd, open));
  return Option_vec4(true, vec4(c.x, c.y, c.z, 1.0) * cover * ray.value.strength);
}

Option_vec4 fragment() {
  return sculpt();
}

void main() {
  Option_vec4 color = fragment();
  if (!color.some) discard;
  outColor = color.value;
}
