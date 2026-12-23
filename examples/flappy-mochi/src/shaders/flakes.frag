uniform float uDrops;
in vec2 vLocal;
in vec4 vTint;
out vec4 outColor;
void main() {
  float far = length(vLocal);
  float edge = fwidth(far);
  if (uDrops > 0.5) {
    float cover = (1.0 - smoothstep(1.0 - edge, 1.0, far)) * vTint.a;
    vec3 n = vec3(vLocal, sqrt(max(1.0 - far * far, 0.0)));
    vec3 c = mix(rgb(0.55, 0.62, 0.85), rgb(1.0, 0.86, 0.78), 0.5 + 0.5 * n.y);
    c += pow(max(dot(n, normalize(KEY + vec3(0.0, 0.0, 1.0))), 0.0), 40.0) * 1.5;
    outColor = vec4(display(c), 1.0) * cover * 0.9;
    return;
  }
  // A petal: two arcs that meet in a point, with a notch at the other end.
  vec2 q = vec2(vLocal.x, abs(vLocal.y));
  float shape = q.y - 0.82 * sqrt(max(1.0 - q.x * q.x, 0.0)) * (0.72 + 0.28 * q.x);
  shape = max(shape, q.x - 0.80 - q.y * 0.5);
  float cover = 1.0 - smoothstep(-fwidth(shape), 0.0, shape);
  outColor = vec4(display(vTint.rgb * (0.86 + 0.14 * q.x)), 1.0) * cover * vTint.a;
}
