// ClauseLens — 3D 6波段光学色散玻璃棱镜首屏模块（Three.js r169）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const MODEL_URL = 'https://motionsites.org/assets/prompt-media/fa96096e78c8153a70d2.glb';

export function initPrismHero({ heroEl, canvas, loaderEl, fallbackEl }) {
  if (!heroEl || !canvas) {
    return { spin: () => {}, setHeadline: () => {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    if (loaderEl) loaderEl.classList.add('done');
    if (fallbackEl) fallbackEl.hidden = false;
    return { spin: () => {}, setHeadline: () => {} };
  }

  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  let headlineLines = ['See', 'Every', 'Clause'];

  // 离屏 2D 标题画布 -> CanvasTexture
  const textCanvas = document.createElement('canvas');
  const textCtx = textCanvas.getContext('2d');
  const headlineTex = new THREE.CanvasTexture(textCanvas);
  headlineTex.colorSpace = THREE.SRGBColorSpace;
  headlineTex.minFilter = THREE.LinearFilter;
  headlineTex.magFilter = THREE.LinearFilter;
  headlineTex.generateMipmaps = false;

  function drawHeadline(W, H, dpr) {
    const bw = Math.max(1, Math.round(W * dpr));
    const bh = Math.max(1, Math.round(H * dpr));
    if (textCanvas.width !== bw || textCanvas.height !== bh) {
      textCanvas.width = bw;
      textCanvas.height = bh;
    }

    textCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    textCtx.fillStyle = '#000000';
    textCtx.fillRect(0, 0, W, H);

    const mobile = W < 768 || W / H < 1;
    let fs = Math.min(H * 0.21, W * (mobile ? 0.21 : 0.118));
    textCtx.font = `800 ${fs}px Poppins, "Noto Sans SC", sans-serif`;

    const maxAllowedW = W * (mobile ? 0.9 : 0.5);
    let widest = 0;
    for (const line of headlineLines) {
      const m = textCtx.measureText(line).width;
      if (m > widest) widest = m;
    }
    if (widest > maxAllowedW && widest > 0) {
      fs *= maxAllowedW / widest;
      textCtx.font = `800 ${fs}px Poppins, "Noto Sans SC", sans-serif`;
    }

    textCtx.fillStyle = '#e9e9e9';
    textCtx.textAlign = 'center';
    textCtx.textBaseline = 'alphabetic';

    const cx = W * (mobile ? 0.5 : 0.505);
    const cy = H * (mobile ? 0.45 : 0.468);
    const gap = fs * 1.07;
    const cap = fs * 0.7;

    for (let i = 0; i < headlineLines.length; i++) {
      const y = cy + cap * 0.5 + (i - 1) * gap;
      textCtx.fillText(headlineLines[i], cx, y);
    }

    headlineTex.needsUpdate = true;
  }

  // 背景全屏四边形场景
  const bgScene = new THREE.Scene();
  const bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: headlineTex } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(uTex, vUv);
#include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false
  });
  const bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
  bgQuad.frustumCulled = false;
  bgScene.add(bgQuad);

  // 主 3D 场景图
  const scene = new THREE.Scene();
  const pivot = new THREE.Group();
  const spinner = new THREE.Group();
  spinner.rotation.set(-0.42, 0.62, 0.18);
  pivot.add(spinner);
  scene.add(pivot);

  const rtOpts = {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false
  };
  const rtBack = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  const rtFront = new THREE.WebGLRenderTarget(1, 1, rtOpts);

  const glassVertexShader = `
    varying vec3 vNormal;
    varying vec3 vEye;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vec4 mvPos = viewMatrix * worldPos;
      gl_Position = projectionMatrix * mvPos;
      vNormal = normalize(normalMatrix * normal);
      vEye = normalize(mvPos.xyz);
    }
  `;

  const glassFragmentShader = `
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uIorR;
    uniform float uIorY;
    uniform float uIorG;
    uniform float uIorC;
    uniform float uIorB;
    uniform float uIorP;
    uniform float uRefractPower;
    uniform float uChromatic;
    uniform float uSaturation;
    uniform float uShininess;
    uniform float uDiffuseness;
    uniform float uFresnelPower;
    uniform vec3 uLight;
    uniform float uBackside;

    varying vec3 vNormal;
    varying vec3 vEye;

    vec3 sat(vec3 rgb, float adjustment) {
      const vec3 W = vec3(0.2125, 0.7154, 0.0721);
      vec3 intensity = vec3(dot(rgb, W));
      return mix(intensity, rgb, adjustment);
    }

    float specularLight(vec3 light, float shininess, float diffuseness, vec3 n, vec3 eye) {
      vec3 lightVec = normalize(-light);
      vec3 viewVec = -eye;
      vec3 halfVec = normalize(lightVec + viewVec);
      return pow(max(dot(n, halfVec), 0.0), shininess) + max(0.0, dot(n, lightVec)) * diffuseness;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uResolution;
      vec3 n = normalize(vNormal);
      if (uBackside > 0.5) n = -n;
      vec3 eye = normalize(vEye);

      const int LOOP = 16;
      vec3 color = vec3(0.0);

      for (int i = 0; i < LOOP; i++) {
        float slide = (float(i) / float(LOOP)) * 0.045;

        vec3 refrR = refract(eye, n, 1.0 / uIorR);
        vec3 refrY = refract(eye, n, 1.0 / uIorY);
        vec3 refrG = refract(eye, n, 1.0 / uIorG);
        vec3 refrC = refract(eye, n, 1.0 / uIorC);
        vec3 refrB = refract(eye, n, 1.0 / uIorB);
        vec3 refrP = refract(eye, n, 1.0 / uIorP);

        vec4 tR = texture2D(uTexture, uv + refrR.xy * (uRefractPower + slide * 1.0) * uChromatic);
        vec4 tY = texture2D(uTexture, uv + refrY.xy * (uRefractPower + slide * 1.0) * uChromatic);
        vec4 tG = texture2D(uTexture, uv + refrG.xy * (uRefractPower + slide * 2.0) * uChromatic);
        vec4 tC = texture2D(uTexture, uv + refrC.xy * (uRefractPower + slide * 2.5) * uChromatic);
        vec4 tB = texture2D(uTexture, uv + refrB.xy * (uRefractPower + slide * 3.0) * uChromatic);
        vec4 tP = texture2D(uTexture, uv + refrP.xy * (uRefractPower + slide * 1.0) * uChromatic);

        float r = tR.x * 0.5;
        float y = (tY.x * 2.0 + tY.y * 2.0 - tY.z) / 6.0;
        float g = tG.y * 0.5;
        float c = (tC.y * 2.0 + tC.z * 2.0 - tC.x) / 6.0;
        float b = tB.z * 0.5;
        float p = (tP.z * 2.0 + tP.x * 2.0 - tP.y) / 6.0;

        float R = r + (2.0 * p + 2.0 * y - c) / 3.0;
        float G = g + (2.0 * y + 2.0 * c - p) / 3.0;
        float B = b + (2.0 * c + 2.0 * p - y) / 3.0;

        color += vec3(R, G, B);
      }

      color /= float(LOOP);
      color = sat(color, uSaturation);

      float spec = specularLight(uLight, uShininess, uDiffuseness, n, eye)
        + 0.6 * specularLight(vec3(1.0, 1.0, -1.0), uShininess * 0.6, uDiffuseness * 0.5, n, eye);
      color += spec * (uBackside > 0.5 ? 0.35 : 1.0);

      float f = pow(max(0.0, 1.0 + dot(eye, n)), uFresnelPower);
      color = mix(color, vec3(1.0), f * (uBackside > 0.5 ? 0.25 : 0.55));
      color += vec3(0.004, 0.005, 0.007);

      gl_FragColor = vec4(color, 1.0);
#include <colorspace_fragment>
    }
  `;

  const resolutionVec = new THREE.Vector2(1, 1);

  function createGlassMaterial({ texture, refractPower, backside, side }) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTexture: { value: texture },
        uResolution: { value: resolutionVec },
        uIorR: { value: 1.15 },
        uIorY: { value: 1.16 },
        uIorG: { value: 1.18 },
        uIorC: { value: 1.22 },
        uIorB: { value: 1.22 },
        uIorP: { value: 1.22 },
        uRefractPower: { value: refractPower },
        uChromatic: { value: 0.5 },
        uSaturation: { value: 1.08 },
        uShininess: { value: 90.0 },
        uDiffuseness: { value: 0.02 },
        uFresnelPower: { value: 5.0 },
        uLight: { value: new THREE.Vector3(-1, 1, 1) },
        uBackside: { value: backside }
      },
      vertexShader: glassVertexShader,
      fragmentShader: glassFragmentShader,
      side
    });
  }

  const backMat = createGlassMaterial({
    texture: rtBack.texture,
    refractPower: 0.22,
    backside: 1.0,
    side: THREE.BackSide
  });

  const frontMat = createGlassMaterial({
    texture: rtFront.texture,
    refractPower: 0.30,
    backside: 0.0,
    side: THREE.FrontSide
  });

  let cubeMesh = null;

  function normalizeAndAttach(rawGeo) {
    rawGeo.computeBoundingBox();
    const box = rawGeo.boundingBox;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    rawGeo.translate(-center.x, -center.y, -center.z);
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    rawGeo.scale(1 / maxDim, 1 / maxDim, 1 / maxDim);

    cubeMesh = new THREE.Mesh(rawGeo, frontMat);
    spinner.add(cubeMesh);
    if (loaderEl) loaderEl.classList.add('done');
  }

  function useFallbackGeometry() {
    normalizeAndAttach(new RoundedBoxGeometry(1, 1, 1, 8, 0.12));
  }

  const gltfLoader = new GLTFLoader();
  gltfLoader.load(
    MODEL_URL,
    (gltf) => {
      try {
        gltf.scene.updateMatrixWorld(true);
        const parts = [];
        gltf.scene.traverse((child) => {
          if (!child.isMesh || !child.geometry) return;
          let g = child.geometry.clone();
          g.deleteAttribute('uv');
          g.deleteAttribute('color');
          g.deleteAttribute('tangent');
          for (const key of Object.keys(g.attributes)) {
            if (key !== 'position') g.deleteAttribute(key);
          }
          g = mergeVertices(g, 1e-4);
          g.computeVertexNormals();
          g.applyMatrix4(child.matrixWorld);
          parts.push(g);
        });
        if (!parts.length) {
          useFallbackGeometry();
          return;
        }
        const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
        if (!merged) {
          useFallbackGeometry();
          return;
        }
        normalizeAndAttach(merged);
      } catch {
        useFallbackGeometry();
      }
    },
    undefined,
    () => {
      useFallbackGeometry();
    }
  );

  function layout() {
    const rect = heroEl.getBoundingClientRect();
    const W = Math.max(1, Math.round(rect.width));
    const H = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);

    camera.aspect = W / H;
    camera.updateProjectionMatrix();

    renderer.getDrawingBufferSize(resolutionVec);
    const bufW = Math.max(1, Math.round(resolutionVec.x));
    const bufH = Math.max(1, Math.round(resolutionVec.y));
    rtBack.setSize(bufW, bufH);
    rtFront.setSize(bufW, bufH);

    drawHeadline(W, H, dpr);

    const mobile = W < 768 || W / H < 1;
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 10;
    const visW = visH * camera.aspect;

    const sx = mobile ? 0.5 : 0.517;
    const sy = mobile ? 0.45 : 0.488;
    pivot.position.set((sx - 0.5) * visW, (0.5 - sy) * visH, 0);

    const px = Math.min(H * 0.44, W * (mobile ? 0.45 : 0.29));
    const s = (px / H) * visH;
    pivot.scale.set(s, s, s);
  }

  const AXIS_Y = new THREE.Vector3(0, 1, 0);
  const AXIS_X = new THREE.Vector3(1, 0, 0);
  const qY = new THREE.Quaternion();
  const qX = new THREE.Quaternion();

  function applyWorldRotation(rotY, rotX) {
    if (rotY !== 0) {
      qY.setFromAxisAngle(AXIS_Y, rotY);
      spinner.quaternion.premultiply(qY);
    }
    if (rotX !== 0) {
      qX.setFromAxisAngle(AXIS_X, rotX);
      spinner.quaternion.premultiply(qX);
    }
    spinner.quaternion.normalize();
  }

  let dragging = false;
  let activePointerId = null;
  let prevClientX = 0;
  let prevClientY = 0;
  let prevMoveTime = 0;
  let velX = 0;
  let velY = 0;
  let spinRemaining = 0;
  let lastReleaseSec = -10;

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    activePointerId = e.pointerId;
    prevClientX = e.clientX;
    prevClientY = e.clientY;
    prevMoveTime = performance.now();
    velX = 0;
    velY = 0;
    spinRemaining = 0;
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const now = performance.now();
    const dx = (e.clientX - prevClientX) * 0.008;
    const dy = (e.clientY - prevClientY) * 0.008;
    prevClientX = e.clientX;
    prevClientY = e.clientY;

    applyWorldRotation(dx, dy);

    const dtMs = Math.max(4, now - prevMoveTime);
    prevMoveTime = now;
    const frameNorm = 16.67 / dtMs;
    velX = dx * frameNorm;
    velY = dy * frameNorm;
  });

  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    canvas.classList.remove('dragging');
    lastReleaseSec = performance.now() / 1000;
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', layout);
  if (document.fonts && document.fonts.addEventListener) {
    document.fonts.addEventListener('loadingdone', layout);
  }

  let isHeroVisible = true;
  let rafId = null;
  let lastFrameMs = performance.now();

  function renderFrame(nowMs) {
    if (!isHeroVisible) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(renderFrame);
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const frameScale = dt * 60;

    if (!dragging) {
      if (Math.abs(spinRemaining) >= 0.0005) {
        const step = spinRemaining * Math.min(1, 0.09 * frameScale);
        applyWorldRotation(step, 0);
        spinRemaining -= step;
        if (Math.abs(spinRemaining) < 0.0005) {
          applyWorldRotation(spinRemaining, 0);
          spinRemaining = 0;
        }
      } else {
        if (Math.abs(velX) > 1e-6 || Math.abs(velY) > 1e-6) {
          applyWorldRotation(velX * frameScale, velY * frameScale);
          const damp = Math.pow(0.94, frameScale);
          velX *= damp;
          velY *= damp;
        }
        const sinceRelease = nowMs / 1000 - lastReleaseSec;
        if (sinceRelease > 0.6) {
          const idleBlend = Math.min(1, (sinceRelease - 0.6) / 1.0);
          applyWorldRotation(0.0035 * frameScale * idleBlend, 0.0012 * frameScale * idleBlend);
        }
      }
    }

    renderer.setRenderTarget(rtBack);
    renderer.autoClear = true;
    renderer.render(bgScene, bgCamera);

    renderer.setRenderTarget(rtFront);
    renderer.autoClear = true;
    renderer.render(bgScene, bgCamera);
    if (cubeMesh) {
      renderer.autoClear = false;
      cubeMesh.material = backMat;
      renderer.render(scene, camera);
    }

    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    renderer.render(bgScene, bgCamera);
    if (cubeMesh) {
      renderer.autoClear = false;
      renderer.clearDepth();
      cubeMesh.material = frontMat;
      renderer.render(scene, camera);
    }
    renderer.autoClear = true;
  }

  function startLoop() {
    if (rafId !== null) return;
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        isHeroVisible = visible;
        if (visible) startLoop();
      },
      { threshold: 0.02 }
    );
    observer.observe(heroEl);
  }

  const fontWait = document.fonts
    ? Promise.race([
        Promise.all([document.fonts.load('800 100px Poppins'), document.fonts.ready]),
        new Promise((resolve) => setTimeout(resolve, 2500))
      ])
    : Promise.resolve();

  fontWait.then(() => {
    layout();
    startLoop();
  });

  return {
    spin(deltaRad) {
      velX = 0;
      velY = 0;
      spinRemaining += deltaRad;
    },
    setHeadline(lines) {
      if (Array.isArray(lines) && lines.length === 3) {
        headlineLines = lines;
        layout();
      }
    }
  };
}
