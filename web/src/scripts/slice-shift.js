// Slice shift: the one picture effect on the site, shared by the mirror page (the camera)
// and the project player's »« button (the video). Change it here and both change. The
// numbers and the strip maths are in lib/slice-shift.js.
//
// The picture is cut into upright strips; each shows the picture moved sideways along the
// cut, so the two sides of each cut slide past each other and straight edges stay straight,
// as on the studio's build. The split stays still: sound doesn't move it.
//
// Two ways to draw it:
// - createSliceShift: WebGL, the real thing, with soft cuts. It has to read the picture's
//   pixels, so it works for the camera and for a video file its host shares (CORS).
// - createSliceShiftFilter: for a picture the page may not read (a Vimeo player, which is
//   another site's frame, or a file its host won't share). An SVG filter moves the same
//   strips by the same amounts without reading anything; only the cuts are hard.

import { SHIFT, SOFT, STRIP, strips } from '../lib/slice-shift.js';

const float = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));

const VERTEX = `
attribute vec2 p;
varying vec2 v;
void main() {
  v = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform vec2 uRes;
uniform sampler2D uCam;
uniform vec2 uCamRes;
// 1.0 shows the picture mirrored, as a mirror does (the camera); 0.0 as it is (a film).
uniform float uMirror;
const float STRIP = ${float(STRIP)};
// How far each strip moves from the next, as a share of a strip.
const float SHIFT = ${float(SHIFT)};
const float SOFT = ${float(SOFT)};

// The picture, covering the frame, at a point given as shares of the frame.
vec3 cam(vec2 uv) {
  float s = (uRes.x / uRes.y) / (uCamRes.x / uCamRes.y);
  if (s > 1.0) uv.y = (uv.y - 0.5) / s + 0.5;
  else uv.x = (uv.x - 0.5) * s + 0.5;
  uv.x = mix(uv.x, 1.0 - uv.x, uMirror);
  // Mirror at the edges instead of smearing the last pixel.
  uv = abs(mod(uv + 1.0, 2.0) - 1.0);
  return texture2D(uCam, uv).rgb;
}

// Strip n's picture at this point: the picture moved n strips' worth of shift.
vec3 strip(float n) {
  return cam(vec2(v.x - n * SHIFT * STRIP, v.y));
}

void main() {
  float b = (v.x - 0.5) / STRIP + 0.5;
  float n = floor(b);
  float into = fract(b) * STRIP;
  float soft = min(SOFT, STRIP * 0.5);
  vec3 col = strip(n);
  // Soft cuts: half and half on the cut, the strip's own picture SOFT away from it.
  if (into < soft) col = mix(col, strip(n - 1.0), 0.5 - 0.5 * smoothstep(0.0, soft, into));
  else if (STRIP - into < soft) col = mix(col, strip(n + 1.0), 0.5 - 0.5 * smoothstep(0.0, soft, STRIP - into));
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * Draws pictures through the effect into `canvas`, at the canvas's own size. Null without
 * WebGL. `draw(source)` takes a playing <video> and returns false when its pixels may not
 * be read (a file its host doesn't share).
 */
export function createSliceShift(canvas, { mirrored = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return null;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, SHADER));
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  } catch (error) {
    console.error(error);
    return null;
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const picture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, picture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // Full CSS pixels, so the picture stays sharp. Not more, to keep phones cool.
  const resize = () => {
    const w = Math.max(2, Math.round(canvas.clientWidth || innerWidth));
    const h = Math.max(2, Math.round(canvas.clientHeight || innerHeight));
    if (w === canvas.width && h === canvas.height) return;
    canvas.width = w;
    canvas.height = h;
  };

  return {
    /** One frame. False when the picture can't be read. */
    draw(source) {
      if (!source.videoWidth || source.readyState < 2) return true;
      resize();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      } catch {
        // The host doesn't share the video: WebGL may not read it.
        return false;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.uniform1i(uniforms.uCam, 0);
      gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
      gl.uniform2f(uniforms.uCamRes, source.videoWidth, source.videoHeight);
      gl.uniform1f(uniforms.uMirror, mirrored ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

const SVG = 'http://www.w3.org/2000/svg';
let filters = 0;

/**
 * The effect as an SVG filter on `element`'s wrapper, for a picture the page may not read.
 * It goes on the wrapper, not the element: WebKit (Safari, and every iPhone browser) draws
 * nothing at all for an iframe with an SVG filter of its own, but filters its wrapper fine.
 * Sizes are fractions of the wrapper (objectBoundingBox): WebKit also dropped the filter when
 * they were in pixels.
 */
export function createSliceShiftFilter(element) {
  const target = element.parentElement ?? element;
  const id = `slice-shift-${(filters += 1)}`;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  // Behaviour: the filter's own element takes no room.
  svg.style.position = 'absolute';
  const set = (node, attributes) => Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)));
  const filter = document.createElementNS(SVG, 'filter');
  filter.id = id;
  set(filter, {
    filterUnits: 'objectBoundingBox',
    primitiveUnits: 'objectBoundingBox',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    'color-interpolation-filters': 'sRGB',
  });
  const merge = document.createElementNS(SVG, 'feMerge');
  strips().forEach((strip, i) => {
    // Each strip's region, cut to the picture: what a strip draws outside it is never seen.
    const x = Math.max(0, strip.x);
    const width = Math.min(1, strip.x + strip.width) - x;
    if (width <= 0) return;
    const offset = document.createElementNS(SVG, 'feOffset');
    set(offset, { in: 'SourceGraphic', x: x.toFixed(5), width: width.toFixed(5), y: 0, height: 1, dx: strip.dx.toFixed(5), result: `strip${i}` });
    const node = document.createElementNS(SVG, 'feMergeNode');
    node.setAttribute('in', `strip${i}`);
    filter.append(offset);
    merge.append(node);
  });
  filter.append(merge);
  svg.append(filter);
  document.body.append(svg);

  return {
    // Behaviour: the filter is the effect, so it is set and cleared here.
    start() {
      target.style.filter = `url(#${id})`;
    },
    stop() {
      target.style.filter = '';
    },
    destroy() {
      this.stop();
      svg.remove();
    },
  };
}
