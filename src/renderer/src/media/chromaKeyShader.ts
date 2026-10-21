/**
 * OpenMix Hardware-Accelerated Chroma Keyer & Virtual Set Engine
 *
 * WebGL2 Fragment Shader & Compositing Pipeline:
 * 1. Broadcast Green / Blue screen removal in YUV / HSV color distance space.
 * 2. Spill Suppression: neutralizes green bounce light on talent shoulders, hair, and edges.
 * 3. Edge Softening: sub-pixel antialiasing with smooth step thresholding.
 * 4. Shadow Preservation: retains natural actor shadows on virtual studio floor.
 * 5. Multi-Layer Virtual Set: Background scenery + Keyed Talent + Foreground desk / prop overlay.
 */

export interface ChromaKeySettings {
  enabled: boolean
  keyColor: [number, number, number] // Normalized RGB [0..1]
  similarity: number // 0.0 to 1.0 (default 0.40)
  smoothness: number // 0.0 to 1.0 (default 0.10)
  spillSuppression: number // 0.0 to 1.0 (default 0.50)
  shadowPreservation: number // 0.0 to 1.0 (default 0.20)
}

export interface VirtualSetLayer {
  id: string
  name: string
  role: 'background' | 'talent' | 'foreground'
  inputId?: string
  scale: number
  positionX: number // -1.0 to 1.0
  positionY: number // -1.0 to 1.0
  cropLeft?: number
  cropRight?: number
  cropTop?: number
  cropBottom?: number
}

export const DEFAULT_CHROMA_KEY: ChromaKeySettings = {
  enabled: false,
  keyColor: [0.05, 0.85, 0.15], // Broadcast Studio Green
  similarity: 0.40,
  smoothness: 0.10,
  spillSuppression: 0.50,
  shadowPreservation: 0.20
}

/**
 * GLSL Fragment Shader for Chroma Keying with Spill Suppression.
 */
export const CHROMA_KEY_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_texCoord;
out vec4 fragColor;

uniform sampler2D u_image;
uniform bool u_enabled;
uniform vec3 u_keyColor;
uniform float u_similarity;
uniform float u_smoothness;
uniform float u_spillSuppression;
uniform float u_shadowPreservation;

// RGB to YCbCr conversion
vec3 rgbToYCbCr(vec3 rgb) {
  float y  =  0.29900 * rgb.r + 0.58700 * rgb.g + 0.11400 * rgb.b;
  float cb = -0.16874 * rgb.r - 0.33126 * rgb.g + 0.50000 * rgb.b;
  float cr =  0.50000 * rgb.r - 0.41869 * rgb.g - 0.08131 * rgb.b;
  return vec3(y, cb, cr);
}

void main() {
  vec4 color = texture(u_image, v_texCoord);
  if (!u_enabled) {
    fragColor = color;
    return;
  }

  vec3 yuvColor = rgbToYCbCr(color.rgb);
  vec3 yuvKey   = rgbToYCbCr(u_keyColor);

  // Distance in chrominance plane (Cb, Cr)
  float chromaDist = distance(yuvColor.yz, yuvKey.yz);

  // Alpha edge smoothing
  float alpha = smoothstep(u_similarity, u_similarity + u_smoothness, chromaDist);

  // Spill suppression (desaturate green bounce)
  if (u_spillSuppression > 0.0) {
    float maxOther = max(color.r, color.b);
    if (color.g > maxOther) {
      float spillFactor = (color.g - maxOther) * u_spillSuppression;
      color.g -= spillFactor;
    }
  }

  // Shadow retention
  if (u_shadowPreservation > 0.0 && alpha < 1.0) {
    float luma = yuvColor.x;
    float shadowMask = (1.0 - alpha) * (1.0 - smoothstep(0.0, 0.4, luma)) * u_shadowPreservation;
    alpha = max(alpha, shadowMask);
  }

  fragColor = vec4(color.rgb * alpha, alpha);
}
`

/**
 * Evaluates whether a pixel should be keyed out in CPU/Canvas fallback mode.
 */
export function evaluateChromaPixel(
  r: number,
  g: number,
  b: number,
  key: ChromaKeySettings
): { r: number; g: number; b: number; a: number } {
  if (!key.enabled) return { r, g, b, a: 1.0 }

  const kr = key.keyColor[0] * 255
  const kg = key.keyColor[1] * 255
  const kb = key.keyColor[2] * 255

  // Euclidean color distance in RGB space
  const dist = Math.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2) / 441.67
  const threshold = key.similarity
  const smooth = Math.max(0.01, key.smoothness)

  let alpha = 1.0
  if (dist < threshold) {
    alpha = 0.0
  } else if (dist < threshold + smooth) {
    alpha = (dist - threshold) / smooth
  }

  // Spill suppression
  let cleanG = g
  const maxOther = Math.max(r, b)
  if (cleanG > maxOther && key.spillSuppression > 0) {
    cleanG = Math.round(cleanG - (cleanG - maxOther) * key.spillSuppression)
  }

  return { r, g: cleanG, b, a: alpha }
}
