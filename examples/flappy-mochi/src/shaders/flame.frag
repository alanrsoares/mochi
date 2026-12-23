// The flame of the rocket: noise that runs out of the nozzle. It adds light.
uniform float uPitch;
uniform float uPower;
uniform vec3 uCenter;
in vec2 vPlane;
in vec2 vLocal;
out vec4 outColor;
void main() {
  vec2 q = turn(uPitch) * (vPlane - uCenter.xy);
  float along = (-q.x + 4.0) / (16.0 + 34.0 * uPower);
  float glow = exp(-dot(q, q) / 520.0) * 0.30 * uPower;
  float body = 0.0;
  if (along > 0.0 && along < 1.4) {
    float lick = fbm(vec2(along * 3.0 - uTime * 7.0, q.y * 0.16)) - 0.47;
    float width = 10.0 * (1.0 - along) * (0.55 + along * 1.6) + lick * 13.0 * along;
    body = smoothstep(0.0, 3.5, width - abs(q.y + lick * 9.0 * along)) * smoothstep(0.0, 0.06, along);
  }
  float heat = body * (1.1 - along);
  vec3 c = mix(rgb(0.96, 0.30, 0.22), rgb(1.0, 0.66, 0.22), smoothstep(0.1, 0.55, heat));
  c = mix(c, rgb(1.0, 0.97, 0.80), smoothstep(0.55, 0.95, heat));
  vec3 light = c * body + rgb(1.0, 0.55, 0.30) * glow;
  // Nearly opaque where it burns, only light round it.
  outColor = vec4(display(light), body * 0.85);
}
