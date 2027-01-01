/// The points a card is made of: PlayerCardPoints.metal, line for line, in the
/// browser's own shading language, with the few numbers Swift worked out for it
/// each frame worked out here.
///
/// A few points circle the middle, each on its own orbit. Every other point
/// belongs to a lattice that halves its pitch at each level, so a level holds
/// four times the points of the one before and keeps every point the earlier
/// ones had. Raising `level` only ever adds points between the ones already
/// there, and by the last level they are a pixel apart: a surface.

/// The level at which nothing is left between the points.
export const SOLID = 7
const FIRST = 38

export const smooth = (t, a, b) => {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1)
  return x * x * (3 - 2 * x)
}

/// How far the doubling has gone by `t`. Every level is four times the points,
/// and each takes less time than the last.
export const levelAt = (t, start, length) => {
  const x = Math.min(Math.max((t - start) / length, 0), 1)
  return (SOLID * (Math.exp(1.6 * x) - 1)) / (Math.exp(1.6) - 1)
}

/// Seconds of turning by `t`: steady while the points only circle, a little
/// quicker once they multiply, and still before the last of them land, so they
/// close up on a surface at rest.
export const turningAt = (t, start, length) => {
  if (start == null || t <= start) return t
  const span = length * 0.9, x = Math.min((t - start) / span, 1)
  return start + span * (x + x * x - x * x * x)
}

const VERTEX = `#version 300 es
in vec2 corner; out vec2 uv;
void main() { uv = corner; gl_Position = vec4(corner.x * 2. - 1., 1. - corner.y * 2., 0., 1.); }`

const FRAGMENT = `#version 300 es
precision highp float;
#define kLevels 7.0
#define kDeep 9.0
uniform vec2 size, centre;
uniform vec4 grid, dots, turn, field, ink, place;
uniform float seeds[${FIRST * 5}];
uniform float colour;
uniform sampler2D picture;
in vec2 uv; out vec4 result;

float hash12(vec2 p) { vec3 q = fract(vec3(p.x, p.y, p.x) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 hash32(vec2 p) { vec3 q = fract(vec3(p.x, p.y, p.x) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec2 chosen(vec2 cell, float depth) { float k = floor(hash12(cell + depth * vec2(37.17, 91.73) + 11.5) * 4.); return vec2(mod(k, 2.), floor(k * .5)); }
vec2 turned(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float box(vec2 p, vec2 e, float r) { vec2 d = abs(p) - e + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
float disc(float dist, float radius, float blur, float pixel) {
  float edge = pixel * .6, soft = max(blur, edge);
  float focus = radius * radius / (radius * radius + 1.5 * blur * blur);
  return focus * clamp(radius / edge, 0., 1.) * (1. - smoothstep(radius - soft, radius + soft, dist));
}

void main() {
  vec2 position = uv * size;
  float pixel = grid.x, corner = grid.y, cell = grid.z, level = grid.w;
  float radius = dots.x, blur = dots.y, wobble = dots.z, twinkle = dots.w;
  float angle = turn.x, twist = turn.y, twistRadius = turn.z, tilt = turn.w;
  float reach = field.x, feather = field.y, fill = field.z, time = field.w;
  vec2 extent = size * .5;
  float seen = 0.;

  for (int i = 0; i < ${FIRST}; i++) {
    vec2 at = centre + vec2(seeds[i * 5], seeds[i * 5 + 1]);
    float r = seeds[i * 5 + 2];
    if (corner >= 0.) r = min(r, max(-box(at - extent, extent, corner), 0.));
    float a = seeds[i * 5 + 4] * disc(distance(position, at), r, seeds[i * 5 + 3], pixel);
    seen += a * (1. - seen);
  }

  if (level > 0.) {
    vec2 squash = vec2(1., tilt);
    vec2 flat_ = (position - centre) / squash;
    float spin = angle + twist / (1. + dot(flat_, flat_) / (twistRadius * twistRadius));
    vec2 q = turned(flat_, -spin);
    float depth = min(floor(level), kLevels - 1.);
    vec2 home = floor(q / (cell / exp2(depth)));
    for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) {
      vec2 here = home + vec2(float(ox), float(oy));
      vec2 first = here;
      float since = depth;
      for (int climb = 0; climb < 7; climb++) {
        if (since <= .5) break;
        vec2 parent = floor(first * .5);
        vec2 pick = chosen(parent, since - 1.);
        vec2 which = first - parent * 2.;
        if (which.x != pick.x || which.y != pick.y) break;
        first = parent; since -= 1.;
      }
      vec3 chance = hash32(first + since * vec2(53.1, 17.7) + 3.3);
      float born = since + log2(1. + 3. * chance.x) * .5;
      float grown = smoothstep(born, born + .5, level);
      if (grown <= 0.) continue;
      vec2 leaf = here;
      for (int n = 0; n < 9; n++) { float d = depth + float(n); if (d >= kDeep - .5) break; leaf = leaf * 2. + chosen(leaf, d); }
      vec2 spot = (leaf + .5) * (cell / exp2(kDeep));
      float phase = chance.z * 6.2832;
      spot += wobble * vec2(cos(time * (.5 + chance.y * .6) + phase), sin(time * (.4 + chance.x * .6) + phase * 1.7));
      float spun = angle + twist / (1. + dot(spot, spot) / (twistRadius * twistRadius));
      vec2 at = centre + turned(spot, spun) * squash;
      float r = min(radius * mix(.6, 1.4, chance.y), .95 * cell / exp2(level)) * grown
        * (1. - smoothstep(reach - feather, reach, length(spot)));
      if (corner >= 0.) r = min(r, max(-box(at - extent, extent, corner), 0.));
      float shine = mix(1., .65 + .3 * sin(time + chance.x * 40.), twinkle);
      float a = shine * disc(distance(position, at), r, chance.z < .34 ? blur : blur / 6., pixel);
      seen += a * (1. - seen);
    }
  }
  seen += fill * (1. - seen);

  // What the points are made of: the picture under them, or their own ink
  // until it has come through.
  vec2 in_ = (uv - place.xy) / place.zw;
  vec4 under = in_.x < 0. || in_.y < 0. || in_.x > 1. || in_.y > 1. ? vec4(0.) : texture(picture, in_) * colour;
  float rest = (1. - colour) * (1. - under.a);
  result = (under + vec4(ink.rgb, 1.) * rest) * seen * ink.a;
}`

/// A canvas that shows a picture through its points. Null where the browser
/// has no WebGL 2; the card then simply fades in.
export function pointsOn(canvas) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(kind)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const at = {}
  const uniform = (name) => (at[name] ??= gl.getUniformLocation(program, name))
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value)

  return {
    /// The picture under the points; drawn at half size first when it is far
    /// larger than the card, which is all the sharpness there is room for.
    show(picture) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture) },

    /// `size` is the space the points are drawn in, in its own units, and
    /// `unit` how many of those make a point on screen. The rest is as
    /// PlayerCardPoints names it.
    draw({ size, centre, unit = 1, swarm = 1, dot = 1, corner = -1, level, clock, time, colour = 1, ink = [1, 1, 1], alpha = 1, place = [0, 0, 1, 1] }) {
      const grain = swarm * unit
      const home = 84 * grain
      const far = Math.hypot(Math.max(centre[0], size[0] - centre[0]), Math.max(centre[1], size[1] - centre[1])) + 40 * unit
      const reach = home + (far - home) * smooth(level, 0.2, 3.4)
      const tilt = 0.7 + 0.3 * smooth(level, 0.4, 3.2)
      const shrink = 2 ** (-0.39 * level) * dot * unit
      const fine = 2 ** -level
      const twinkle = 1 - smooth(level, 2.5, 5)
      const seeds = new Float32Array(FIRST * 5)
      for (let i = 0; i < FIRST; i++) {
        const angle = i * 2.39996 + clock * (0.3 + (i % 5) * 0.025)
        const orbit = ((12 + (i % 9) * 7 + Math.sin(time * 0.7 + i) * 12) * grain * reach) / home
        const flicker = 0.35 + (Math.sin(time + i) + 1) * 0.3
        seeds.set([Math.cos(angle) * orbit, Math.sin(angle) * orbit * tilt, (1 + (i % 4) / 2) * shrink,
          (i % 3 === 0 ? 3 : 0.5) * dot * unit * fine, flicker + (1 - flicker) * (1 - twinkle)], i * 5)
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uniform('size'), ...size)
      gl.uniform2f(uniform('centre'), ...centre)
      gl.uniform4f(uniform('grid'), size[0] / canvas.width, corner, 23 * grain, level)
      gl.uniform4f(uniform('dots'), 1.75 * shrink, 3 * dot * unit * fine, 0.15 * 23 * grain * fine, twinkle)
      gl.uniform4f(uniform('turn'), clock * 0.35, 0.8 * smooth(level, 0, 3.5), 60 * grain, tilt)
      gl.uniform4f(uniform('field'), reach, 30 * grain * (1 - 0.6 * smooth(level, 2, 4)), smooth(level, SOLID - 1, SOLID), time)
      gl.uniform4f(uniform('ink'), ...ink, alpha)
      gl.uniform4f(uniform('place'), ...place)
      gl.uniform1f(uniform('colour'), colour)
      gl.uniform1fv(uniform('seeds'), seeds)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    end() { gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }
}
