// Draws a painting with its colour changes. WebGL2 when there is one, a plain canvas when not.
import { GRID, LEVELS, sampleLut } from './core.js';

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 colour;
uniform sampler2D photo, mask;
uniform sampler3D lutA, lutB;
uniform vec2 strength, other;
uniform float split;

vec3 change(sampler3D lut, vec3 c, float s) {
  const float G = ${GRID}.0, L = ${LEVELS}.0;
  float level = clamp(s, 0.0, 1.0) * (L - 1.0);
  float lo = min(floor(level), L - 2.0);
  vec3 p = c * (G - 1.0);
  vec2 xy = (p.xy + 0.5) / G;
  vec3 a = texture(lut, vec3(xy, (lo * G + p.z + 0.5) / (G * L))).rgb;
  vec3 b = texture(lut, vec3(xy, ((lo + 1.0) * G + p.z + 0.5) / (G * L))).rgb;
  return mix(a, b, level - lo);
}

void main() {
  vec3 c = texture(photo, uv).rgb;
  vec2 s = uv.x < split ? strength : other;
  if (s.x + s.y > 0.0) {
    vec2 w = texture(mask, uv).rg * s;
    c = clamp(c + change(lutA, c, w.x), 0.0, 1.0);
    c = clamp(c + change(lutB, c, w.y), 0.0, 1.0);
  }
  colour = vec4(c, 1.0);
}`;

export function createRenderer(canvas, { forceCanvas = false } = {}) {
  const gl = forceCanvas ? null : canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  return gl ? glRenderer(canvas, gl) : canvasRenderer(canvas);
}

function glRenderer(canvas, gl) {
  let program, textures, locations;
  const setUp = () => {
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    gl.useProgram(program);
    textures = ['photo', 'mask', 'lutA', 'lutB'].map((name, unit) => {
      const target = unit < 2 ? gl.TEXTURE_2D : gl.TEXTURE_3D;
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, texture);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, p, gl.CLAMP_TO_EDGE);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.uniform1i(gl.getUniformLocation(program, name), unit);
      return { texture, target, unit };
    });
    locations = { strength: gl.getUniformLocation(program, 'strength'), other: gl.getUniformLocation(program, 'other'), split: gl.getUniformLocation(program, 'split') };
  };
  setUp();
  const bind = (i) => {
    gl.activeTexture(gl.TEXTURE0 + textures[i].unit);
    gl.bindTexture(textures[i].target, textures[i].texture);
  };
  return {
    kind: 'webgl2',
    setImages(photo, mask) {
      canvas.width = photo.naturalWidth;
      canvas.height = photo.naturalHeight;
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      [photo, mask].forEach((image, i) => {
        bind(i);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      });
    },
    setLut(i, lut) {
      bind(2 + i);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, GRID, GRID, GRID * LEVELS, 0, gl.RGBA, gl.FLOAT, lut);
    },
    // `strength` colours the left of the line and `other` the right. [0, 0] is the plain photo.
    draw(strength, split, other = [0, 0]) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(locations.strength, strength[0], strength[1]);
      gl.uniform2f(locations.other, other[0], other[1]);
      gl.uniform1f(locations.split, split);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // Colour of one pixel as drawn, for tests.
    pixel(x, y) {
      const out = new Uint8Array(4);
      gl.readPixels(Math.floor(x * canvas.width), Math.floor((1 - y) * canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return [...out.slice(0, 3)];
    },
  };
}

function canvasRenderer(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let photo, mask, width, height, pending = null;
  const luts = [null, null];
  const read = (image) => {
    ctx.drawImage(image, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  };
  const paint = (strength, split, other) => {
    const out = ctx.createImageData(width, height);
    const d = out.data;
    d.set(photo.data);
    for (let p = 0; p < d.length; p += 4) {
      const side = (p / 4) % width < split * width ? strength : other;
      if (!side[0] && !side[1]) continue;
      let c = [d[p] / 255, d[p + 1] / 255, d[p + 2] / 255];
      for (let layer = 0; layer < 2; layer++) {
        const w = (mask.data[p + layer] / 255) * side[layer];
        if (w > 0.004 && luts[layer]) c = sampleLut(luts[layer], c, w);
      }
      d[p] = c[0] * 255;
      d[p + 1] = c[1] * 255;
      d[p + 2] = c[2] * 255;
    }
    ctx.putImageData(out, 0, 0);
  };
  return {
    kind: 'canvas',
    setImages(image, maskImage) {
      const scale = Math.min(1, 640 / image.naturalWidth);
      width = canvas.width = Math.round(image.naturalWidth * scale);
      height = canvas.height = Math.round(image.naturalHeight * scale);
      mask = read(maskImage);
      photo = read(image);
    },
    setLut(i, lut) {
      luts[i] = lut;
    },
    draw(strength, split, other = [0, 0]) {
      const waiting = pending !== null;
      pending = [strength, split, other];
      if (waiting) return;
      requestAnimationFrame(() => {
        const next = pending;
        pending = null;
        paint(...next);
      });
    },
    pixel(x, y) {
      return [...ctx.getImageData(Math.floor(x * width), Math.floor(y * height), 1, 1).data.slice(0, 3)];
    },
  };
}
