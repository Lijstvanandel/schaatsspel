import * as THREE from 'three';

export interface PS2MaterialOptions {
  color?: number;
  map?: THREE.Texture;
  bumpMap?: THREE.Texture;
  bumpScale?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
  flatShading?: boolean;
  /** Clip-space PS2 vertex quantization strength (0 = off, 1 = full 640x448 PS2 snap) */
  snapStrength?: number;
  /** Enable subtle low-angle winter sun glint across scratched ice without modern PBR gloss */
  iceGlint?: boolean;
  /** Subtle ordered 4x4 PS2 dithering strength */
  ditherStrength?: number;
}

const DEFAULT_SNAP_RES = new THREE.Vector2(640, 448);
// Aligned with directional low-angle winter sun in scene.ts (32, 13.5, -52)
const SUN_DIR_WORLD = new THREE.Vector3(32, 13.5, -52).normalize();

/**
 * Creates a clean 2004 PS2 / RenderWare-inspired Three.js material based on MeshLambertMaterial
 * (directional vertex/fragment Lambert lighting + optional subtle bumpMap surface relief;
 * no modern glossy PBR clearcoat and no cartoon cel-shading).
 *
 * Injects custom GLSL via onBeforeCompile:
 *  - Subtle 640x448 PS2 clip-space vertex quantization
 *  - Directional low-angle winter sun ice glint modulated by scratched ice luminance (pre-fog)
 *  - Subtle 4x4 Bayer ordered dithering for smooth winter shadow & fog gradients
 */
export function createPS2Material(options: PS2MaterialOptions = {}): THREE.MeshLambertMaterial {
  const {
    color = 0xffffff,
    map,
    bumpMap,
    bumpScale = 0.025,
    emissive,
    emissiveIntensity,
    transparent = false,
    opacity = 1,
    side = THREE.FrontSide,
    depthWrite = true,
    flatShading = false,
    snapStrength = 0.38,
    iceGlint = false,
    ditherStrength = 0.14,
  } = options;

  const params: THREE.MeshLambertMaterialParameters = {
    color: map ? 0xffffff : color,
    transparent,
    opacity,
    side,
    depthWrite,
    flatShading,
  };
  if (map) params.map = map;
  if (bumpMap) {
    params.bumpMap = bumpMap;
    params.bumpScale = bumpScale;
  }
  if (emissive !== undefined) params.emissive = emissive;
  if (emissiveIntensity !== undefined) params.emissiveIntensity = emissiveIntensity;

  const mat = new THREE.MeshLambertMaterial(params);

  const cacheKey = `ps2_rw2_${snapStrength > 0 ? 1 : 0}_${iceGlint ? 1 : 0}_${ditherStrength > 0 ? 1 : 0}_${bumpMap ? 1 : 0}`;
  mat.customProgramCacheKey = () => cacheKey;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPs2SnapRes = { value: DEFAULT_SNAP_RES };
    shader.uniforms.uPs2SnapStrength = { value: snapStrength };
    shader.uniforms.uPs2Dither = { value: ditherStrength };
    shader.uniforms.uPs2SunDir = { value: SUN_DIR_WORLD };
    shader.uniforms.uPs2IceGlint = { value: iceGlint ? 1.0 : 0.0 };

    // 1. Vertex Shader: subtle PS2 640x448 vertex quantization + world position for directional ice glint
    shader.vertexShader =
      `uniform vec2 uPs2SnapRes;
uniform float uPs2SnapStrength;
varying vec3 vPs2WorldPos;
` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        mvPosition = batchingMatrix * mvPosition;
      #endif
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 ps2WorldPos = modelMatrix * mvPosition;
      vPs2WorldPos = ps2WorldPos.xyz;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
      if (uPs2SnapStrength > 0.001 && gl_Position.w > 0.25) {
        vec2 ndc = gl_Position.xy / gl_Position.w;
        vec2 snapped = floor(ndc * uPs2SnapRes + 0.5) / uPs2SnapRes;
        gl_Position.xy = mix(ndc, snapped, uPs2SnapStrength) * gl_Position.w;
      }
      `,
    );

    // 2. Fragment Shader: low-angle winter sun ice glint (pre-fog) + subtle 4x4 Bayer dithering (post-fog)
    shader.fragmentShader =
      `uniform float uPs2Dither;
uniform vec3 uPs2SunDir;
uniform float uPs2IceGlint;
varying vec3 vPs2WorldPos;

float ps2Bayer4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  int x = int(c.x);
  int y = int(c.y);
  int idx = x + y * 4;
  float m = 0.0;
  if (idx == 0) m = 0.0;
  else if (idx == 1) m = 8.0;
  else if (idx == 2) m = 2.0;
  else if (idx == 3) m = 10.0;
  else if (idx == 4) m = 12.0;
  else if (idx == 5) m = 4.0;
  else if (idx == 6) m = 14.0;
  else if (idx == 7) m = 6.0;
  else if (idx == 8) m = 3.0;
  else if (idx == 9) m = 11.0;
  else if (idx == 10) m = 1.0;
  else if (idx == 11) m = 9.0;
  else if (idx == 12) m = 15.0;
  else if (idx == 13) m = 7.0;
  else if (idx == 14) m = 13.0;
  else m = 5.0;
  return (m / 16.0) - 0.5;
}
` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `
      if (uPs2IceGlint > 0.5) {
        vec3 viewDir = normalize(cameraPosition - vPs2WorldPos);
        vec3 halfVec = normalize(uPs2SunDir + viewDir);
        float ndh = max(0.0, halfVec.y);
        // Modulate low-angle winter sunlight glint by smooth dark ice vs bright frosted scratches
        float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float smoothMask = clamp(1.18 - luma * 1.05, 0.18, 0.86);
        float glint = pow(ndh, 16.0) * smoothMask * 0.42;
        gl_FragColor.rgb += vec3(1.0, 0.96, 0.87) * glint;
      }
      #include <fog_fragment>
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      if (uPs2Dither > 0.001) {
        float b = ps2Bayer4(gl_FragCoord.xy);
        gl_FragColor.rgb = floor(gl_FragColor.rgb * 56.0 + b * uPs2Dither + 0.5) / 56.0;
      }
      #include <dithering_fragment>
      `,
    );
  };

  return mat;
}
