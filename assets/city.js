/*
 * The city: one WebGL2 scene fixed behind the whole page. Scrolling flies the
 * camera through a single night, from dusk to first light.
 *
 * - The name is anamorphic. #hero-title is drawn into a mask and projected from
 *   the opening camera onto every facade, so it only reads from that one spot
 *   and shears across the buildings as soon as the camera leaves it.
 * - The city folds: a bend in the vertex shader rolls the street up and over.
 * - The portrait stands in the scene as a giant, behind real buildings.
 *
 * No dependencies. Without WebGL2 the page falls back to plain HTML and CSS
 * (html:not(.city-on)). With reduced motion there is no flight: each section
 * gets one still frame.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const canvas = document.querySelector('#city');
  const gl = canvas && canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl) return;

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SMALL = matchMedia('(max-width: 767px)').matches;

  // ---------------------------------------------------------------- math
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function basis(eye, target, roll) {
    const f = unit(sub(target, eye));
    const r0 = unit(cross(f, [0, 1, 0]));
    const u0 = cross(r0, f);
    const c = Math.cos(roll), s = Math.sin(roll);
    const r = r0.map((v, i) => v * c + u0[i] * s);
    const u = u0.map((v, i) => v * c - r0[i] * s);
    return { f, r, u };
  }
  // Column-major projection * view.
  function viewProjection(eye, b, fov, aspect) {
    const t = 1 / Math.tan(fov / 2), n = 1, far = 6000;
    const a = (far + n) / (n - far), d = 2 * far * n / (n - far);
    const { r, u, f } = b;
    const row = (v, k) => [v[0] * k, v[1] * k, v[2] * k, -dot(v, eye) * k];
    const x = row(r, t / aspect), y = row(u, t), w = row(f, 1);
    const z = [-f[0] * a, -f[1] * a, -f[2] * a, dot(f, eye) * a + d];
    return new Float32Array([0, 1, 2, 3].flatMap(i => [x[i], y[i], z[i], w[i]]));
  }
  let seed = 20260;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // ---------------------------------------------------------------- shaders
  const COMMON = `#version 300 es
  precision highp float;
  precision highp sampler2D;
  uniform vec3 uEye;
  uniform vec3 uZen, uMid, uHor;
  uniform float uDeep; // folded city: distance melts into the sky behind it
  uniform float uTime, uFog, uName;
  uniform vec2 uRes, uPtr;
  uniform float uPtrOn;
  uniform mat4 uNameVP;
  uniform vec3 uNameEye;
  uniform sampler2D uMask;
  uniform float uReveal;
  float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }
  vec3 skyAt(float e) { return mix(mix(uHor, uMid, smoothstep(-.04, .20, e)), uZen, smoothstep(.10, .62, e)); }
  // Light of the name on a world point: looked up from where the projector sits.
  float nameAt(vec4 p) {
    if (uName <= 0.) return 0.;
    vec4 c = uNameVP * p;
    if (c.w <= 0.) return 0.;
    vec2 q = c.xy / c.w * .5 + .5;
    if (q.x <= 0. || q.x >= 1. || q.y <= 0. || q.y >= 1.) return 0.;
    return texture(uMask, vec2(q.x, 1. - q.y)).r * smoothstep(uReveal, uReveal - .015, q.x) * uName;
  }
  `;
  const FRAG = COMMON + `
  vec3 finish(vec3 c) {
    vec2 q = gl_FragCoord.xy / uRes - .5;
    c *= 1. - dot(q, q) * .55;
    c += (h21(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .022;
    return c;
  }
  `;
  const BEND = `
  uniform mat4 uVP;
  uniform vec3 uBend; // fold curvature, fold pivot z, height squash
  vec3 bend(vec3 p) {
    p.y *= uBend.z;
    if (uBend.x > 1e-5) {
      float a = (uBend.y - p.z) * uBend.x, r = 1. / uBend.x - p.y;
      p.z = uBend.y - sin(a) * r; p.y = 1. / uBend.x - cos(a) * r;
    }
    return p;
  }
  `;

  const TOWER_VS = COMMON + BEND + `
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNor;
  layout(location=2) in vec3 iPos;
  layout(location=3) in vec3 iSize;
  layout(location=4) in vec4 iData; // seed, kind, delay, crew slot
  uniform float uGrow;
  uniform float uCrew[6];
  out vec3 vW;
  out vec3 vO;
  flat out vec3 vN;
  flat out vec3 vS;
  flat out vec4 vD;
  void main() {
    float g = clamp((uGrow * 1.6 - iData.z) / .6, 0., 1.);
    g = 1. - pow(1. - g, 3.);
    if (iData.w > .5) g = uCrew[int(iData.w) - 1];
    vec3 p = aPos * iSize;
    vO = vec3(p.x, p.y + iPos.y, p.z);
    p.y = (p.y + iPos.y) * g - (1. - step(.0005, g)) * 40.;
    p.xz += iPos.xz;
    vW = bend(p);
    vN = aNor; vS = vec3(iSize.x, iPos.y + iSize.y, iSize.z); vD = iData;
    gl_Position = uVP * vec4(vW, 1.);
  }`;

  const TOWER_FS = FRAG + `
  in vec3 vW;
  in vec3 vO;
  flat in vec3 vN;
  flat in vec3 vS;
  flat in vec4 vD;
  uniform float uLit;
  uniform float uFloor;   // lit floor of the main tower, -1 for none
  uniform sampler2D uMarks;
  out vec4 o;
  const vec3 SODIUM = vec3(1., .70, .30);
  const vec3 PALE = vec3(1., .90, .70);
  const vec3 LILAC = vec3(.80, .72, 1.);
  void main() {
    float dist = length(vW - uEye);
    float side = abs(vN.x);
    bool roof = vN.y > .5;
    vec2 uv = roof ? vO.xz : vec2(side > .5 ? vO.z : vO.x, vO.y);
    float wide = roof ? vS.x : (side > .5 ? vS.z : vS.x);
    float kind = vD.y;
    vec2 px = fwidth(uv) + 1e-5;

    // Ink: almost black, the faces told apart by the colour of the sky.
    float face = roof ? .95 : (side > .5 ? .62 : .30);
    vec3 col = mix(vec3(.012, .011, .016), uMid, .10 * face) + uHor * .05 * face;

    // Outline, like a brush line around every volume.
    float eu = min(uv.x + wide * .5, wide * .5 - uv.x);
    float ev = roof ? min(uv.y + vS.z * .5, vS.z * .5 - uv.y) : vS.y - uv.y;
    float line = max(1. - smoothstep(.6, 1.7, eu / px.x), 1. - smoothstep(.6, 1.7, ev / px.y));
    float near = exp(-dist * .0016);
    col += (uHor * .55 + .05) * line * near * .75;

    vec3 glow = vec3(0.);
    float pane = 0.;
    if (!roof && kind < 2.5) {
      vec2 cell = kind > .5 && kind < 1.5 ? vec2(3.0, 4.4) : vec2(3.3 + floor(vD.x * 3.) * .7, 4.0 + floor(fract(vD.x * 7.) * 3.) * .8);
      vec2 q = uv / cell + vec2(.5, 0.);
      vec2 w = px / cell;
      vec2 id = floor(q), f = fract(q);
      vec2 b = smoothstep(vec2(.18, .22) - w, vec2(.18, .22) + w, f) * (1. - smoothstep(vec2(.82, .74) - w, vec2(.82, .74) + w, f));
      float far = smoothstep(.32, .85, max(w.x, w.y));
      pane = mix(b.x * b.y, .33, far);
      float s = vD.x * 91.7 + side * 13.;
      float r = h21(id + s);
      float floorOn = step(.93, h11(id.y * 1.7 + s));
      float blink = step(.985, h21(id + s + floor(uTime * .25 + r * 9.)));
      float ratio = mix(.10, .34, fract(vD.x * 5.3)) * uLit;
      if (kind > .5 && kind < 1.5) ratio = .46 * uLit;
      float d = length((gl_FragCoord.xy - uPtr) / uRes.y);
      float beam = uPtrOn * exp(-d * d * 26.);
      ratio += beam * .5;
      float on = max(step(1. - ratio, r), floorOn * uLit * .9);
      on = abs(on - blink * .8);
      float amp = .45 + .9 * h21(id * 1.3 + s + 4.);
      vec3 tint = mix(SODIUM, PALE, step(.62, h21(id + s + 8.)));
      if (kind > .5 && kind < 1.5) {
        tint = mix(LILAC, vec3(.52, .40, 1.), step(.55, h21(id + s + 8.)));
        amp *= 1.15;
        // The product's own mark, spelled with windows near the top.
        if (side < .5) {
          vec2 lc = (id + .5) * cell;
          vec2 m = vec2(lc.x / 52. + .5, (lc.y - 262.) / 52.);
          if (m.x > 0. && m.x < 1. && m.y > 0. && m.y < 1.) {
            float k = textureLod(uMarks, vec2(m.x, 1. - m.y), 0.).g;
            on = mix(on * .12, 1., k); amp = mix(amp, 1.9, k); tint = mix(tint, vec3(.93, .89, 1.), k);
          }
        }
        if (uFloor >= 0.) {
          float band = smoothstep(9., 7., abs(vO.y - uFloor));
          on = max(on, band); amp = mix(amp, 2.1, band); tint = mix(tint, vec3(1., .81, .52), band);
        }
      }
      float avg = mix(on, ratio + .05, far * .85);
      glow = tint * pane * avg * amp;
      col = mix(col, col * .55, pane * (1. - on) * .7);
      // Deco piers
      float pier = smoothstep(.42, .5, abs(fract(uv.x / (cell.x * 3.)) - .5));
      col += uMid * pier * .07 * (1. - far);
      col += beam * (uHor * .16 + .035);
    } else if (!roof && kind < 3.5) {
      // Under construction: bare frame, no glass yet.
      vec2 cell = vec2(6.4, 7.6), q = uv / cell + vec2(.5, 0.), w = px / cell;
      vec2 e = min(fract(q), 1. - fract(q)) / w;
      float frame = 1. - smoothstep(.5, 1.6, min(e.x, e.y));
      col = mix(col, vec3(1., .74, .28) * .55, frame * near);
      glow += vec3(1., .78, .4) * step(.955, h21(floor(q) + vD.x * 40.)) * .8 * uLit;
    } else if (kind > 3.5) {
      col = vec3(1., .72, .25) * .34;
      if (kind > 4.5) glow = vec3(1., .12, .08) * (.35 + 1.6 * step(.5, fract(uTime * .45 + vD.x))) * uLit;
    }

    // The name, painted in light.
    float m = nameAt(vec4(vW, 1.));
    if (m > .001) {
      float lum = roof ? .97 : (side > .5 ? .70 : .86);
      vec3 paint = vec3(1., .935, .80) * lum * mix(.80, 1.06, pane) - line * .22;
      col = mix(col, paint, m);
      glow *= 1. - m * .85;
    }
    col += glow;

    float low = exp(-max(vW.y, 0.) * .011);
    float fog = 1. - exp(-dist * uFog * mix(.8, 1.7, low));
    vec3 haze = mix(mix(uMid, uHor, .30 + .5 * low) * .62, skyAt((vW.y - uEye.y) / dist), uDeep);
    col = mix(col, haze, fog * (1. - m * .62));
    o = vec4(finish(col), 1.);
  }`;

  const GROUND_VS = COMMON + BEND + `
  layout(location=0) in vec2 aPos;
  out vec3 vW;
  out vec2 vO;
  void main() { vO = aPos; vW = bend(vec3(aPos.x, 0., aPos.y)); gl_Position = uVP * vec4(vW, 1.); }`;
  const GROUND_FS = FRAG + `
  in vec3 vW;
  in vec2 vO;
  uniform float uLit;
  out vec4 o;
  // Traffic on one street: s runs along it, t across it.
  vec3 traffic(float s, float t, float id, float px) {
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) {
      float lane = (float(i) - 1.5) * 6.5;
      float dir = i < 2 ? 1. : -1.;
      float z = s + dir * uTime * (15. + 5. * h11(float(i) + id)) + 400.;
      float cell = floor(z / 30.);
      if (h21(vec2(cell, float(i) + id * 7.)) < .42) continue;
      vec2 d = vec2(mod(z, 30.) - 15., t - lane);
      float r = max(1.1, px * .8);
      float k = exp(-(d.y * d.y) / (r * r)) * exp(-pow(max(abs(d.x) - 1.2, 0.) / (r * 1.6), 2.));
      c += (dir > 0. ? vec3(1., .10, .06) : vec3(1., .92, .74)) * k * 1.7;
      // Wet asphalt
      c += (dir > 0. ? vec3(1., .1, .06) : vec3(1., .85, .6)) * exp(-abs(d.y) * .55) * exp(-abs(d.x) * .16) * .10;
    }
    return c;
  }
  void main() {
    float dist = length(vW - uEye);
    vec3 col = vec3(.014, .012, .017) + uHor * .035;
    float ave = 1. - smoothstep(16., 17., abs(vO.x));
    float cz = mod(vO.y + 92., 184.) - 92.;
    float street = 1. - smoothstep(13., 14., abs(cz));
    vec2 fw = fwidth(vO); // derivatives are only defined outside the branches
    float px = max(fw.x, fw.y);
    if (ave > .5) {
      col += traffic(vO.y, vO.x, 0., px) * uLit;
      col += vec3(1., .66, .28) * exp(-pow(abs(abs(vO.x) - 15.5), 2.) * .1) * exp(-pow(mod(vO.y, 26.) - 13., 2.) * .05) * .55 * uLit;
      col += vec3(.5, .46, .4) * step(abs(vO.x), .3) * step(mod(vO.y, 12.), 6.) * .3;
    } else if (street > .5) {
      col += traffic(vO.x, cz, floor((vO.y + 92.) / 184.) + 3., px) * uLit;
    }
    col += vec3(1., .55, .2) * max(ave, street) * .085 * uLit;
    float m = nameAt(vec4(vW, 1.));
    col = mix(col, vec3(1., .935, .80) * .74, m);
    float fog = 1. - exp(-dist * uFog * 1.6);
    col = mix(col, mix(mix(uMid, uHor, .75) * .62, skyAt((vW.y - uEye.y) / dist), uDeep), fog * (1. - m * .62));
    o = vec4(finish(col), 1.);
  }`;

  const SKY_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 aPos;
  uniform vec3 uF, uR, uU;
  uniform vec2 uTan;
  out vec3 vDir;
  void main() { vDir = uF + uR * aPos.x * uTan.x + uU * aPos.y * uTan.y; gl_Position = vec4(aPos, 1., 1.); }`;
  const SKY_FS = FRAG + `
  in vec3 vDir;
  uniform vec4 uMoon;   // direction, angular radius
  uniform float uCloud;
  uniform vec4 uSig;    // direction, angular radius
  uniform float uSigOn;
  uniform vec3 uLamp;   // direction of the roof the signal is lit from
  uniform sampler2D uMarks;
  out vec4 o;
  void main() {
    vec3 d = normalize(vDir);
    float e = d.y;
    vec3 col = skyAt(e);

    vec2 p = d.xz / (abs(e) + .20) * 1.5 + vec2(uTime * .006, uTime * .002);
    float n = noise(p * 1.7) * .55 + noise(p * 4.1 + 7.) * .29 + noise(p * 9.3 + 3.) * .16;
    float cloud = smoothstep(.42, .80, n) * uCloud;

    vec2 sp = d.xz / (abs(e) + .35) * 150.;
    float star = step(.9965, h21(floor(sp))) * smoothstep(.5, .1, length(fract(sp) - .5));
    col += star * (1. - cloud) * smoothstep(.06, .4, e) * .55;

    // Moon
    float md = dot(d, uMoon.xyz);
    float ang = acos(clamp(md, -1., 1.)) / uMoon.w;
    if (md > 0.) {
      vec3 mr = normalize(cross(uMoon.xyz, vec3(0., 1., 0.)));
      vec3 mu = cross(mr, uMoon.xyz);
      vec2 mp = vec2(dot(d, mr), dot(d, mu)) / uMoon.w;
      float seas = noise(mp * 2.1 + 11.) * .6 + noise(mp * 5.3 + 2.) * .4;
      vec3 disc = vec3(.98, .93, .82) * (.62 + .40 * smoothstep(.28, .70, seas)) * (1. - .22 * dot(mp, mp));
      float aa = fwidth(ang);
      col = mix(col, disc, smoothstep(1. + aa, 1. - aa, ang));
      col += (uHor * .55 + .10) * exp(-max(ang - 1., 0.) * 2.4) * step(1., ang) * .7;
    }
    col = mix(col, mix(uMid, uHor, .55) * .85 + .012, cloud * .55);

    // The name spills on the clouds between the towers.
    float m = nameAt(vec4(uNameEye + d * 5000., 1.));
    col = mix(col, vec3(1., .92, .78), m * (.42 + .42 * n));

    // The signal: a disc of light on the clouds with the symbol as its shadow.
    if (uSigOn > .001) {
      vec3 sr = normalize(cross(uSig.xyz, vec3(0., 1., 0.)));
      vec3 su = cross(sr, uSig.xyz);
      vec2 q = vec2(dot(d, sr), dot(d, su)) / uSig.w;
      if (dot(d, uSig.xyz) > 0.) {
        q += (vec2(noise(q * 2.4 + uTime * .05), noise(q * 2.4 + 9.)) - .5) * .05;
        float l = length(q);
        float disc = smoothstep(1.06, .90, l);
        vec2 t = q * .5 * 1.45 + .5;
        float mark = 0.;
        if (t.x > 0. && t.x < 1. && t.y > 0. && t.y < 1.) mark = textureLod(uMarks, vec2(t.x, 1. - t.y), 0.).r;
        float body = disc * (.60 + .55 * n) * (1. - mark * .93);
        vec3 gold = vec3(1., .82, .42);
        col = mix(col, gold, body * uSigOn * .92);
        col += gold * exp(-max(l - 1., 0.) * 1.6) * .16 * uSigOn;
        // Beam, from the roofs up to the disc.
        vec2 from = vec2(dot(uLamp, sr), dot(uLamp, su)) / uSig.w;
        vec2 ax = -from / length(from);
        float along = dot(q - from, ax) / length(from);
        float across = abs(dot(q - from, vec2(-ax.y, ax.x)));
        float width = mix(.05, .98, clamp(along, 0., 1.));
        float beam = smoothstep(width, width * .35, across) * step(0., along) * step(along, 1.) * (1. - disc);
        col += gold * beam * (.55 - .34 * along) * uSigOn;
        col += gold * exp(-length(q - from) * 9.) * 1.4 * uSigOn;
      }
    }
    o = vec4(finish(col), 1.);
  }`;

  const GIANT_VS = COMMON + BEND + `
  layout(location=0) in vec2 aPos;
  uniform vec4 uGiant; // x, base y, z, height
  uniform vec3 uGiantR;
  uniform float uGiantAspect;
  out vec2 vUv;
  out vec3 vW;
  void main() {
    vUv = aPos * .5 + .5;
    vW = uGiant.xyz + uGiantR * aPos.x * .5 * uGiant.w * uGiantAspect + vec3(0., vUv.y * uGiant.w, 0.);
    gl_Position = uVP * vec4(vW, 1.);
  }`;
  const GIANT_FS = FRAG + `
  in vec2 vUv;
  in vec3 vW;
  uniform sampler2D uPhoto;
  uniform float uGiantOn;
  out vec4 o;
  void main() {
    vec4 t = texture(uPhoto, vec2(vUv.x, 1. - vUv.y));
    if (t.a < .01) discard;
    vec3 c = t.rgb / max(t.a, .001);
    float l = dot(c, vec3(.3, .59, .11));
    // Night grade: keep the skin, cool the rest, light coming off the city.
    c = mix(c, vec3(l), .38) * mix(vec3(1.), uHor * 1.6 + .55, .45);
    c += mix(uMid, uHor, .6) * (1. - smoothstep(.02, .55, vUv.y)) * .35;
    float fog = 1. - smoothstep(0., 235., vW.y); // melts into the street even half sunk
    c = mix(c, mix(uMid, uHor, .5) * .62, fog * .75);
    o = vec4(finish(c), 1.) * (t.a * uGiantOn);
  }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return { p, u: {} };
  }
  function check(prog) {
    if (gl.getProgramParameter(prog.p, gl.LINK_STATUS)) {
      const n = gl.getProgramParameter(prog.p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(prog.p, i).name;
        prog.u[name.replace('[0]', '')] = gl.getUniformLocation(prog.p, name);
      }
      return true;
    }
    const logs = gl.getAttachedShaders(prog.p).map(s => gl.getShaderInfoLog(s)).join('\n');
    if (!gl.isContextLost()) console.warn('city: shader failed\n' + logs);
    return false;
  }

  // ---------------------------------------------------------------- the city plan
  const CREW = 6;          // towers the agents pull up by hand
  const MAIN = { x: 0, z: -800 };
  const LAMP = 488;        // height of the light on its spire
  const crew = [];         // { x, z, h }
  function plan() {
    const out = [];
    const box = (x, y, z, w, h, d, s, kind, delay, slot = 0) => out.push(x, y, z, w, h, d, s, kind, delay, slot);
    const crewSpots = [[-62, 22], [62, -70], [-108, -162], [108, -254], [-62, -346], [62, -438]];
    const across = SMALL ? 11 : 16;
    const deep = SMALL ? 40 : 46;
    for (let k = -3; k < deep; k++) {
      const span = !SMALL && k > 16 ? 24 : across;  // the wide end of the opening view
      for (let i = -span; i < span; i++) {
        const x = (i + .5) * 46 + (i < 0 ? -15 : 15);
        const z = 160 - k * 46;
        if ((k + 3) % 4 === 3) continue;            // cross streets
        if (Math.abs(x - MAIN.x) < 122 && z - MAIN.z < 190 && z - MAIN.z > -100) continue; // the main square
        const s = rnd();
        const spot = crewSpots.findIndex(c => Math.abs(c[0] - x) < 23 && Math.abs(c[1] - z) < 23);
        const slot = spot >= 0 && !crew[spot] ? spot + 1 : 0;
        const cluster = .5 + .5 * Math.sin(x * .011 + 1.3) * Math.cos(z * .0085);
        let h = 46 + 78 * cluster + rnd() * rnd() * 150;
        if (Math.abs(i + .5) < 1) h = h * .72 + 30;   // the avenue keeps its view
        if (slot) h = 120 + rnd() * 70;
        if (z > -200 && Math.abs(x) < 260) h = Math.min(h, 104 + s * 28); // low roofs under the opening and the portrait
        const w = 29 + rnd() * 12, d = 29 + rnd() * 12;
        const delay = clamp(Math.hypot(x, z - 160) / 1700 + rnd() * .16, 0, 1);
        if (slot) crew[spot] = { x, z, h };
        const style = rnd();
        if (!slot && style < .055 && h > 80 && (Math.abs(x) > 130 || z < -420)) {
          // Building site with a crane
          box(x, 0, z, w * .9, h * .8, d * .9, s, 3, delay);
          const mast = h * .8 + 46;
          box(x + w * .3, 0, z, 2, mast, 2, s, 4, delay);
          box(x + w * .3 - 14, mast - 5, z, 62, 1.8, 1.8, s, 4, delay);
          box(x + w * .3, mast, z, 2.4, 2.4, 2.4, s, 5, delay);
        } else if (style < .62 || slot) {
          // Dark deco: stepped tiers and a spire
          let y = 0, tw = w, td = d;
          const tiers = 2 + Math.floor(rnd() * 3);
          for (let t = 0; t < tiers; t++) {
            const th = h * (t === 0 ? .56 : .44 / (tiers - 1));
            box(x, y, z, tw, th, td, s, 0, delay, slot);
            y += th; tw *= .76; td *= .76;
          }
          if (rnd() < .55 && z < -120) box(x, y, z, 1.8, 14 + rnd() * 34, 1.8, s, 2, delay, slot);
          if (h > 165) box(x, y, z, 2.6, 3, 2.6, s, 5, delay, slot);
        } else {
          box(x, 0, z, w, h, d, s, 0, delay);
          box(x + (rnd() - .5) * 12, h, z + (rnd() - .5) * 12, 8, 6, 8, s, 2, delay);
        }
      }
    }
    // The main tower
    const T = [[96, 60], [82, 60], [70, 70], [60, 134], [46, 36], [32, 28], [18, 24]];
    let y = 0;
    for (const [w, h] of T) { box(MAIN.x, y, MAIN.z, w, h, w, .37, 1, .55); y += h; }
    box(MAIN.x, y, MAIN.z, 3, 74, 3, .37, 2, .55);
    box(MAIN.x, y + 74, MAIN.z, 4, 4, 4, .37, 5, .55);
    return new Float32Array(out);
  }

  // ---------------------------------------------------------------- the flight
  // Every shot is one flat vector, so the whole look is interpolated together.
  const rgb = hex => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.6);
  const KEYS = ['ex', 'ey', 'ez', 'tx', 'ty', 'tz', 'roll', 'fov', 'fold', 'pivot', 'squash', 'fog', 'cloud', 'maz', 'mel', 'mr', 'name', 'giant', 'gx', 'gy', 'gz', 'gh', 'z0', 'z1', 'z2', 'm0', 'm1', 'm2', 'h0', 'h1', 'h2'];
  const DUSK = ['#0a0710', '#431119', '#c4513a'];
  const VIOLET = ['#06050f', '#1c1440', '#5b41b8'];
  const SODIUM = ['#1d0e08', '#4a220d', '#dd8420'];
  const BLUE = ['#04070f', '#0f2138', '#3f6c93'];
  const DAWN = ['#080814', '#2a1b3c', '#e07a4e'];
  const BASE = { roll: 0, fov: 50, fold: 0, pivot: 0, squash: 1, fog: .0011, cloud: .8, maz: 24, mel: 9, mr: 3.4, name: 0, giant: 0, gx: 0, gy: -40, gz: -640, gh: 560 };
  function shot(eye, target, sky, extra = {}) {
    const [z, m, h] = sky.map(rgb);
    const s = { ...BASE, ...extra, ex: eye[0], ey: eye[1], ez: eye[2], tx: target[0], ty: target[1], tz: target[2], z0: z[0], z1: z[1], z2: z[2], m0: m[0], m1: m[1], m2: m[2], h0: h[0], h1: h[1], h2: h[2] };
    return KEYS.map(k => s[k]);
  }
  // [section, position inside it (0 = top, 1 = end), shot]
  function shots(tall) {
    return [
      ['#profile', 0, shot([0, 300, 380], [0, 150, -230], DUSK, { fov: tall ? 66 : 50, name: 1, maz: tall ? 9 : 25, mel: tall ? 22 : 3.8, mr: tall ? 4 : 5 })],
      ['#profile', .55, shot([-6, 215, 170], [4, 110, -380], DUSK, { fov: tall ? 66 : 54, name: 1, roll: -.05, maz: tall ? 9 : 25, mel: tall ? 22 : 5, mr: tall ? 4 : 5 })],
      ['#profile', 1, shot([0, 40, -40], [0, 120, -760], VIOLET, { fov: tall ? 70 : 62, name: 1, fog: .0013, maz: -20, mel: 24, mr: 3 })],
      ['#mojena', 0, shot([0, 26, -400], [tall ? 0 : -20, tall ? 190 : 205, -800], VIOLET, { fov: tall ? 70 : 64, fog: .0012, maz: 16, mel: 40, mr: 3 })],
      ['#mojena', 1, shot([tall ? 20 : -40, 290, -500], [tall ? 0 : -16, 262, -800], VIOLET, { fov: tall ? 66 : 58, fog: .0012, maz: 16, mel: 30, mr: 3 })],
      ['#work', 0, shot([0, 235, -40], [0, 190, -700], SODIUM, { fov: tall ? 74 : 64, fold: .0004, pivot: -200, fog: .0010, squash: .9, mel: -30 })],
      ['#work', .3, shot([0, 240, -60], [0, 330, -560], SODIUM, { fov: tall ? 90 : 82, fold: .0017, pivot: -40, fog: .0006, squash: .75, mel: -30 })],
      ['#work', .68, shot([0, 290, -70], [0, 520, -480], SODIUM, { fov: tall ? 96 : 90, fold: .0024, fog: .0005, squash: .56, roll: -.3, mel: -30 })],
      ['#work', .88, shot([0, 250, -40], [0, 330, -640], VIOLET, { fov: 76, fold: .0014, pivot: -100, fog: .0008, squash: .74, mel: -30 })],
      ['#sobre', 0, shot([0, 160, 90], [0, tall ? 235 : 205, -700], BLUE, { fov: tall ? 56 : 52, fog: .0010, maz: tall ? 0 : 4, mel: 18, mr: 13, giant: 1, gx: tall ? 0 : 50, gz: -640, gh: 560 })],
      ['#sobre', 1, shot([0, 200, 40], [0, tall ? 245 : 235, -700], BLUE, { fov: tall ? 56 : 52, fog: .0010, maz: tall ? 0 : 4, mel: 18, mr: 13.5, giant: 1, gx: tall ? 0 : 50, gz: -640, gh: 560 })],
      ['#contact', 0, shot([0, 210, 60], [0, tall ? 285 : 330, -500], DAWN, { fov: 58, fog: .0011, cloud: 1, maz: 60, mel: 30 })],
      ['#contact', 1, shot([0, 230, 60], [0, tall ? 305 : 350, -500], DAWN, { fov: 58, fog: .0011, cloud: 1, maz: 60, mel: 30 })],
    ].map(([sel, at, v]) => ({ el: document.querySelector(sel), at, v })).filter(s => s.el);
  }

  let track = [];
  let W = 0, H = 0, tall = false, scale = 1;
  const pageY = el => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
  function layout() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    tall = W / H < .82;
    track = shots(tall).map(s => ({ y: pageY(s.el) + s.at * Math.max(0, s.el.offsetHeight - innerHeight), v: s.v }));
    for (let i = 1; i < track.length; i++) track[i].y = Math.max(track[i].y, track[i - 1].y + 1);
    // Tangents for a Catmull-Rom flight over unevenly spaced shots.
    track.forEach((k, i) => {
      const a = track[Math.max(0, i - 1)], b = track[Math.min(track.length - 1, i + 1)];
      k.t = i && i < track.length - 1 ? k.v.map((_, j) => (b.v[j] - a.v[j]) / (b.y - a.y)) : k.v.map(() => 0);
    });
  }
  const at = {};
  function pose(y) {
    let i = 0;
    while (i < track.length - 2 && y > track[i + 1].y) i++;
    const a = track[i], b = track[i + 1], d = b.y - a.y;
    const t = clamp((y - a.y) / d, 0, 1), t2 = t * t, t3 = t2 * t, e = smooth(t);
    KEYS.forEach((key, j) => {
      // Position and aim fly on the spline; everything else eases between shots.
      at[key] = j < 6
        ? (2 * t3 - 3 * t2 + 1) * a.v[j] + (t3 - 2 * t2 + t) * d * a.t[j] + (3 * t2 - 2 * t3) * b.v[j] + (t3 - t2) * d * b.t[j]
        : mix(a.v[j], b.v[j], e);
    });
    // Reduced motion: hold the nearest shot instead of travelling.
    if (calm.matches) { const s = t < .5 ? a : b; KEYS.forEach((key, j) => { at[key] = s.v[j]; }); }
    return at;
  }

  // ---------------------------------------------------------------- GPU resources
  const progs = { tower: program(TOWER_VS, TOWER_FS), ground: program(GROUND_VS, GROUND_FS), sky: program(SKY_VS, SKY_FS), giant: program(GIANT_VS, GIANT_FS) };
  if (!Object.values(progs).every(check)) return;

  const buffer = (data, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  function vao(fill) { const v = gl.createVertexArray(); gl.bindVertexArray(v); fill(); gl.bindVertexArray(null); return v; }
  const attr = (loc, n, stride = 0, off = 0, div = 0) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); if (div) gl.vertexAttribDivisor(loc, div); };

  const cube = [];
  for (const [n, a, b] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]]]) {
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const p = n.map((v, i) => (v + a[i] * s + b[i] * t) * .5);
      cube.push(p[0], p[1] + .5, p[2], ...n);
    }
  }
  const boxes = plan();
  const count = boxes.length / 10;
  const towerVao = vao(() => {
    buffer(new Float32Array(cube)); attr(0, 3, 24, 0); attr(1, 3, 24, 12);
    buffer(boxes); attr(2, 3, 40, 0, 1); attr(3, 3, 40, 12, 1); attr(4, 4, 40, 24, 1);
  });
  const GX = 2, GZ = 90, END = SMALL ? 1650 : 1930; // ends with the last block
  const gv = [], gi = [];
  for (let j = 0; j <= GZ; j++) for (let i = 0; i <= GX; i++) gv.push(-3000 + 6000 * i / GX, 420 - (420 + END) * j / GZ);
  for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const a = j * (GX + 1) + i, b = a + GX + 1; gi.push(a, a + 1, b, a + 1, b + 1, b); }
  const groundVao = vao(() => { buffer(new Float32Array(gv)); attr(0, 2); buffer(new Uint16Array(gi), gl.ELEMENT_ARRAY_BUFFER); });
  const quadVao = vao(() => { buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); attr(0, 2); });

  function texture(unit, wrapMip) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, wrapMip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (wrapMip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  texture(0); texture(1, true); texture(2, true);
  const upload = (unit, src, mip) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  };

  // Symbols: Miguel's keystone M in red, the Mojena mark in green.
  (function marks() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
    x.globalCompositeOperation = 'lighter';
    x.save(); x.translate(76, 106); x.scale(3, 3); x.fillStyle = '#f00';
    x.fill(new Path2D('M0 100L0 0L32 0L57 54.3L40 72.5L20 31L20 100ZM120 100L120 0L88 0L63 54.3L80 72.5L100 31L100 100ZM60 61L77 78L60 95L43 78Z'));
    x.restore();
    x.scale(4, 4); x.strokeStyle = '#0f0'; x.lineWidth = 13; x.lineCap = x.lineJoin = 'round';
    x.stroke(new Path2D('M17 91V26L49 60L81 26M81 26H108M81 26V80C81 96 72 105 59 105C50 105 43 101 37 94'));
    upload(1, c, true);
  })();

  // The mask is the page's own <h1>: same words, font, size and place.
  const title = document.querySelector('#hero-title');
  const nameCam = { vp: new Float32Array(16), eye: [0, 0, 0] };
  function maskName() {
    const c = document.createElement('canvas');
    const k = Math.min(2, 2048 / Math.max(W, H));
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    x.scale(k, k);
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    const y0 = scrollY;
    for (const el of title.querySelectorAll('[data-line]')) {
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      if ('letterSpacing' in x) x.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
      const text = s.textTransform === 'uppercase' ? el.textContent.toUpperCase() : el.textContent;
      const m = x.measureText(text);
      const base = (el.offsetHeight - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
      x.save();
      x.translate(r.left, r.top + y0);
      x.scale(1, r.height / el.offsetHeight); // the phone layout stretches the letters
      x.fillText(text, 0, base);
      x.restore();
    }
    upload(0, c);
    const s = track[0].v, eye = s.slice(0, 3);
    nameCam.eye = eye;
    nameCam.vp = viewProjection(eye, basis(eye, s.slice(3, 6), s[6]), s[7] * Math.PI / 180, W / H);
  }

  const giantImg = document.querySelector('#giant');
  let giantAspect = 0;
  function loadGiant() {
    if (!giantImg) return;
    const ready = () => { giantAspect = giantImg.naturalWidth / giantImg.naturalHeight; upload(2, giantImg, true); draw(); };
    giantImg.loading = 'eager';
    giantImg.decode().then(ready).catch(() => {});
  }

  // ---------------------------------------------------------------- state driven from outside
  const state = { grow: 0, crew: new Float32Array(CREW), lit: 0, reveal: 0, signal: 0, signalTo: 0, floor: -1, floorNow: -1 };
  const auto = { t: 0, manned: null };   // plays the opening, minus what the agents took over
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, on: 0, to: 0 };
  let camY = 0, clock = 0, last = 0, running = false;
  let vp = new Float32Array(16);

  function resize() {
    const cap = SMALL ? 2 : 1.6;
    const dpr = Math.min(devicePixelRatio || 1, cap) * scale;
    const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; draw(); } // resizing clears it
  }

  function draw() {
    const p = pose(camY);
    const w = canvas.width, h = canvas.height, aspect = W / H, fov = p.fov * Math.PI / 180;
    const sway = calm.matches ? 0 : 1;
    const b0 = basis([p.ex, p.ey, p.ez], [p.tx, p.ty, p.tz], p.roll);
    // Down in the avenue the walls are 17 units away: sway less.
    const px = (ptr.x * mix(10, 26, clamp((p.ey - 110) / 110, 0, 1)) + Math.sin(clock * .21) * 5) * sway, py = (-ptr.y * 14 + Math.sin(clock * .17 + 1) * 3) * sway;
    const eye = [p.ex + b0.r[0] * px + b0.u[0] * py, p.ey + b0.r[1] * px + b0.u[1] * py, p.ez + b0.r[2] * px + b0.u[2] * py];
    const b = basis(eye, [p.tx, p.ty, p.tz], p.roll);
    vp = viewProjection(eye, b, fov, aspect);

    const rad = Math.PI / 180;
    const dir = (az, el) => [Math.sin(az * rad) * Math.cos(el * rad), Math.sin(el * rad), -Math.cos(az * rad) * Math.cos(el * rad)];
    const common = u => {
      gl.uniform3fv(u.uEye, eye);
      gl.uniform3f(u.uZen, p.z0, p.z1, p.z2); gl.uniform3f(u.uMid, p.m0, p.m1, p.m2); gl.uniform3f(u.uHor, p.h0, p.h1, p.h2);
      gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uFog, p.fog); gl.uniform1f(u.uName, p.name); gl.uniform1f(u.uDeep, Math.min(1, p.fold / .0004));
      gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uPtr, (ptr.x * .5 + .5) * w, (.5 - ptr.y * .5) * h); gl.uniform1f(u.uPtrOn, ptr.on);
      gl.uniformMatrix4fv(u.uNameVP, false, nameCam.vp); gl.uniform3fv(u.uNameEye, nameCam.eye);
      gl.uniform1i(u.uMask, 0); gl.uniform1i(u.uMarks, 1); gl.uniform1i(u.uPhoto, 2);
      gl.uniform1f(u.uReveal, state.reveal * 1.03); gl.uniform1f(u.uLit, state.lit);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      gl.uniform3f(u.uBend, p.fold, p.pivot, p.squash);
    };

    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.useProgram(progs.tower.p); let u = progs.tower.u; common(u);
    gl.uniform1f(u.uGrow, state.grow); gl.uniform1fv(u.uCrew, state.crew); gl.uniform1f(u.uFloor, state.floorNow);
    gl.bindVertexArray(towerVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, count);

    gl.disable(gl.CULL_FACE);
    gl.useProgram(progs.ground.p); common(progs.ground.u);
    gl.bindVertexArray(groundVao); gl.drawElements(gl.TRIANGLES, gi.length, gl.UNSIGNED_SHORT, 0);

    // Sky last among the opaque passes: only the pixels nothing covers.
    gl.useProgram(progs.sky.p); u = progs.sky.u; common(u);
    const ty = Math.tan(fov / 2);
    gl.uniform3fv(u.uF, b.f); gl.uniform3fv(u.uR, b.r); gl.uniform3fv(u.uU, b.u); gl.uniform2f(u.uTan, ty * aspect, ty);
    gl.uniform4f(u.uMoon, ...dir(p.maz, p.mel), p.mr * rad);
    gl.uniform1f(u.uCloud, p.cloud);
    gl.uniform4f(u.uSig, ...dir(tall ? 0 : 15, 25), (tall ? 8 : 10.5) * rad);
    gl.uniform1f(u.uSigOn, state.signal);
    gl.uniform3fv(u.uLamp, unit(sub([MAIN.x, LAMP, MAIN.z], eye)));
    gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (p.giant > .01 && giantAspect) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.useProgram(progs.giant.p); u = progs.giant.u; common(u);
      gl.uniform4f(u.uGiant, p.gx, p.gy - (1 - p.giant) * p.gh * .9, p.gz, p.gh);
      gl.uniform3f(u.uGiantR, 1, 0, 0); gl.uniform1f(u.uGiantAspect, giantAspect); gl.uniform1f(u.uGiantOn, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
  }

  // ---------------------------------------------------------------- loop
  let raf = 0, slow = 0, frames = 0, before = 0, settled = false;
  function tick(ms) {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    // Nothing but traffic and clouds moving: half the frames are enough.
    const idle = auto.t >= 1 && Math.abs(scrollY - camY) < .5 && Math.abs(ptr.tx - ptr.x) + Math.abs(ptr.ty - ptr.y) < .004 && Math.abs(state.signalTo - state.signal) < .01;
    if (idle && ms - last < 28) return;
    const raw = (ms - last) / 1000 || .016, dt = Math.min(.1, raw);
    last = ms;
    clock += dt;
    const ease = 1 - Math.exp(-dt * 9);
    camY += (scrollY - camY) * ease;
    ptr.x += (ptr.tx - ptr.x) * (1 - Math.exp(-dt * 4)); ptr.y += (ptr.ty - ptr.y) * (1 - Math.exp(-dt * 4));
    ptr.on += (ptr.to - ptr.on) * ease;
    state.signal += (state.signalTo - state.signal) * (1 - Math.exp(-dt * 6));
    state.floorNow = state.floor < 0 ? -1 : state.floorNow < 0 ? state.floor : state.floorNow + (state.floor - state.floorNow) * ease;
    if (auto.t < 1) {
      auto.t = Math.min(1, auto.t + dt / 2.6);
      const e = smooth(auto.t);
      state.grow = Math.max(state.grow, e); state.lit = Math.max(state.lit, e);
      if (!auto.manned) state.reveal = clamp(auto.t * 1.8 - .8, 0, 1);
      for (let i = 0; i < CREW; i++) if (!auto.manned?.includes(i)) state.crew[i] = e;
    }
    draw();
    // Trade pixels for smoothness on slower GPUs. When a step down changes
    // nothing, the frame rate is capped (battery saver): give it back.
    if (settled || idle) return;
    slow += Math.min(.5, raw); frames++;
    if (frames === 45) {
      const avg = slow / frames;
      if (before && avg > before * .9) { scale = Math.min(1, scale / .7); settled = true; resize(); }
      else if (avg > .024 && scale > .5) { scale *= .7; before = avg; resize(); }
      else before = 0;
      slow = 0; frames = 0;
    }
  }
  function still() { // one frame, no loop: reduced motion
    camY = scrollY;
    Object.assign(state, { grow: 1, lit: 1, reveal: 1, signal: state.signalTo, floorNow: state.floor });
    state.crew.fill(1);
    draw();
  }
  function play() {
    const go = !document.hidden && !calm.matches;
    if (go && !running) { running = true; last = performance.now(); slow = frames = 0; raf = requestAnimationFrame(tick); }
    if (!go) { running = false; cancelAnimationFrame(raf); }
    if (calm.matches) still();
  }

  // ---------------------------------------------------------------- boot
  function relayout(remask) {
    layout(); resize();
    if (remask) maskName();
    if (calm.matches) still();
  }
  root.classList.add('city-on');
  layout();
  camY = scrollY;
  resize(); // sky and bare land while the lettering loads
  const font = getComputedStyle(title.querySelector('[data-line]') || title);
  const fontReady = document.fonts ? Promise.race([document.fonts.load(`${font.fontWeight} 100px ${font.fontFamily}`, 'MIGUEL'), new Promise(r => setTimeout(r, 2500))]).catch(() => {}) : Promise.resolve();
  const ready = fontReady.then(() => { relayout(true); play(); });
  document.fonts?.ready.then(() => relayout(true));
  if ('IntersectionObserver' in window && giantImg) {
    const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { io.disconnect(); loadGiant(); } }, { rootMargin: '250% 0px' });
    io.observe(document.querySelector('#sobre'));
  } else loadGiant();

  let width = innerWidth, height = innerHeight;
  addEventListener('resize', () => {
    // Phones resize the viewport when their bars slide: only the width matters there.
    const real = innerWidth !== width || Math.abs(innerHeight - height) > 160 || !SMALL;
    if (!real) return;
    width = innerWidth; height = innerHeight;
    relayout(true);
  });
  new ResizeObserver(() => relayout(false)).observe(document.querySelector('main'));
  document.addEventListener('visibilitychange', play);
  calm.addEventListener('change', play);
  let queued = false;
  addEventListener('scroll', () => {
    if (!calm.matches || queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; still(); });
  }, { passive: true });
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', e => { ptr.tx = e.clientX / innerWidth * 2 - 1; ptr.ty = e.clientY / innerHeight * 2 - 1; ptr.to = 1; }, { passive: true });
    document.addEventListener('mouseleave', () => { ptr.tx = ptr.ty = 0; ptr.to = 0; });
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; root.classList.remove('city-on'); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  // ---------------------------------------------------------------- what the page can ask of the city
  window.mmCity = {
    ready,
    crew: CREW,
    // Hands the name and these crew towers over to the agents (assets/build-mode.js).
    takeOver(towers) { auto.manned = towers; },
    set(key, v) { state[key] = v; },
    pull(i, v) { state.crew[i] = v; },
    // Foot and roof of a crew tower in viewport pixels: as it stands now, or
    // fully grown in the opening shot when `grown` is given.
    tower(i, grown) {
      const { x, z, h } = crew[i], m = grown ? nameCam.vp : vp;
      const project = y => {
        const [a, b, w] = [0, 1, 3].map(r => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12]);
        return [(a / w * .5 + .5) * W, (.5 - b / w * .5) * H];
      };
      return { foot: project(0), roof: project(h * (grown || state.crew[i])), floors: Math.round(h / 4) };
    },
    floor(i, of) { state.floor = i < 0 ? -1 : mix(tall ? 205 : 150, 250, of > 1 ? i / (of - 1) : 0); },
    signal(on) { state.signalTo = on ? 1 : 0; if (calm.matches) still(); },
  };
})();
