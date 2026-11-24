/** Day/night lighting, procedural sky dome, fog and time hooks. */
import * as THREE from 'three';
import type { WorldOptions } from './types';

export interface Lighting {
  object: THREE.Group;
  setTimeOfDay(hour: number): void;
  getTimeOfDay(): number;
  setDayCycleSeconds(seconds: number): void;
  update(dt: number): void;
  dispose(): void;
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldPosition;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPosition = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 bottomColor;
  uniform float exponent;
  varying vec3 vWorldPosition;
  void main() {
    float h = normalize(vWorldPosition).y;
    float t = pow(max(h, 0.0), exponent);
    gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
  }
`;

export function createLighting(
  scene: THREE.Scene,
  options: Required<Pick<WorldOptions, 'dayCycleSeconds' | 'initialTimeOfDay' | 'shadows' | 'shadowMapSize' | 'fog'>>,
  terrainSize: number,
): Lighting {
  const group = new THREE.Group();
  group.name = 'world-lighting';
  let hour = ((options.initialTimeOfDay % 24) + 24) % 24;
  let dayCycleSeconds = Math.max(0, options.dayCycleSeconds);
  const previousBackground = scene.background;
  const previousFog = scene.fog;
  const skyColor = new THREE.Color(0x8fc4e8);
  const horizonColor = new THREE.Color(0xe4d4b6);
  const fogColor = new THREE.Color(0xbfd4e0);
  scene.background = skyColor;
  if (options.fog) scene.fog = new THREE.Fog(fogColor, 65, terrainSize * 0.82);

  const skyGeometry = new THREE.SphereGeometry(terrainSize * 0.95, 24, 16);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      topColor: { value: skyColor.clone() },
      bottomColor: { value: horizonColor.clone() },
      exponent: { value: 0.65 },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.name = 'sky-dome';
  sky.frustumCulled = false;
  group.add(sky);

  const hemisphere = new THREE.HemisphereLight(0xbcd8ef, 0x6b5a3d, 0.7);
  hemisphere.name = 'hemisphere-light';
  group.add(hemisphere);

  const sun = new THREE.DirectionalLight(0xfff0d2, 2);
  sun.name = 'sun';
  sun.castShadow = options.shadows;
  if (options.shadows) {
    sun.shadow.mapSize.set(options.shadowMapSize, options.shadowMapSize);
    sun.shadow.camera.left = -80;
    sun.shadow.camera.right = 80;
    sun.shadow.camera.top = 80;
    sun.shadow.camera.bottom = -80;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.025;
  }
  group.add(sun, sun.target);

  const moon = new THREE.DirectionalLight(0x9fb6e8, 0.1);
  moon.name = 'moon';
  moon.castShadow = false;
  group.add(moon, moon.target);

  const daySky = new THREE.Color(0x8fc4e8);
  const nightSky = new THREE.Color(0x14203a);
  const dayHorizon = new THREE.Color(0xe8d8b6);
  const nightHorizon = new THREE.Color(0x27304a);
  const dayFog = new THREE.Color(0xc4d8e4);
  const nightFog = new THREE.Color(0x1b2740);
  const warmSun = new THREE.Color(0xffb56b);
  const whiteSun = new THREE.Color(0xfff4dc);

  function setTimeOfDay(value: number): void {
    hour = ((value % 24) + 24) % 24;
    const angle = ((hour - 6) / 12) * Math.PI;
    const elevation = Math.sin(angle);
    const daylight = Math.max(0, elevation);
    const twilight = Math.max(0, 1 - Math.abs(elevation) * 3);

    sun.position.set(Math.cos(angle) * 90, Math.max(2, elevation * 100), 35);
    sun.intensity = 0.08 + daylight * 2.25;
    sun.color.copy(warmSun).lerp(whiteSun, Math.min(1, daylight * 1.6));
    sun.target.position.set(0, 0, 0);
    sun.target.updateMatrixWorld();

    moon.position.set(-Math.cos(angle) * 90, Math.max(5, -elevation * 90), -35);
    moon.intensity = 0.04 + Math.max(0, -elevation) * 0.38;
    moon.target.position.set(0, 0, 0);
    moon.target.updateMatrixWorld();

    hemisphere.intensity = 0.18 + daylight * 0.65;
    hemisphere.color.copy(nightSky).lerp(daySky, daylight);
    hemisphere.groundColor.copy(nightFog).lerp(dayFog, daylight);

    skyColor.copy(nightSky).lerp(daySky, daylight).lerp(new THREE.Color(0xf0a968), twilight * 0.3);
    horizonColor.copy(nightHorizon).lerp(dayHorizon, daylight).lerp(new THREE.Color(0xf2b174), twilight * 0.35);
    fogColor.copy(nightFog).lerp(dayFog, daylight);
    skyMaterial.uniforms.topColor.value.copy(skyColor);
    skyMaterial.uniforms.bottomColor.value.copy(horizonColor);
  }

  setTimeOfDay(hour);

  return {
    object: group,
    setTimeOfDay,
    getTimeOfDay: () => hour,
    setDayCycleSeconds(seconds) {
      dayCycleSeconds = Math.max(0, seconds);
    },
    update(dt) {
      if (dayCycleSeconds <= 0 || dt <= 0) return;
      hour = (hour + (dt / dayCycleSeconds) * 24) % 24;
      setTimeOfDay(hour);
    },
    dispose() {
      group.removeFromParent();
      skyGeometry.dispose();
      skyMaterial.dispose();
      if (scene.background === skyColor) scene.background = previousBackground;
      if (scene.fog && scene.fog.color === fogColor) scene.fog = previousFog;
    },
  };
}
