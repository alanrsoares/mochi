#version 300 es
// Many small pieces in one call: petals in the wind, or the drops of a splash.
uniform float uDrops; // 1: drops
uniform vec2 uSplash; // x, age in seconds
uniform float uTall;
out vec2 vLocal;
out vec4 vTint;
WORLD
void main() {
  float id = float(gl_InstanceID);
  vec3 seed = vec3(hash(vec2(id, 1.7)), hash(vec2(id, 5.3)), hash(vec2(id, 9.1)));
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 p;
  vec3 off;
  if (uDrops > 0.5) {
    float age = uSplash.y;
    float angle = seed.x * TAU;
    float out_ = 16.0 + 74.0 * seed.y;
    p = vec3(uSplash.x + cos(angle) * out_ * age, (150.0 + 190.0 * seed.z) * age - 330.0 * age * age,
      sin(angle) * out_ * age);
    off = vec3(corner * (1.4 + 3.6 * seed.y * seed.z), 0.0);
    vTint = vec4(0.0, 0.0, 0.0, p.y > 0.0 ? 1.0 : 0.0);
  } else {
    float z = mix(-420.0, 260.0, seed.z);
    float wide = 520.0;
    float speed = 0.6 + 0.8 * seed.y;
    float fall = mod(uTime * 34.0 * speed + seed.x * 620.0, 620.0);
    float x = seed.y * wide * 7.0 - uTravel * 0.9 - uTime * 22.0 + sin(uTime * speed * 1.6 + id) * 24.0;
    p = vec3(mod(x, wide) - 80.0, 580.0 - fall, z);
    float a = uTime * (1.4 + 2.0 * seed.x) + id;
    vec3 u = vec3(cos(a), sin(a * 0.7) * 0.6, sin(a));
    vec3 v = normalize(cross(u, vec3(0.3, 0.8, cos(a * 0.8))));
    off = (normalize(u) * corner.x * 5.0 + v * corner.y * 3.6) * (0.8 + 0.5 * seed.x);
    vec3 n = normalize(cross(u, v));
    float light = 0.55 + 0.45 * abs(dot(n, KEY)) + 0.5 * pow(abs(dot(n, BACK)), 3.0);
    vTint = vec4(mix(rgb(0.98, 0.70, 0.80), rgb(1.0, 0.90, 0.92), seed.y) * light, 0.92);
  }
  p += off;
  float scale = EYE.z / (EYE.z - p.z);
  vec2 at = EYE.xy + (p.xy - EYE.xy) * scale;
  vLocal = corner;
  gl_Position = vec4(at.x / 180.0 - 1.0, (at.y + 80.0) / 320.0 - 1.0, 0.0, 1.0);
}
