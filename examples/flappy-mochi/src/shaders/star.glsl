// A puffy gold star, for a point and for a hard landing.
uniform float uSpin;
uniform float uSize;
// Distance to a flat star with five points, folded into one half of one point.
float flatStar(vec2 p, float r, float notch) {
  const vec2 a = vec2(0.809016994, -0.587785252);
  const vec2 b = vec2(-0.809016994, -0.587785252);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(a, p), 0.0) * a;
  p -= 2.0 * max(dot(b, p), 0.0) * b;
  p.x = abs(p.x);
  p.y -= r;
  vec2 side = notch * vec2(-a.y, a.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, side) / dot(side, side), 0.0, r);
  return length(p - side * h) * sign(p.y * side.x - p.x * side.y);
}
float map(vec3 p) {
  vec3 q = (p - uCenter) / uSize;
  q.xz = turn(uSpin) * q.xz;
  float z = sqrt(q.z * q.z + 0.004);
  return (flatStar(q.xy, 0.84, 0.52) + z * 0.95 - 0.16) * 0.6 * uSize;
}
vec3 paint(vec3 p, vec3 n, vec3 rd, float open) {
  return shade(rgb(1.0, 0.80, 0.36), p, n, rd, 1.0, 0.9, 0.5) + rgb(1.0, 0.7, 0.3) * 0.18;
}
