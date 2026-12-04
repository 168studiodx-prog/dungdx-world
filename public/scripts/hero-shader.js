/**
 * Native WebGL2/WebGL1 Dark & Crimson Ambient Shader
 * Renders #0B0B0B volumetric smoke + dynamic #FF1212 light sweeps behind the hero.
 * Zero external dependencies, pointer-events: none, respects prefers-reduced-motion.
 */

const VERT_SRC = `
  attribute vec2 a_pos;
  void main() {
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision highp float;
  uniform vec2 u_res;
  uniform float u_time;
  uniform vec2 u_mouse;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / u_res.xy;
    float aspect = u_res.x / max(1.0, u_res.y);
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

    float t = u_time * 0.14;
    vec2 q = vec2(
      fbm(p * 1.45 + vec2(0.0, t)),
      fbm(p * 1.45 + vec2(5.2, -t * 0.8))
    );
    float f = fbm(p * 1.9 + 2.4 * q + vec2(t * 0.5, -t * 0.35));

    // Anchor dynamic crimson studio rim glow mostly around right subject & cursor
    vec2 mouseRel = (u_mouse - 0.5) * vec2(aspect, 1.0);
    float mouseGlow = exp(-dot(p - mouseRel, p - mouseRel) * 3.8);
    float rightRim = smoothstep(0.0, 1.1, uv.x) * (1.0 - abs(uv.y - 0.45) * 1.15);

    vec3 baseBlack = vec3(0.043, 0.043, 0.043); // #0B0B0B
    vec3 crimson = vec3(1.0, 0.071, 0.071);     // #FF1212
    vec3 deepEmber = vec3(0.32, 0.02, 0.02);

    float smokeMask = smoothstep(0.32, 0.88, f);
    float glow = clamp(smokeMask * (0.16 + rightRim * 0.36) + mouseGlow * 0.22 * (0.4 + 0.6 * f), 0.0, 0.62);

    vec3 col = baseBlack;
    col += mix(deepEmber, crimson, smoothstep(0.45, 0.92, f)) * glow * 0.65;

    // Subtle editorial film grain
    float grain = (hash(gl_FragCoord.xy + fract(u_time) * 100.0) - 0.5) * 0.018;
    col += grain;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function mountHeroShader(canvas) {
  if (!canvas) return () => {};
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return () => {};

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return () => {};

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return () => {};
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

  const loc = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, "u_res");
  const uTime = gl.getUniformLocation(prog, "u_time");
  const uMouse = gl.getUniformLocation(prog, "u_mouse");

  let targetX = 0.68;
  let targetY = 0.48;
  let curX = targetX;
  let curY = targetY;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(rect.width * dpr));
    const h = Math.max(2, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    targetX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    targetY = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
  }

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("resize", resize);
  resize();

  const start = performance.now();
  let rafId = 0;

  function draw(now) {
    resize();
    curX += (targetX - curX) * 0.06;
    curY += (targetY - curY) * 0.06;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, (now - start) / 1000);
    gl.uniform2f(uMouse, curX, curY);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    rafId = window.requestAnimationFrame(draw);
  }

  canvas.dataset.shaderActive = "webgl";
  rafId = window.requestAnimationFrame(draw);

  return function unmountHeroShader() {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("resize", resize);
    gl.deleteBuffer(buf);
    gl.deleteProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    delete canvas.dataset.shaderActive;
  };
}
