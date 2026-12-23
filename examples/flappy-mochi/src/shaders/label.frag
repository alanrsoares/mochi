// Letters of rice dough. The texture holds the distance to the edge of a letter:
// 0.5 is the edge, more is inside.
uniform sampler2D uText;
uniform float uWave;   // height of the wave that runs through the letters
uniform vec2 uHalf;
uniform vec3 uCenter;
uniform float uReach;  // units that the distance covers on each side
in vec2 vPlane;
in vec2 vLocal;
out vec4 outColor;

float edge(vec2 q) { return (texture(uText, q / uHalf * vec2(0.5, -0.5) + 0.5).r - 0.5) * 2.0 * uReach; }
float puff(vec2 q) {
  float h = clamp(edge(q) / uReach, 0.0, 1.0);
  return sqrt(h * (2.0 - h)) * uReach * 0.9;
}
void main() {
  vec2 q = vPlane - uCenter.xy;
  q.y -= sin(q.x * 0.035 - uTime * 2.6) * uWave;
  float d = edge(q);
  float e = max(uReach * 0.09, uPixel);
  vec3 n = normalize(vec3(puff(q - vec2(e, 0.0)) - puff(q + vec2(e, 0.0)),
    puff(q - vec2(0.0, e)) - puff(q + vec2(0.0, e)), 2.0 * e));
  vec3 rd = normalize(vec3(vPlane, 0.0) - EYE);
  float tint = 0.5 + 0.5 * q.y / uHalf.y;
  vec3 c = mix(rgb(1.0, 0.76, 0.80), rgb(1.0, 0.97, 0.92), smoothstep(0.25, 0.7, tint));
  vec3 lit = shade(c, vec3(vPlane, 0.0), n, rd, 1.0, 0.55, 0.6);
  float face = smoothstep(-uPixel, uPixel, d) ;
  float rim = smoothstep(-uPixel, uPixel, d + uReach * 0.42);
  float drop = smoothstep(-uReach, uReach * 0.3, edge(q + vec2(-0.12, 0.45) * uReach)) * 0.45;
  vec3 dark = rgb(0.24, 0.13, 0.30);
  float cover = max(rim, drop);
  outColor = vec4(display(mix(dark, lit, face)), 1.0) * cover;
}
