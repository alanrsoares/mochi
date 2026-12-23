// The end of each sculpted piece. The piece gives `map`, the distance to it, and
// `paint`, its colour; this walks the ray and lights what it meets.
uniform float uDepth;  // half the depth of the piece
uniform float uMirror; // 1: draw the reflection
in vec2 vPlane;
in vec2 vLocal;
out vec4 outColor;

vec3 normalAt(vec3 p) {
  const vec2 e = vec2(0.35, -0.35);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx)
    + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

void main() {
  vec3 ro = EYE;
  vec3 rd = normalize(vec3(vPlane, 0.0) - EYE);
  float gone = 0.0;
  float strength = 1.0;
  if (uMirror > 0.5) {
    if (rd.y > -1e-4) discard;
    gone = -ro.y / rd.y;
    ro += rd * gone;
    vec3 wave = water(ro.xz);
    vec3 n = normalize(vec3(-wave.x, 1.0, -wave.y));
    strength = mix(0.42, 0.8, pow(1.0 - max(dot(-rd, n), 0.0), 3.0));
    rd = reflect(rd, n);
    if (rd.z > -0.05) discard;
  }
  float t = max((uCenter.z + uDepth - ro.z) / rd.z, 0.0);
  float end = (uCenter.z - uDepth - ro.z) / rd.z;
  float nearest = 1e9;
  float at = t;
  for (int i = 0; i < 72 && t < end; i++) {
    float d = map(ro + rd * t);
    float pixel = (gone + t) * uPixel / EYE.z;
    if (d / pixel < nearest) {
      nearest = d / pixel;
      at = t;
    }
    if (d < pixel * 0.25) break;
    t += d * 0.85;
  }
  if (nearest > 1.0) discard;
  vec3 p = ro + rd * at;
  float cover = clamp(1.25 - nearest, 0.0, 1.0);
  // A piece in the water fades into the depth.
  if (p.y < 0.0) cover *= uMirror > 0.5 ? 0.0 : 0.4 * exp(p.y / 14.0);

  vec3 n = normalAt(p);
  float open = clamp(0.35 + 0.65 * (map(p + n * 3.0) / 3.0 + map(p + n * 8.0) / 8.0) * 0.5, 0.0, 1.0);
  vec3 color = paint(p, n, rd, open);
  outColor = vec4(display(color), 1.0) * cover * strength;
}
