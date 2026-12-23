// A paper lantern that floats on the lake.
uniform float uFlicker;
vec3 place(vec3 p) {
  vec3 q = p - uCenter;
  q.xy = turn(0.07 * sin(uTime * 1.3 + uCenter.z)) * q.xy;
  q.xz = turn(0.6 + 0.2 * sin(uTime * 0.4 + uCenter.z)) * q.xz;
  return q;
}
float map(vec3 p) {
  vec3 q = place(p);
  float d = block(q, vec3(10.0, 13.0, 10.0), 3.0);
  d = min(d, block(q - vec3(0.0, -13.0, 0.0), vec3(14.0, 2.2, 14.0), 1.0));
  return min(d, block(q - vec3(0.0, 13.0, 0.0), vec3(10.5, 1.4, 10.5), 0.6));
}
vec3 paint(vec3 p, vec3 n, vec3 rd, float open) {
  vec3 q = place(p);
  vec2 a = abs(q.xz);
  bool wood = abs(q.y) > 11.4 || min(a.x, a.y) > 8.4;
  if (wood) return shade(rgb(0.42, 0.25, 0.24), p, n, rd, open, 0.1, 0.2);
  float low = exp(-length((q - vec3(0.0, -4.0, 0.0)) * vec3(1.0, 0.8, 1.0)) / 11.0);
  float weave = 0.93 + 0.07 * sin(q.y * 3.0);
  return (rgb(1.0, 0.66, 0.34) * 0.8 + rgb(1.0, 0.82, 0.50) * low * 2.6) * weave * uFlicker;
}
