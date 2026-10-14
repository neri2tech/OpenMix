/**
 * GLSL for the compositor. WebGL2 / GLSL ES 3.00.
 *
 * Kept in one place so the shader contracts (uniform names, attribute names)
 * are visible at a glance: the compositor and these strings must agree.
 */

/** Unit quad, 0..1, as a triangle strip. */
export const QUAD_POSITIONS = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])

const LAYER_VERTEX = `#version 300 es
in vec2 a_pos;
// u_clip: x, y, width, height in clip space (-1..1)
// u_uv:   u0, v0, u1, v1  (v0 top, v1 bottom)
uniform vec4 u_clip;
uniform vec4 u_uv;
out vec2 v_uv;
out vec2 v_local_pos;
void main() {
  vec2 clip = vec2(u_clip.x + a_pos.x * u_clip.z, u_clip.y + a_pos.y * u_clip.w);
  v_uv = vec2(mix(u_uv.x, u_uv.z, a_pos.x), mix(u_uv.w, u_uv.y, a_pos.y));
  v_local_pos = a_pos;
  gl_Position = vec4(clip, 0.0, 1.0);
}`

/**
 * Draws one source into the active framebuffer, applying colour correction and
 * an optional chroma key. Alpha is the key result scaled by layer opacity, so
 * the host can blend the layer with fixed-function blending.
 */
const LAYER_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_local_pos;
uniform sampler2D u_tex;
uniform float u_opacity;
// brightness, contrast, saturation, hueDegrees
uniform vec4 u_adjust;
// enabled (0/1), tolerance, softness, spill
uniform vec4 u_key;
uniform vec3 u_keyColour;
// border radius in pixels, and layer quad size in pixels
uniform float u_radius;
uniform vec2 u_size;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 applyHue(vec3 colour, float degrees) {
  if (abs(degrees) < 0.001) return colour;
  float a = radians(degrees);
  float c = cos(a);
  float s = sin(a);
  mat3 m = mat3(
    0.213 + c * 0.787 - s * 0.213, 0.213 - c * 0.213 + s * 0.143, 0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 - s * 0.715, 0.715 + c * 0.285 + s * 0.140, 0.715 - c * 0.715 + s * 0.715,
    0.072 - c * 0.072 + s * 0.928, 0.072 - c * 0.072 - s * 0.283, 0.072 + c * 0.928 + s * 0.072
  );
  return clamp(m * colour, 0.0, 1.0);
}

void main() {
  vec4 tex = texture(u_tex, v_uv);
  vec3 colour = tex.rgb;

  // Contrast pivots around mid grey, then brightness scales.
  colour = (colour - 0.5) * u_adjust.y + 0.5;
  colour = colour * u_adjust.x;
  // Saturation as a lerp between luminance and full colour.
  float luma = dot(colour, LUMA);
  colour = mix(vec3(luma), colour, u_adjust.z);
  colour = applyHue(colour, u_adjust.w);
  colour = clamp(colour, 0.0, 1.0);

  float alpha = tex.a;

  // Border radius / rounded corners SDF
  if (u_radius > 0.001 && u_size.x > 0.0 && u_size.y > 0.0) {
    vec2 p = abs((v_local_pos - 0.5) * u_size) - (u_size * 0.5 - u_radius);
    float dist = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - u_radius;
    alpha *= 1.0 - smoothstep(0.0, 1.5, dist);
  }

  if (u_key.x > 0.5) {
    float tolerance = max(u_key.y, 0.0001);
    float softness = max(u_key.z, 0.0001);
    // Distance in a chroma-weighted space: a plain RGB distance keys out dark
    // pixels of a different hue, which reads as a hole in the picture.
    vec3 delta = colour - u_keyColour;
    float dist = length(vec2(delta.r - delta.g, delta.b - delta.g));
    float keep = smoothstep(tolerance, tolerance + softness, dist);
    alpha *= keep;
    // Despill: pull the key colour's dominant channel out of kept pixels.
    float spillAmount = u_key.w * (1.0 - keep);
    colour = mix(colour, vec3(dot(colour, LUMA)), spillAmount * 0.5);
  }

  outColor = vec4(colour, alpha * u_opacity);
}`

const TRANSITION_VERTEX = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos * 2.0 - 1.0, 0.0, 1.0);
}`

/**
 * Blends two fully rendered scenes. u_kind selects the effect; a single shader
 * keeps the render path identical for every transition type.
 */
const TRANSITION_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_from;
uniform sampler2D u_to;
uniform float u_progress;
// travel direction of the edge, normalised
uniform vec2 u_dir;
uniform int u_kind; // 0 fade, 1 wipe, 2 slide
uniform float u_feather;
out vec4 outColor;

/**
 * Incoming content wins where it has any coverage, so layers keep their alpha.
 * GLSL requires a function to be declared before it is called, so this must
 * precede main().
 */
vec4 overlayed(vec4 under, vec4 over) {
  float a = over.a + under.a * (1.0 - over.a);
  if (a <= 0.0) return vec4(0.0);
  vec3 rgb = (over.rgb * over.a + under.rgb * under.a * (1.0 - over.a)) / a;
  return vec4(rgb, a);
}

void main() {
  vec4 fromColour = texture(u_from, v_uv);
  vec4 toColour = texture(u_to, v_uv);

  if (u_kind == 0) {
    // Fade / Merge
    outColor = mix(fromColour, toColour, u_progress);
    return;
  }

  if (u_kind == 1) {
    // Wipe
    float coord = abs(u_dir.x) > 0.0
      ? (u_dir.x > 0.0 ? v_uv.x : 1.0 - v_uv.x)
      : (u_dir.y > 0.0 ? v_uv.y : 1.0 - v_uv.y);
    float reveal = 1.0 - smoothstep(u_progress - u_feather, u_progress + u_feather, coord);
    outColor = mix(vec4(fromColour.rgb, 1.0), vec4(toColour.rgb, 1.0), reveal);
    return;
  }

  if (u_kind == 2) {
    // Slide
    vec2 toUv = v_uv + u_dir * (1.0 - u_progress);
    vec2 fromUv = v_uv - u_dir * u_progress;
    vec4 slidTo = (toUv.x >= 0.0 && toUv.x <= 1.0 && toUv.y >= 0.0 && toUv.y <= 1.0)
      ? vec4(texture(u_to, toUv).rgb, 1.0) : vec4(0.0);
    vec4 slidFrom = (fromUv.x >= 0.0 && fromUv.x <= 1.0 && fromUv.y >= 0.0 && fromUv.y <= 1.0)
      ? vec4(texture(u_from, fromUv).rgb, 1.0) : vec4(0.0);
    outColor = overlayed(slidFrom, slidTo);
    return;
  }

  if (u_kind == 3) {
    // Zoom: incoming zooms in from center
    float scale = max(0.001, u_progress);
    vec2 zoomUv = (v_uv - 0.5) / scale + 0.5;
    vec4 zoomedTo = (zoomUv.x >= 0.0 && zoomUv.x <= 1.0 && zoomUv.y >= 0.0 && zoomUv.y <= 1.0)
      ? vec4(texture(u_to, zoomUv).rgb, 1.0) : vec4(0.0);
    outColor = overlayed(fromColour, zoomedTo);
    return;
  }

  if (u_kind == 4) {
    // CrossZoom
    float fromScale = 1.0 + u_progress * 1.5;
    vec2 fromUv = (v_uv - 0.5) / fromScale + 0.5;
    vec4 zFrom = texture(u_from, clamp(fromUv, 0.0, 1.0));

    float toScale = 0.5 + u_progress * 0.5;
    vec2 toUv = (v_uv - 0.5) / max(0.001, toScale) + 0.5;
    vec4 zTo = (toUv.x >= 0.0 && toUv.x <= 1.0 && toUv.y >= 0.0 && toUv.y <= 1.0)
      ? texture(u_to, toUv) : vec4(0.0);

    outColor = mix(zFrom, zTo, smoothstep(0.2, 0.8, u_progress));
    return;
  }

  if (u_kind == 5) {
    // Fly
    vec2 flyOffset = u_dir * (1.0 - u_progress) * 1.5;
    float flyScale = 0.2 + u_progress * 0.8;
    vec2 flyUv = (v_uv - 0.5 + flyOffset) / flyScale + 0.5;
    vec4 flyTo = (flyUv.x >= 0.0 && flyUv.x <= 1.0 && flyUv.y >= 0.0 && flyUv.y <= 1.0)
      ? vec4(texture(u_to, flyUv).rgb, 1.0) : vec4(0.0);
    outColor = overlayed(fromColour, flyTo);
    return;
  }

  if (u_kind == 6) {
    // FlyRotate
    float angle = (1.0 - u_progress) * 6.28318;
    float cosA = cos(angle);
    float sinA = sin(angle);
    vec2 centered = (v_uv - 0.5) / max(0.001, u_progress);
    vec2 rotUv = vec2(centered.x * cosA - centered.y * sinA, centered.x * sinA + centered.y * cosA) + 0.5;
    vec4 rotTo = (rotUv.x >= 0.0 && rotUv.x <= 1.0 && rotUv.y >= 0.0 && rotUv.y <= 1.0)
      ? vec4(texture(u_to, rotUv).rgb, 1.0) : vec4(0.0);
    outColor = overlayed(fromColour, rotTo);
    return;
  }

  if (u_kind == 7) {
    // Cube / CubeZoom
    float p = u_progress;
    if (v_uv.x < 1.0 - p) {
      vec2 cuvFrom = vec2(v_uv.x / max(0.001, 1.0 - p), v_uv.y);
      float shade = 1.0 - p * 0.4;
      outColor = vec4(texture(u_from, cuvFrom).rgb * shade, 1.0);
    } else {
      vec2 cuvTo = vec2((v_uv.x - (1.0 - p)) / max(0.001, p), v_uv.y);
      float shade = 0.6 + p * 0.4;
      outColor = vec4(texture(u_to, cuvTo).rgb * shade, 1.0);
    }
    return;
  }

  if (u_kind == 8) {
    // Vertical Wipe
    float reveal = 1.0 - smoothstep(u_progress - u_feather, u_progress + u_feather, v_uv.y);
    outColor = mix(vec4(fromColour.rgb, 1.0), vec4(toColour.rgb, 1.0), reveal);
    return;
  }

  if (u_kind == 9) {
    // Vertical Slide
    vec2 vDir = vec2(0.0, 1.0);
    vec2 toUv = v_uv + vDir * (1.0 - u_progress);
    vec2 fromUv = v_uv - vDir * u_progress;
    vec4 slidTo = (toUv.x >= 0.0 && toUv.x <= 1.0 && toUv.y >= 0.0 && toUv.y <= 1.0)
      ? vec4(texture(u_to, toUv).rgb, 1.0) : vec4(0.0);
    vec4 slidFrom = (fromUv.x >= 0.0 && fromUv.x <= 1.0 && fromUv.y >= 0.0 && fromUv.y <= 1.0)
      ? vec4(texture(u_from, fromUv).rgb, 1.0) : vec4(0.0);
    outColor = overlayed(slidFrom, slidTo);
    return;
  }

  if (u_kind == 10) {
    // Wipe Reverse
    float coord = 1.0 - v_uv.x;
    float reveal = 1.0 - smoothstep(u_progress - u_feather, u_progress + u_feather, coord);
    outColor = mix(vec4(fromColour.rgb, 1.0), vec4(toColour.rgb, 1.0), reveal);
    return;
  }

  if (u_kind == 11) {
    // Slide Reverse
    vec2 rDir = -u_dir;
    vec2 toUv = v_uv + rDir * (1.0 - u_progress);
    vec2 fromUv = v_uv - rDir * u_progress;
    vec4 slidTo = (toUv.x >= 0.0 && toUv.x <= 1.0 && toUv.y >= 0.0 && toUv.y <= 1.0)
      ? vec4(texture(u_to, toUv).rgb, 1.0) : vec4(0.0);
    vec4 slidFrom = (fromUv.x >= 0.0 && fromUv.x <= 1.0 && fromUv.y >= 0.0 && fromUv.y <= 1.0)
      ? vec4(texture(u_from, fromUv).rgb, 1.0) : vec4(0.0);
    outColor = overlayed(slidFrom, slidTo);
    return;
  }

  outColor = mix(fromColour, toColour, u_progress);
}`

export const SHADERS = {
  layerVertex: LAYER_VERTEX,
  layerFragment: LAYER_FRAGMENT,
  transitionVertex: TRANSITION_VERTEX,
  transitionFragment: TRANSITION_FRAGMENT
} as const
