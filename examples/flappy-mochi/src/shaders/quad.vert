#version 300 es
// One flat box round a piece, or its mirror image in the water.
precision highp float;
uniform vec3 uCenter;
uniform vec2 uHalf;
uniform float uMirror;
out vec2 vPlane; // where the pixel meets the plane z = 0
out vec2 vLocal; // -1 to 1 over the box

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 eye = vec2(180.0, 130.0);
  float scale = 900.0 / (900.0 - uCenter.z);
  vec2 center = uCenter.xy;
  if (uMirror > 0.5) center.y = -center.y;
  vPlane = eye + (center - eye) * scale + corner * uHalf * scale * 1.06;
  vLocal = corner;
  gl_Position = vec4(vPlane.x / 180.0 - 1.0, (vPlane.y + 80.0) / 320.0 - 1.0, 0.0, 1.0);
}
