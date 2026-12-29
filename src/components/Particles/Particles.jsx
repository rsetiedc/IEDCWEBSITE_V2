import { useEffect, useRef } from 'react';
import { Renderer, Camera, Geometry, Program, Mesh } from 'ogl';
import './Particles.css';

const defaultColors = ['#ffffff', '#ffffff', '#ffffff'];

const hexToRgb = (hex) => {
  hex = hex.replace(/^#/, '');
  if (hex.length === 3) {
    hex = hex.split('').map((c) => c + c).join('');
  }
  const int = parseInt(hex.slice(0, 6), 16);
  const r = ((int >> 16) & 255) / 255;
  const g = ((int >> 8) & 255) / 255;
  const b = (int & 255) / 255;
  return [r, g, b];
};

const vertex = /* glsl */ `
  attribute vec3 position;
  attribute vec4 random;
  attribute vec3 color;
  
  uniform mat4 modelMatrix;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform float uTime;
  uniform float uSpread;
  uniform float uBaseSize;
  uniform float uSizeRandomness;
  uniform float uTanFov;
  uniform float uAspect;
  uniform float uNear;
  uniform float uFar;
  uniform vec2 uMouse;
  uniform float uHoverFactor;
  
  varying vec4 vRandom;
  varying vec3 vColor;
  varying float vAlpha;
  
  void main() {
    vRandom = random;
    vColor = color;

    float t = uTime;

    // Galaxy layout in normalized screen space. Each particle's existing
    // random position is reused as seeds: ~60% form two slow spiral arms with
    // a dense core, ~15% spread as a diffuse halo, and the remaining ~25% fill
    // the whole frame evenly as far dust so there are no empty gaps. Particle
    // colours, sizes, shape and opacity are untouched.
    vec3 seed = position * 0.5 + 0.5;
    float radiusSeed = seed.x;
    float angleSeed = seed.y;
    float scatterSeed = seed.z;
    float kind = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);

    float armRadius = pow(radiusSeed, 1.35) * 1.12;
    float armAngle = step(0.5, angleSeed) * 3.14159265
                   + 2.35 * log(1.0 + armRadius * 3.6)
                   + (scatterSeed - 0.5) * 0.62;
    float haloRadius = sqrt(radiusSeed) * 1.36;
    float haloAngle = angleSeed * 6.2831853;

    vec2 galaxy;
    if (kind < 0.60) {
      // Spiral arms: slow rigid rotation keeps them coherent over time.
      float theta = armAngle + t * 0.5;
      galaxy = vec2(cos(theta), sin(theta)) * armRadius;
      // Tilted disc like a distant spiral galaxy.
      galaxy.y *= 0.80;
      float roll = -0.26;
      float cr = cos(roll);
      float sr = sin(roll);
      galaxy = vec2(galaxy.x * cr - galaxy.y * sr, galaxy.x * sr + galaxy.y * cr);
    } else if (kind < 0.75) {
      // Diffuse round halo around and beyond the spiral disc.
      float theta = haloAngle + t * 0.25;
      galaxy = vec2(cos(theta), sin(theta)) * haloRadius;
      galaxy.y *= 0.94;
    } else {
      // Uniform full-viewport far dust: guarantees even coverage out to the
      // corners so the space between spiral arms never reads as empty.
      galaxy = (vec2(radiusSeed, angleSeed) * 2.0 - 1.0) * 0.98;
    }

    // Gentle per-particle wander so the field still breathes as it turns.
    float phase = random.y * 6.2831853;
    galaxy += vec2(sin(t * 0.9 + phase), cos(t * 0.8 + phase)) * 0.005;
    galaxy *= uSpread / 8.0;

    // Same depth distribution as the previous field: mostly fine far dust
    // with a sparse few larger near dots for depth.
    float depthSeed = random.w;
    float wrappedDepth = uNear + pow(depthSeed, 0.65) * (uFar - uNear);
    float depthT = clamp((wrappedDepth - uNear) / (uFar - uNear), 0.0, 1.0);

    // Convert normalized galaxy coordinates into view space at that depth.
    float halfH = wrappedDepth * uTanFov;
    float halfW = halfH * uAspect;
    vec3 mvPos = vec3(galaxy.x * halfW, galaxy.y * halfH, -wrappedDepth);

    // Cursor + physical device tilt parallax, applied before projection so the
    // whole galaxy shifts smoothly with depth-layered weight.
    float nearWeight = mix(1.45, 0.70, depthT);
    mvPos.xy += uMouse * uHoverFactor * 0.065 * wrappedDepth * nearWeight;

    if (uSizeRandomness == 0.0) {
      gl_PointSize = uBaseSize;
    } else {
      gl_PointSize = (uBaseSize * (1.0 + uSizeRandomness * (random.x - 0.5))) / length(mvPos.xyz);
      // Safety cap: with uNear = 2.0 the natural max size stays well under
      // this, but it guards against any extreme near-field flash.
      gl_PointSize = min(gl_PointSize, 80.0);
    }

    // Larger dots are slightly transparent: the bigger the sprite, the more it
    // fades, so big particles sit softly in the background while small ones
    // stay crisp and opaque.
    vAlpha = clamp(1.0 - (gl_PointSize - 12.0) * 0.015, 0.35, 1.0);

    gl_Position = projectionMatrix * vec4(mvPos, 1.0);
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  
  uniform float uTime;
  uniform float uAlphaParticles;
  uniform float uOpacity;
  varying vec4 vRandom;
  varying vec3 vColor;
  varying float vAlpha;
  
  void main() {
    vec2 uv = gl_PointCoord.xy;
    float d = length(uv - vec2(0.5));

    // Lift the particle colour brightness while leaving alpha/opacity untouched.
    vec3 brightColor = clamp(vColor * 1.25 + 0.06, 0.0, 1.0);
    vec3 shimmer = 0.2 * (0.5 + 0.5 * sin(uv.yxx + uTime + vRandom.y * 6.28));
    vec3 finalColor = brightColor + shimmer;
    
    if(uAlphaParticles < 0.5) {
      if(d > 0.5) {
        discard;
      }
      // Transparent (large) dots fade smoothly to zero right at the discard
      // edge (no hard ring); fully opaque small dots keep their crisp edge.
      float soft = smoothstep(0.5, 0.4, d);
      float alpha = mix(vAlpha * soft, vAlpha, step(0.999, vAlpha));
      gl_FragColor = vec4(finalColor, alpha * uOpacity);
    } else {
      float circle = smoothstep(0.5, 0.4, d) * 0.8;
      gl_FragColor = vec4(finalColor, circle * uOpacity);
    }
  }
`;

export default function Particles({
  particleCount = 200,
  particleSpread = 10,
  speed = 0.1,
  particleColors,
  moveParticlesOnHover = false,
  particleHoverFactor = 1,
  alphaParticles = false,
  particleBaseSize = 100,
  sizeRandomness = 1,
  cameraDistance = 20,
  disableRotation = false,
  pixelRatio = 1,
  opacity = 1,
  className = ''
}) {
  const containerRef = useRef(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const tiltRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new Renderer({
      dpr: pixelRatio,
      depth: false,
      alpha: true
    });
    const gl = renderer.gl;
    container.appendChild(gl.canvas);
    gl.clearColor(0, 0, 0, 0);

    const camera = new Camera(gl, { fov: 15 });
    camera.position.set(0, 0, cameraDistance);

    let width = 0;
    let height = 0;
    // Declared here (before the first resize()) so the resize handler can
    // refresh the wrap aspect ratio once the program exists. Resizing only
    // updates the canvas/projection — particles are never recreated or reset.
    let program;

    const resize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      renderer.setSize(width, height);
      camera.perspective({ aspect: gl.canvas.width / gl.canvas.height });
      if (program) {
        program.uniforms.uAspect.value = gl.canvas.width / gl.canvas.height;
      }
    };
    window.addEventListener('resize', resize, false);
    resize();

    // Normalized pointer position (for depth parallax). Y is +1 at the top.
    const handleMouseMove = (e) => {
      const rect = container.getBoundingClientRect();
      mouseRef.current = {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: 1 - ((e.clientY - rect.top) / rect.height) * 2
      };
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    // Pointer left the page → drop the hover offset back to center. The drift
    // animation keeps running regardless; this only returns the cloud's anchor.
    const handleMouseLeave = () => {
      mouseRef.current = { x: 0, y: 0 };
    };
    window.addEventListener('mouseleave', handleMouseLeave);

    // Device-orientation parallax for phones/tablets (and laptops that expose a
    // motion sensor). The first reading calibrates the neutral hold pose, then
    // tilting maps to the same parallax input as the cursor.
    let baseBeta = null;
    let baseGamma = null;
    let orientationListening = false;

    const handleOrientation = (e) => {
      if (e.beta == null || e.gamma == null) return;
      if (baseBeta === null || baseGamma === null) {
        baseBeta = e.beta;
        baseGamma = e.gamma;
        return;
      }
      const tiltRange = 24; // degrees of tilt for full parallax
      const dx = e.gamma - baseGamma;
      let dy = e.beta - baseBeta;
      if (dy > 180) dy -= 360;
      if (dy < -180) dy += 360;
      tiltRef.current = {
        x: Math.max(-1, Math.min(1, dx / tiltRange)),
        y: Math.max(-1, Math.min(1, dy / tiltRange))
      };
    };

    const resetOrientationBase = () => {
      baseBeta = null;
      baseGamma = null;
      tiltRef.current = { x: 0, y: 0 };
    };

    const enableOrientation = () => {
      if (orientationListening) return;
      orientationListening = true;
      window.addEventListener('deviceorientation', handleOrientation, true);
    };

    const requestOrientation = () => {
      if (typeof window.DeviceOrientationEvent === 'undefined') return;
      if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        window.DeviceOrientationEvent.requestPermission()
          .then((state) => {
            if (state === 'granted') enableOrientation();
          })
          .catch(() => {});
      } else {
        enableOrientation();
      }
    };

    const onFirstGesture = () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchend', onFirstGesture);
      requestOrientation();
    };

    const needsOrientationPermission =
      typeof window.DeviceOrientationEvent !== 'undefined' &&
      typeof window.DeviceOrientationEvent.requestPermission === 'function';

    if (needsOrientationPermission) {
      // iOS 13+ requires a user gesture before sensor permission is requested.
      window.addEventListener('pointerdown', onFirstGesture, { passive: true });
      window.addEventListener('touchend', onFirstGesture, { passive: true });
    } else {
      requestOrientation();
    }
    window.addEventListener('orientationchange', resetOrientationBase);

    const count = particleCount;
    const positions = new Float32Array(count * 3);
    const randoms = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    const palette = particleColors && particleColors.length > 0 ? particleColors : defaultColors;

    for (let i = 0; i < count; i++) {
      // Uniform random seeds; the vertex shader maps them into the spiral
      // galaxy, halo and full-viewport dust layers.
      positions.set(
        [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1],
        i * 3
      );
      randoms.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      const col = hexToRgb(palette[Math.floor(Math.random() * palette.length)]);
      colors.set(col, i * 3);
    }

    const geometry = new Geometry(gl, {
      position: { size: 3, data: positions },
      random: { size: 4, data: randoms },
      color: { size: 3, data: colors }
    });

    program = new Program(gl, {
      vertex,
      fragment,
      uniforms: {
        uTime: { value: 0 },
        uSpread: { value: particleSpread },
        uBaseSize: { value: particleBaseSize * pixelRatio },
        uSizeRandomness: { value: sizeRandomness },
        uAlphaParticles: { value: alphaParticles ? 1 : 0 },
        uOpacity: { value: opacity },
        // Wrap parameters: keep every particle inside the view frustum. uNear is
        // deliberately raised well above the camera near plane: particles that
        // drift extremely close to the camera are what read as large, fast dots.
        uTanFov: { value: Math.tan((camera.fov * Math.PI) / 360) },
        uAspect: { value: gl.canvas.width / gl.canvas.height },
        uNear: { value: 2.0 },
        uFar: { value: 98 },
        uMouse: { value: [0, 0] },
        uHoverFactor: { value: particleHoverFactor }
      },
      transparent: true,
      depthTest: false
    });

    const particles = new Mesh(gl, { mode: gl.POINTS, geometry, program });
    const smoothMouse = { x: 0, y: 0 };

    let animationFrameId;
    let lastTime = performance.now();
    let elapsed = 0;

    const update = (t) => {
      animationFrameId = requestAnimationFrame(update);
      // Clamp delta so returning to a background tab doesn't teleport the field.
      const delta = Math.min(t - lastTime, 50);
      lastTime = t;
      elapsed += delta * speed;

      const dt = delta * 0.001;
      const time = elapsed * 0.001;
      program.uniforms.uTime.value = time;

      // Ease the cursor + device-tilt offset toward its target (depth-layered
      // in the shader) so the parallax glides smoothly as the pointer moves or
      // the device is physically rotated.
      const inputX = Math.max(-1, Math.min(1, mouseRef.current.x + tiltRef.current.x));
      const inputY = Math.max(-1, Math.min(1, mouseRef.current.y + tiltRef.current.y));
      const targetX = moveParticlesOnHover ? -inputX : 0;
      const targetY = moveParticlesOnHover ? -inputY : 0;
      const mouseEase = 1 - Math.exp(-dt * 4.0);
      smoothMouse.x += (targetX - smoothMouse.x) * mouseEase;
      smoothMouse.y += (targetY - smoothMouse.y) * mouseEase;
      const mouseUniform = program.uniforms.uMouse.value;
      mouseUniform[0] = smoothMouse.x;
      mouseUniform[1] = smoothMouse.y;

      if (!disableRotation) {
        particles.rotation.x = Math.sin(time * 0.55) * 0.10;
        particles.rotation.y = Math.cos(time * 0.42) * 0.14;
        particles.rotation.z += dt * 0.055 * speed;
      }

      renderer.render({ scene: particles, camera });
    };

    animationFrameId = requestAnimationFrame(update);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('touchend', onFirstGesture);
      window.removeEventListener('orientationchange', resetOrientationBase);
      if (orientationListening) {
        window.removeEventListener('deviceorientation', handleOrientation, true);
      }
      cancelAnimationFrame(animationFrameId);
      if (container.contains(gl.canvas)) {
        container.removeChild(gl.canvas);
      }
    };
  }, [
    particleCount,
    particleSpread,
    speed,
    moveParticlesOnHover,
    particleHoverFactor,
    alphaParticles,
    particleBaseSize,
    sizeRandomness,
    cameraDistance,
    disableRotation,
    pixelRatio,
    opacity
  ]);

  return <div ref={containerRef} className={`particles-container ${className}`} />;
}