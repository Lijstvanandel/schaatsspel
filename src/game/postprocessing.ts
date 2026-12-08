import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * 2004 PS2 / RenderWare Winter Atmosphere & Color Grading Pass:
 *  - Subtle cool-slate winter shadow grading & pale warm sun highlight balance
 *  - Upper-horizon atmospheric winter mist veil that gently softens distant rooflines
 *  - Gentle vignette framing without darkening gameplay readability
 */
const PS2WinterGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uMistColor: { value: new THREE.Color(0xcfd9dc) },
    uContrast: { value: 1.05 },
    uSaturation: { value: 0.93 },
    uVignette: { value: 0.16 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uMistColor;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle cool-winter shadow tint & pale golden winter highlight split-tone
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.94, 0.98, 1.03);
      vec3 highlightTint = vec3(1.03, 1.01, 0.96);
      col *= mix(shadowTint, highlightTint, smoothstep(0.25, 0.82, luma));

      // Controlled 2004 RenderWare contrast & natural winter desaturation
      col = (col - 0.5) * uContrast + 0.5;
      float g = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(g), col, uSaturation);

      // Gentle atmospheric mist veil near horizon band (y ~ 0.52..0.78)
      float horizonBand = exp(-pow((vUv.y - 0.62) / 0.22, 2.0));
      col = mix(col, uMistColor, horizonBand * 0.042);

      // Very light edge vignette preserving bright central canal readability
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 2.2;
      col *= clamp(vig, 0.82, 1.0);

      gl_FragColor = vec4(max(col, 0.0), tex.a);
    }
  `,
};

export interface WinterPostPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export function createWinterPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): WinterPostPipeline {
  const composer = new EffectComposer(renderer);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Controlled highlight bloom strictly for low winter sun, lanterns, and brightest ice glints
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
    0.26, // strength: subtle atmospheric glow without washing out snow
    0.45, // radius
    0.85, // threshold: only bright sun/lantern highlights bloom
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(PS2WinterGradeShader);
  composer.addPass(gradePass);

  // Standard Three.js r154+ final tone-mapping & sRGB output conversion pass
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  composer.setSize(width, height);

  return {
    composer,
    bloomPass,
    gradePass,
    resize: (w: number, h: number) => {
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    },
    dispose: () => {
      bloomPass.dispose();
      composer.dispose();
    },
  };
}
