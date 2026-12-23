// A gate that stands in the lake, far behind the course.
float map(vec3 p) {
  vec3 q = p - uCenter + vec3(0.0, uCenter.y, 0.0);
  vec3 m = vec3(abs(q.x), q.yz);
  float post = capsule(m, vec3(60.0, -20.0, 0.0), vec3(54.0, 150.0, 0.0), 7.5, 6.5);
  float d = min(post, block(q - vec3(0.0, 118.0, 0.0), vec3(76.0, 5.0, 4.0), 1.0));
  float lift = q.x * q.x * 0.0011;
  d = min(d, block(q - vec3(0.0, 151.0 + lift, 0.0), vec3(92.0, 6.0, 7.0), 1.5) * 0.9);
  d = min(d, block(q - vec3(0.0, 160.0 + lift, 0.0), vec3(100.0, 4.0, 10.0), 1.5) * 0.9);
  d = min(d, block(q - vec3(0.0, 135.0, 0.0), vec3(6.0, 13.0, 3.0), 1.0));
  return min(d, block(m - vec3(60.0, 0.0, 0.0), vec3(11.0, 12.0, 11.0), 3.0));
}
vec3 paint(vec3 p, vec3 n, vec3 rd, float open) {
  vec3 q = p - uCenter + vec3(0.0, uCenter.y, 0.0);
  bool dark = q.y - q.x * q.x * 0.0011 > 156.5 || q.y < 12.0;
  vec3 c = dark ? rgb(0.24, 0.17, 0.30) : rgb(0.90, 0.30, 0.24);
  vec3 lit = shade(c, p, n, rd, open, 0.12, 0.2);
  return mix(lit, skyGlow(vec2(60.0, 60.0)), 0.18);
}
