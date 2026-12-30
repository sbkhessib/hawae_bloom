/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */
/* eslint-disable react-hooks/immutability -- three.js objects and uniforms are animated by mutation inside useFrame, the react-three-fiber pattern. */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  AlwaysStencilFunc,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CustomBlending,
  CylinderGeometry,
  DataTexture,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RepeatWrapping,
  ReplaceStencilOp,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  SrcColorFactor,
  Vector3,
  ZeroFactor,
  type Group,
} from "three";
import { createRng } from "@/shared/random";
import { GRID_SIZE } from "@/shared/garden/engine";
import type { Ambience } from "./garden-ambience";
import { cluster, Builder, darken, lighten, PALETTE, trunk, WIND } from "./garden-kit";
import {
  landGeometry,
  mistGeometry,
  noise,
  smooth,
  toCell,
  WATER_LEVEL,
  waterGeometry,
  WATERFALL,
  type Land,
} from "./garden-land";
import type { QualityProfile } from "./garden-quality";
import { CAST, shadeAt, tint, type Shade } from "./garden-shadows";

/**
 * Everything around her objects: ground, water, grass, trees, hills, sky.
 * Nothing here can be selected or owned. Few draw calls: one per kind of thing.
 */

// ---------------------------------------------------------------- Noise texture (generated, no image)

let noiseTexture: DataTexture | null = null;
/** Tiling noise: red and green are soft, blue is fine grain. */
export function getNoiseTexture() {
  if (noiseTexture) return noiseTexture;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const tiled = (x: number, y: number, period: number, seed: number) => {
    const [fx, fy] = [(x / size) * period, (y / size) * period];
    const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
    const value = (ix: number, iy: number) => noise((ix % period) + 0, (iy % period) + 0, seed);
    const [u, v] = [smooth(0, 1, fx - x0), smooth(0, 1, fy - y0)];
    return (
      (value(x0, y0) * (1 - u) + value(x0 + 1, y0) * u) * (1 - v) +
      (value(x0, y0 + 1) * (1 - u) + value(x0 + 1, y0 + 1) * u) * v
    );
  };
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const soft = tiled(x, y, 4, 1) * 0.5 + tiled(x, y, 8, 2) * 0.3 + tiled(x, y, 16, 3) * 0.2;
      const other = tiled(x, y, 5, 4) * 0.55 + tiled(x, y, 11, 5) * 0.3 + tiled(x, y, 23, 6) * 0.15;
      const grain = tiled(x, y, 32, 7) * 0.5 + tiled(x, y, 64, 8) * 0.5;
      data.set([soft * 255, other * 255, grain * 255, 255], (y * size + x) * 4);
    }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  noiseTexture = texture;
  return texture;
}

// ---------------------------------------------------------------- Ground

const GROUND_COLORS = {
  path: new Color("#D9C3A0"),
  moss: new Color("#6F9560"),
  sand: new Color("#E6D3AE"),
  rock: new Color("#A79C8A"),
  veiled: new Color("#A9BBA6"),
};

/** The ground marks the screen (stencil 1), so that each shadow is drawn only on it. */
const STENCIL_GROUND = {
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: AlwaysStencilFunc,
  stencilZPass: ReplaceStencilOp,
};

/** Grass, earth, moss, sand and rock, blended by noise: natural borders instead of tiles. */
function groundMaterial(grass: string) {
  const material = new MeshLambertMaterial({ color: "#FFFFFF" });
  const base = new Color(grass);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      grain: { value: getNoiseTexture() },
      grassColor: { value: base },
      grassDark: { value: new Color(grass).lerp(new Color("#3F6E4C"), 0.42) },
      grassWarm: { value: new Color(grass).lerp(new Color("#D9CF86"), 0.4) },
      pathColor: { value: GROUND_COLORS.path },
      mossColor: { value: GROUND_COLORS.moss },
      sandColor: { value: GROUND_COLORS.sand },
      rockColor: { value: GROUND_COLORS.rock },
      veiledColor: { value: GROUND_COLORS.veiled },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 mixing;\nvarying vec4 vMixing;\nvarying vec3 vGround;\nvarying float vSlope;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvMixing = mixing;\nvGround = position;\nvSlope = 1.0 - normal.y;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D grain;
        uniform vec3 grassColor, grassDark, grassWarm, pathColor, mossColor, sandColor, rockColor, veiledColor;
        varying vec4 vMixing;
        varying vec3 vGround;
        varying float vSlope;`,
      )
      .replace(
        "#include <color_fragment>",
        `vec3 broad = texture2D(grain, vGround.xz * 0.055).rgb;
        vec3 close = texture2D(grain, vGround.xz * 0.34).rgb;
        float edge = (close.r - 0.5) * 0.55 + (close.b - 0.5) * 0.35;
        vec3 ground = mix(grassColor, grassDark, smoothstep(0.38, 0.72, broad.r));
        ground = mix(ground, grassWarm, smoothstep(0.5, 0.75, broad.g) * 0.7);
        ground = mix(ground, mossColor, smoothstep(0.35, 0.65, vMixing.y + edge));
        ground = mix(ground, sandColor, smoothstep(0.32, 0.6, vMixing.z + edge));
        ground = mix(ground, pathColor, smoothstep(0.36, 0.58, vMixing.x + edge));
        ground = mix(ground, rockColor, smoothstep(0.3, 0.5, vSlope + edge * 0.3));
        ground = mix(ground, veiledColor, vMixing.w * 0.45);
        ground *= 0.86 + close.b * 0.28;
        // Wet at the edge of the water.
        ground *= mix(0.72, 1.0, smoothstep(${(WATER_LEVEL - 0.05).toFixed(2)}, ${(WATER_LEVEL + 0.12).toFixed(2)}, vGround.y));
        diffuseColor.rgb *= ground;`,
      );
  };
  Object.assign(material, STENCIL_GROUND);
  return material;
}

export function Ground({ land, grass, profile }: { land: Land; grass: string; profile: QualityProfile }) {
  const geometry = useMemo(() => landGeometry(land, profile.step), [land, profile.step]);
  const material = useMemo(() => groundMaterial(grass), [grass]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} renderOrder={-3} raycast={() => null} />;
}

// ---------------------------------------------------------------- Water

const FOG_VERTEX = "varying float vFog;";
const FOG_FRAGMENT =
  "varying float vFog; uniform vec3 hazeColor; uniform vec2 haze; vec3 withHaze(vec3 c) { return mix(c, hazeColor, smoothstep(haze.x, haze.y, vFog)); }";

function waterMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      time: WIND.time,
      grain: { value: getNoiseTexture() },
      shallow: { value: new Color() },
      deep: { value: new Color() },
      skyColor: { value: new Color() },
      sunColor: { value: new Color() },
      sunDirection: { value: new Vector3() },
      hazeColor: { value: new Color() },
      haze: { value: [20, 100] },
    },
    vertexShader: `attribute float depth; varying float vDepth; varying vec3 vWorld; ${FOG_VERTEX}
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz; vDepth = depth;
        vec4 view = viewMatrix * world; vFog = -view.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `uniform float time; uniform sampler2D grain; uniform vec3 shallow, deep, skyColor, sunColor, sunDirection;
      varying float vDepth; varying vec3 vWorld; ${FOG_FRAGMENT}
      void main() {
        float far = smoothstep(16.0, 55.0, vFog);
        vec2 p = vWorld.xz * mix(vec2(0.34), vec2(0.07, 0.22), far);
        vec3 a = texture2D(grain, p + vec2(time * 0.016, time * 0.011)).rgb;
        vec3 b = texture2D(grain, p * 1.63 - vec2(time * 0.013, -time * 0.018)).rgb;
        vec2 slope = (vec2(a.r, a.g) + vec2(b.g, b.r) - 1.0) * mix(0.5, 0.16, far);
        vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 eye = normalize(cameraPosition - vWorld);
        float mirror = 0.08 + 0.75 * pow(1.0 - max(dot(eye, normal), 0.0), 3.0);
        vec3 color = mix(shallow, deep, smoothstep(0.05, 0.75, vDepth));
        color = mix(color, skyColor, clamp(mirror, 0.0, 0.8));
        // Threads of light on the bottom: thin where the two ripples meet.
        float thread = 1.0 - smoothstep(0.0, 0.075, abs(a.r - b.g));
        color += sunColor * thread * 0.13 * (1.0 - far) * smoothstep(0.02, 0.2, vDepth);
        float glint = pow(max(dot(reflect(-normalize(sunDirection), normal), eye), 0.0), mix(260.0, 90.0, far));
        color += sunColor * glint * mix(0.45, 0.8, far);
        // A thin moving foam along the shore.
        float shore = vDepth + (a.b - 0.5) * 0.06 + sin(time * 0.8 + vWorld.x * 1.5) * 0.012;
        float foam = smoothstep(0.075, 0.035, shore) * smoothstep(-0.04, 0.0, shore);
        color = mix(color, vec3(1.0), foam * 0.5);
        float alpha = smoothstep(-0.03, 0.03, vDepth) * mix(0.62, 0.95, smoothstep(0.0, 0.6, vDepth));
        gl_FragColor = vec4(withHaze(color), max(alpha, foam * 0.6));
        #include <colorspace_fragment>
      }`,
  });
}

function useAmbientUniforms(material: ShaderMaterial, ambience: Ambience) {
  useLayoutEffect(() => {
    const { uniforms } = material;
    uniforms.shallow?.value.set(ambience.water.shallow);
    uniforms.deep?.value.set(ambience.water.deep);
    uniforms.skyColor?.value.set(ambience.sky[1]);
    uniforms.sunColor?.value.set(ambience.sun.disc);
    uniforms.sunDirection?.value.set(...ambience.sun.position).normalize();
    uniforms.hazeColor?.value.set(ambience.fog.color);
    if (uniforms.haze) uniforms.haze.value = [ambience.fog.near, ambience.fog.far];
  }, [material, ambience]);
}

export function Water({ land, ambience, profile }: { land: Land; ambience: Ambience; profile: QualityProfile }) {
  const geometry = useMemo(() => waterGeometry(land, profile.step), [land, profile.step]);
  const material = useMemo(() => waterMaterial(), []);
  useAmbientUniforms(material, ambience);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} renderOrder={3} raycast={() => null} frustumCulled={false} />;
}

/** The waterfall that feeds the pond: rocks and a falling sheet of water. */
export function Waterfall({ ambience }: { ambience: Ambience }) {
  const [rocks, sheet, material] = useMemo(() => {
    const b = new Builder(12);
    const rng = createRng(88);
    for (let index = 0; index < 20; index += 1) {
      const side = index % 2 ? 1 : -1;
      const level = Math.floor(index / 4);
      const size = 0.55 + rng() * 0.45;
      b.add(
        new DodecahedronGeometry(size, 0),
        index % 3 ? "#A59A88" : "#BDB29D",
        [side * (0.95 + rng() * 0.55) - level * 0.05 * side, level * 0.52 - 0.3, -0.35 - level * 0.16 + rng() * 0.3],
        [rng() * 3, rng() * 3, 0],
        [1, 0.8, 1],
      );
      if (index % 3 === 0) cluster(b, 0.32, "#7C9F68", [side * (1.1 + rng() * 0.5), level * 0.52 + 0.2, -0.3], 0.5);
    }
    b.add(new DodecahedronGeometry(1.1, 0), "#A59A88", [0, 1.35, -1.25], [0.4, 1, 0], [1.2, 0.95, 0.8]);
    const width = 0.62;
    const [positions, flow]: [number[], number[]] = [[], []];
    const rows = 12;
    const point = (row: number, side: number) => {
      const t = row / rows;
      positions.push(side * width * (0.8 + t * 0.35), 2.25 - 2.5 * Math.pow(t, 1.5), -0.62 + t * 0.75);
      flow.push(side, t);
    };
    for (let row = 0; row < rows; row += 1) {
      point(row, -1);
      point(row + 1, -1);
      point(row, 1);
      point(row, 1);
      point(row + 1, -1);
      point(row + 1, 1);
    }
    const falling = new BufferGeometry();
    falling.setAttribute("position", new Float32BufferAttribute(positions, 3));
    falling.setAttribute("flow", new Float32BufferAttribute(flow, 2));
    const water = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        time: WIND.time,
        grain: { value: getNoiseTexture() },
        shallow: { value: new Color() },
        hazeColor: { value: new Color() },
        haze: { value: [20, 100] },
      },
      vertexShader: `attribute vec2 flow; varying vec2 vFlow; ${FOG_VERTEX} void main() { vFlow = flow; vec4 view = modelViewMatrix * vec4(position, 1.0); vFog = -view.z; gl_Position = projectionMatrix * view; }`,
      fragmentShader: `uniform float time; uniform sampler2D grain; uniform vec3 shallow; varying vec2 vFlow; ${FOG_FRAGMENT}
        void main() {
          float a = texture2D(grain, vec2(vFlow.x * 0.35, vFlow.y * 0.28 - time * 0.30)).r;
          float b = texture2D(grain, vec2(vFlow.x * 0.8 + 0.3, vFlow.y * 0.5 - time * 0.42)).b;
          float white = smoothstep(0.42, 0.66, a * 0.6 + b * 0.4 + smoothstep(0.75, 1.0, vFlow.y) * 0.25);
          vec3 color = mix(mix(shallow, vec3(1.0), 0.25), vec3(1.0), white);
          float alpha = smoothstep(1.0, 0.72, abs(vFlow.x)) * smoothstep(0.0, 0.06, vFlow.y) * (0.72 + white * 0.28);
          gl_FragColor = vec4(withHaze(color), alpha);
          #include <colorspace_fragment>
        }`,
    });
    return [b.bake({ ground: false }), falling, water];
  }, []);
  useAmbientUniforms(material, ambience);
  useEffect(
    () => () => {
      rocks.dispose();
      sheet.dispose();
      material.dispose();
    },
    [rocks, sheet, material],
  );
  const [x, z] = WATERFALL;
  return (
    <group position={[x + 0.35, WATER_LEVEL - 0.05, z - 0.35]} rotation={[0, -0.75, 0]}>
      <mesh geometry={rocks} material={SCENERY_MATERIAL} raycast={() => null} />
      <mesh geometry={sheet} material={material} renderOrder={4} raycast={() => null} />
    </group>
  );
}

// ---------------------------------------------------------------- Mist over the zones to discover

function mistMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: WIND.time, grain: { value: getNoiseTexture() }, color: { value: new Color() } },
    vertexShader:
      "attribute float veil; varying float vVeil; varying vec2 vAt; varying float vAway; void main() { vVeil = veil; vAt = position.xz; vec4 view = modelViewMatrix * vec4(position, 1.0); vAway = -view.z; gl_Position = projectionMatrix * view; }",
    fragmentShader: `uniform float time; uniform sampler2D grain; uniform vec3 color; varying float vVeil, vAway; varying vec2 vAt;
      void main() {
        float a = texture2D(grain, vAt * 0.06 + time * 0.004).r;
        float b = texture2D(grain, vAt * 0.11 - vec2(time * 0.006, 0.0)).g;
        gl_FragColor = vec4(color, smoothstep(0.05, 0.9, vVeil) * smoothstep(0.3, 0.72, (a + b) * 0.5 + 0.06) * 0.5 * smoothstep(2.0, 9.0, vAway));
        #include <colorspace_fragment>
      }`,
  });
}

export function Mist({ land, ambience, layers }: { land: Land; ambience: Ambience; layers: number }) {
  const sheets = useMemo(
    () => [0.25, 0.6].slice(0, layers).flatMap((lift) => mistGeometry(land, lift) ?? []),
    [land, layers],
  );
  const material = useMemo(() => mistMaterial(), []);
  useLayoutEffect(() => {
    // Lighter than the horizon by day, moonlit at night.
    material.uniforms
      .color!.value.set(ambience.fog.color)
      .lerp(new Color("#FFFFFF"), ambience.stars > 0.4 ? 0.22 : 0.6);
  }, [material, ambience]);
  useEffect(() => () => sheets.forEach((sheet) => sheet.dispose()), [sheets]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <>
      {sheets.map((sheet, index) => (
        <mesh key={index} geometry={sheet} material={material} renderOrder={6 + index} raycast={() => null} />
      ))}
    </>
  );
}

// ---------------------------------------------------------------- Sky and far away

const SKY_RADIUS = 150;

export function Sky({ ambience, clouds }: { ambience: Ambience; clouds: boolean }) {
  const scene = useThree((state) => state.scene);
  const group = useRef<Group>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          time: WIND.time,
          grain: { value: getNoiseTexture() },
          top: { value: new Color() },
          middle: { value: new Color() },
          low: { value: new Color() },
          disc: { value: new Color() },
          direction: { value: new Vector3() },
          cloudColor: { value: new Color() },
          cloudiness: { value: 0 },
          moon: { value: 0 },
        },
        vertexShader:
          "varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform float time, cloudiness, moon; uniform sampler2D grain; uniform vec3 top, middle, low, disc, direction, cloudColor; varying vec3 vDirection;
          void main() {
            vec3 d = normalize(vDirection);
            float up = max(d.y, 0.0);
            vec3 color = mix(low, middle, smoothstep(0.0, 0.22, up));
            color = mix(color, top, smoothstep(0.18, 0.75, up));
            float toward = dot(d, direction);
            color += disc * (pow(max(toward, 0.0), 7.0) * 0.12 + pow(max(toward, 0.0), 60.0) * 0.28) * (1.0 - moon * 0.55);
            // The moon is a crisp disc, the sun a soft one.
            color = mix(color, disc, mix(smoothstep(0.9975, 0.9988, toward), smoothstep(0.9989, 0.9992, toward), moon));
            if (cloudiness > 0.0 && d.y > 0.02) {
              vec2 p = d.xz / (d.y + 0.22);
              float a = texture2D(grain, p * 0.16 + vec2(time * 0.0016, 0.0)).r;
              float b = texture2D(grain, p * 0.43 + vec2(time * 0.0025, 0.3)).g;
              float cloud = smoothstep(0.50, 0.74, a * 0.68 + b * 0.36);
              color = mix(color, cloudColor, cloud * cloudiness * smoothstep(0.02, 0.16, d.y));
            }
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const stars = useMemo(() => {
    const rng = createRng(1961);
    const positions = new Float32Array(420 * 3);
    for (let index = 0; index < 420; index += 1) {
      const [yaw, up] = [rng() * Math.PI * 2, Math.asin(0.05 + rng() * 0.92)];
      const r = SKY_RADIUS * 0.96;
      positions.set([Math.cos(yaw) * Math.cos(up) * r, Math.sin(up) * r, Math.sin(yaw) * Math.cos(up) * r], index * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    return geometry;
  }, []);
  const mountains = useMemo(() => mountainsGeometry(), []);
  useEffect(
    () => () => {
      material.dispose();
      stars.dispose();
      mountains.dispose();
    },
    [material, stars, mountains],
  );
  useLayoutEffect(() => {
    const { uniforms } = material;
    uniforms.top!.value.set(ambience.sky[0]);
    uniforms.middle!.value.set(ambience.sky[1]);
    uniforms.low!.value.set(ambience.sky[2]);
    uniforms.disc!.value.set(ambience.sun.disc);
    // Seen low over the sea, although the light itself comes from higher.
    const [x, y, z] = ambience.sun.position;
    uniforms.direction!.value.set(x, y * 0.3, z).normalize();
    uniforms.cloudColor!.value.set(ambience.clouds.color);
    uniforms.cloudiness!.value = clouds ? ambience.clouds.opacity : 0;
    uniforms.moon!.value = ambience.phase === "night" ? 1 : 0;
    scene.background = new Color(ambience.sky[2]);
    scene.fog = new Fog(ambience.fog.color, ambience.fog.near, ambience.fog.far);
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [material, ambience, clouds, scene]);
  // The sky never gets closer.
  useFrame(({ camera }) => group.current?.position.set(camera.position.x, 0, camera.position.z));
  return (
    <group ref={group}>
      <mesh material={material} renderOrder={-10} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[SKY_RADIUS, 32, 20]} />
      </mesh>
      {ambience.stars > 0 ? (
        <points geometry={stars} renderOrder={-9} frustumCulled={false}>
          <pointsMaterial
            color="#FFFFFF"
            size={1.7}
            sizeAttenuation={false}
            transparent
            opacity={ambience.stars * 0.9}
            depthWrite={false}
            depthTest={false}
            fog={false}
          />
        </points>
      ) : null}
      <mesh geometry={mountains} renderOrder={-8} frustumCulled={false} raycast={() => null}>
        <meshBasicMaterial color={ambience.mountains} vertexColors depthWrite={false} fog={false} side={DoubleSide} />
      </mesh>
    </group>
  );
}

/** Far shores of the bay, with the two summits of Boukornine across the water. */
function mountainsGeometry() {
  const positions: number[] = [];
  const colors: number[] = [];
  const ridge = (radius: number, level: number, tint: number, seed: number, twin: boolean) => {
    const steps = 420;
    const height = (index: number) => {
      const angle = (index / steps) * Math.PI * 2;
      let value = level * (0.35 + noise(Math.cos(angle) * 5 + 9, Math.sin(angle) * 5 + 9, seed) * 0.9);
      value += noise(Math.cos(angle) * 17 + 30, Math.sin(angle) * 17 + 30, seed) * level * 0.22;
      // Seen from the garden towards the north.
      if (twin) {
        const away = (at: number) => Math.abs(Math.atan2(Math.sin(angle - at), Math.cos(angle - at)));
        value *= 0.35 + 0.65 * smooth(0.25, 0.9, away(-Math.PI / 2 - 0.35));
        // Two rounded summits and the saddle between them.
        value += 6.6 * smooth(0.27, 0, away(-2.03)) + 5.2 * smooth(0.19, 0, away(-1.74));
        value += (noise(angle * 34 + 90, 3, seed) - 0.5) * 0.7;
      }
      return value;
    };
    for (let index = 0; index < steps; index += 1) {
      const at = (step: number, y: number, light: number) => {
        const angle = (step / steps) * Math.PI * 2;
        positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        colors.push(light, light, light);
      };
      const [a, b] = [height(index), height(index + 1)];
      at(index, -1, tint * 1.28);
      at(index + 1, -1, tint * 1.28);
      at(index, a, tint);
      at(index, a, tint);
      at(index + 1, -1, tint * 1.28);
      at(index + 1, b, tint);
    }
  };
  ridge(135, 7, 1.12, 21, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

// ---------------------------------------------------------------- Trees, bushes, rocks and reeds around

/** Fades what stands between the camera and the garden, instead of hiding her objects. */
const CLEARING = { value: 4 };

export const SCENERY_MATERIAL = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
SCENERY_MATERIAL.onBeforeCompile = (shader) => {
  shader.uniforms.windTime = WIND.time;
  shader.uniforms.windStrength = WIND.strength;
  shader.uniforms.clearing = CLEARING;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nuniform float windTime, windStrength;\nvarying float vAway;")
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float lean = position.y * position.y * 0.02 * windStrength;
        transformed.x += lean * sin(windTime * 1.1 + instanceMatrix[3].x);
        transformed.z += lean * 0.6 * sin(windTime * 1.4 + instanceMatrix[3].z);
      #endif`,
    )
    .replace("#include <fog_vertex>", "#include <fog_vertex>\nvAway = -mvPosition.z;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float clearing;\nvarying float vAway;")
    .replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
      float kept = smoothstep(clearing - 1.6, clearing, vAway);
      if (kept < 1.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43.5453) >= kept) discard;`,
    );
};
SCENERY_MATERIAL.customProgramCacheKey = () => "garden-scenery";

type Kind = "round" | "cypress" | "pine" | "bush" | "rock" | "reed";

const sceneryCache = new Map<string, BufferGeometry>();
function sceneryGeometry(kind: Kind, detail: number): BufferGeometry {
  const key = `${kind}:${detail}`;
  const cached = sceneryCache.get(key);
  if (cached) return cached;
  const b = new Builder(detail);
  const rng = createRng(kind.length * 31 + 5);
  switch (kind) {
    case "round":
      trunk(b, 1.3, 0.13, 0.08, "#8A7360", 0.12);
      for (let index = 0; index < 6; index += 1) {
        const yaw = index * 1.25;
        cluster(b, 0.62 + rng() * 0.2, index % 2 ? "#7FA873" : "#6B9767", [
          Math.sin(yaw) * 0.52,
          1.55 + rng() * 0.75,
          Math.cos(yaw) * 0.52,
        ]);
      }
      cluster(b, 0.75, "#8DB57E", [0, 2.35, 0]);
      break;
    case "cypress":
      trunk(b, 0.5, 0.09, 0.07, "#7C6654", 0);
      for (let index = 0; index < 5; index += 1)
        cluster(b, 0.4 - index * 0.062, index % 2 ? "#4F7A5B" : "#5A8663", [0, 0.6 + index * 0.52, 0], 1.55);
      break;
    case "pine":
      // Umbrella pine of the Tunisian coast.
      trunk(b, 2.2, 0.13, 0.07, "#8E6F57", 0.25);
      for (let index = 0; index < 6; index += 1) {
        const yaw = index * 1.05;
        cluster(
          b,
          0.6 + rng() * 0.14,
          index % 2 ? "#63906A" : "#557F5F",
          [Math.sin(yaw) * 0.7 + 0.2, 2.35 + rng() * 0.16, Math.cos(yaw) * 0.7],
          0.42,
        );
      }
      cluster(b, 0.72, "#70A074", [0.2, 2.6, 0], 0.45);
      break;
    case "bush":
      for (let index = 0; index < 4; index += 1)
        cluster(b, 0.3 + rng() * 0.12, index % 2 ? "#86AC76" : "#72996A", [
          Math.sin(index * 1.7) * 0.28,
          0.2 + rng() * 0.12,
          Math.cos(index * 1.7) * 0.28,
        ]);
      break;
    case "rock":
      b.add(new DodecahedronGeometry(0.4, 0), "#B3A896", [0, 0.1, 0], [0.4, 0.6, 0], [1.2, 0.72, 1]);
      b.add(new DodecahedronGeometry(0.22, 0), "#9E9483", [0.42, 0.04, 0.14], [1, 0.2, 0], [1, 0.75, 1]);
      cluster(b, 0.18, "#84A56F", [-0.16, 0.34, 0], 0.35);
      break;
    case "reed":
      for (let index = 0; index < 9; index += 1) {
        const [x, z] = [(rng() - 0.5) * 0.34, (rng() - 0.5) * 0.34];
        const height = 0.55 + rng() * 0.45;
        b.add(
          new ConeGeometry(0.022, height, 3),
          index % 2 ? "#8FAE6E" : "#6F9660",
          [x, height / 2, z],
          [(rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3],
        );
        if (index % 3 === 0) b.add(new CylinderGeometry(0.028, 0.028, 0.14, 5), "#8A6242", [x, height * 0.92, z]);
      }
      break;
  }
  const geometry = b.bake();
  sceneryCache.set(key, geometry);
  return geometry;
}

type Placed = { kind: Kind; x: number; z: number; y: number; scale: number; turn: number; tint: number };

/** The same scenery for the same garden, always outside her 12 × 12 cells. */
export function sceneryPlan(land: Land, seed: number, share: number): Placed[] {
  const rng = createRng(seed + 77);
  const placed: Placed[] = [];
  const outsideBy = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) - GRID_SIZE / 2;
  const add = (kind: Kind, count: number, from: number, to: number, size: [number, number], gap: number) => {
    for (let tries = 0, done = 0; tries < count * 14 && done < Math.round(count * share); tries += 1) {
      const angle = rng() * Math.PI * 2;
      const r = from + Math.pow(rng(), 0.8) * (to - from);
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      const y = land.height(x, z);
      if (outsideBy(x, z) < (kind === "bush" || kind === "rock" || kind === "reed" ? 0.55 : 1.8)) continue;
      const nearWater = y < WATER_LEVEL + 0.18;
      if (kind === "reed" ? y > WATER_LEVEL + 0.12 || y < WATER_LEVEL - 0.22 : nearWater) continue;
      // Reeds by the pond and the stream, not on the beach.
      if (kind === "reed" && z < -9) continue;
      if (kind !== "reed" && land.ground(x, z).path > 0.2) continue;
      if (placed.some((other) => Math.hypot(other.x - x, other.z - z) < gap * (other.kind === kind ? 1 : 0.6)))
        continue;
      const scale = size[0] + rng() * (size[1] - size[0]);
      placed.push({ kind, x, z, y: y - 0.05, scale, turn: rng() * Math.PI * 2, tint: 0.88 + rng() * 0.22 });
      done += 1;
    }
  };
  add("round", 46, 8.5, 28, [0.75, 1.35], 2);
  add("pine", 20, 9.5, 28, [0.9, 1.5], 2.8);
  add("cypress", 30, 8.5, 26, [0.8, 1.4], 1.3);
  add("bush", 74, 6.7, 22, [0.6, 1.4], 0.9);
  add("rock", 34, 6.6, 20, [0.4, 1.15], 1.2);
  add("reed", 46, 6.6, 17, [0.7, 1.25], 0.4);
  return placed;
}

/** One kind of plant or rock, drawn in one call. Written once, not at each change of the screen. */
function Grove({ kind, items, detail }: { kind: Kind; items: readonly Placed[]; detail: number }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const [matrix, quaternion, up, color] = [new Matrix4(), new Quaternion(), new Vector3(0, 1, 0), new Color()];
    items.forEach(({ x, y, z, scale, turn, tint: light }, index) => {
      matrix.compose(new Vector3(x, y, z), quaternion.setFromAxisAngle(up, turn), new Vector3(scale, scale, scale));
      target.setMatrixAt(index, matrix);
      target.setColorAt(index, color.setRGB(light, light, light * 0.97));
    });
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    target.computeBoundingSphere();
    // Frees the positions only: the shape is shared.
    return () => void target.dispose();
  }, [items]);
  return (
    <instancedMesh
      ref={mesh}
      args={[sceneryGeometry(kind, detail), SCENERY_MATERIAL, items.length]}
      raycast={() => null}
      dispose={null}
    />
  );
}

/** Multiplies the ground; fades with the trees that step aside in front of the camera. */
const SHADE_MATERIAL = new MeshBasicMaterial({
  vertexColors: true,
  blending: CustomBlending,
  blendSrc: ZeroFactor,
  blendDst: SrcColorFactor,
  depthWrite: false,
  fog: false,
  toneMapped: false,
  polygonOffset: true,
  polygonOffsetFactor: -6,
  polygonOffsetUnits: -600,
});
SHADE_MATERIAL.onBeforeCompile = (shader) => {
  shader.uniforms.clearing = CLEARING;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vAway;")
    .replace("#include <project_vertex>", "#include <project_vertex>\nvAway = -mvPosition.z;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float clearing;\nvarying float vAway;")
    .replace(
      "#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, smoothstep(clearing + 0.6, clearing + 2.6, vAway));",
    );
};
SHADE_MATERIAL.customProgramCacheKey = () => "garden-shade";

/** Width and height of the shade of each kind, for a size of 1. */
const SHADE: Record<Kind, readonly [number, number]> = {
  round: [1.05, 1.9],
  cypress: [0.62, 1.5],
  pine: [1.15, 2.4],
  bush: [0.92, 0.25],
  rock: [0.82, 0.12],
  reed: [0.3, 0.1],
};

/** Soft shade of the scenery, laid on the slopes: nothing seems to float. */
export function sceneryShade(land: Land, plan: readonly Placed[], ambience: Ambience): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const [sx, sy, sz] = ambience.sun.position;
  const slope = Math.min(0.75, Math.hypot(sx, sz) / sy) / Math.max(Math.hypot(sx, sz), 0.01);
  const steps = 12;
  const full = tint(ambience.shadow.color, Math.min(0.85, ambience.shadow.opacity * 1.75));
  const half = tint(ambience.shadow.color, ambience.shadow.opacity * 1.15);
  for (const { kind, x, z, scale } of plan) {
    if (Math.hypot(x, z) > 24) continue;
    const [width, height] = SHADE[kind];
    const push = (cx: number, cz: number, color: Color | null) => {
      positions.push(cx, Math.max(land.height(cx, cz), WATER_LEVEL) + 0.06, cz);
      if (color) colors.push(color.r, color.g, color.b);
      else colors.push(1, 1, 1);
    };
    const disc = (cx: number, cz: number, radius: number) => {
      for (let step = 0; step < steps; step += 1) {
        const at = (index: number, r: number): [number, number] => {
          const angle = (index / steps) * Math.PI * 2;
          return [cx + Math.cos(angle) * r, cz + Math.sin(angle) * r];
        };
        const [a, b, c, d] = [
          at(step, radius * 0.62),
          at(step + 1, radius * 0.62),
          at(step, radius),
          at(step + 1, radius),
        ];
        push(cx, cz, full);
        push(...b, half);
        push(...a, half);
        push(...a, half);
        push(...b, half);
        push(...d, null);
        push(...a, half);
        push(...d, null);
        push(...c, null);
      }
    };
    const away = height * scale * slope;
    disc(x - sx * away, z - sz * away, width * scale);
    // The foot of a tall tree is far from the shade of its crown.
    if (height > 1) disc(x, z, 0.34 * scale);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function Scenery({
  land,
  seed,
  profile,
  ambience,
}: {
  land: Land;
  seed: number;
  profile: QualityProfile;
  ambience: Ambience;
}) {
  // Objects put in the garden do not move the trees around it.
  const [frozen] = useMemo(() => [land], [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => sceneryPlan(frozen, seed, profile.scenery), [frozen, seed, profile.scenery]);
  const groups = useMemo(() => {
    // Full foliage only for what stands close to the garden.
    const edge = profile.near ? 7 + profile.near * 0.65 : 0;
    return (["round", "cypress", "pine", "bush", "rock", "reed"] as const).flatMap((kind) =>
      [true, false].map((close) => ({
        kind,
        detail: close ? 12 : 6,
        items: plan.filter((item) => item.kind === kind && Math.hypot(item.x, item.z) < edge === close),
      })),
    );
  }, [plan, profile.near]);
  const village = useMemo(() => villageGeometry(frozen), [frozen]);
  const shade = useMemo(() => sceneryShade(frozen, plan, ambience), [frozen, plan, ambience]);
  useEffect(() => () => village.dispose(), [village]);
  useEffect(() => () => shade.dispose(), [shade]);
  useFrame(({ camera }) => {
    // Clears the view up to the edge of the garden, on the side of the camera.
    const away = Math.hypot(camera.position.x, camera.position.y, camera.position.z);
    CLEARING.value = Math.max(2.4, away - 6.2);
  });
  return (
    <>
      <mesh geometry={shade} material={SHADE_MATERIAL} renderOrder={-2} raycast={() => null} />
      {groups.map(({ kind, items, detail }) =>
        items.length ? (
          <Grove key={`${kind}:${items.length}:${detail}`} kind={kind} items={items} detail={detail} />
        ) : null,
      )}
      <mesh geometry={village} material={SCENERY_MATERIAL} raycast={() => null} />
    </>
  );
}

/** A small white and blue village on the hillside, above the sea. */
function villageGeometry(land: Land) {
  const b = new Builder(6);
  const rng = createRng(77);
  for (let index = 0; index < 16; index += 1) {
    const [x, z] = [-19 + (index % 4) * 1.5 + rng() * 0.7, -14 + Math.floor(index / 4) * 1.35 + rng() * 0.6];
    const y = land.height(x, z);
    if (y < 0.1) continue;
    const [w, h, d] = [0.8 + rng() * 0.5, 0.7 + rng() * 0.5, 0.8 + rng() * 0.4];
    b.frame([x, y, z], [0, (rng() - 0.5) * 0.5, 0], () => {
      b.add(
        new CylinderGeometry(0.7, 0.72, h + 0.6, 4, 1),
        index % 3 ? "#FBF8F1" : "#F3EBDD",
        [0, h / 2 - 0.3, 0],
        [0, Math.PI / 4, 0],
        [w, 1, d],
      );
      b.add(
        new CylinderGeometry(0.09, 0.09, 0.02, 6),
        PALETTE.sidiBouSaid,
        [0.12, h * 0.35, d * 0.5 + 0.005],
        [Math.PI / 2, 0, 0],
        [1, 1, 1.6],
      );
      if (index % 4 === 0) b.add(new SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), "#FFFFFF", [0, h, 0]);
      else if (index % 4 === 2)
        b.add(new CylinderGeometry(0.2, 0.2, 0.16, 4), lighten(PALETTE.sidiBouSaid, 0.2), [0, h, 0]);
    });
  }
  return b.bake({ ground: false });
}

// ---------------------------------------------------------------- Grass

const GRASS_MATERIAL = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
GRASS_MATERIAL.onBeforeCompile = (shader) => {
  shader.uniforms.windTime = WIND.time;
  shader.uniforms.windStrength = WIND.strength;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nuniform float windTime, windStrength;")
    .replace(
      "#include <beginnormal_vertex>",
      // Lit like the ground it grows on: a soft carpet, without dark blades.
      "vec3 objectNormal = vec3(0.0, 1.0, 0.0);",
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = instanceMatrix[3].xyz;
        float gust = sin(windTime * 1.2 + root.x * 0.55 + root.z * 0.35) + 0.5 * sin(windTime * 2.3 + root.x * 1.7);
        transformed.x += position.y * (0.16 * gust * windStrength);
        transformed.z += position.y * (0.08 * gust * windStrength);
      #endif`,
    );
  // Both faces of a blade receive the same light.
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <normal_fragment_begin>",
    "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;",
  );
};
GRASS_MATERIAL.customProgramCacheKey = () => "garden-grass";

let tuftGeometry: BufferGeometry | null = null;
/** Seven curved blades, dark at the foot, light at the tip. */
function getTuft() {
  if (tuftGeometry) return tuftGeometry;
  const rng = createRng(12);
  const positions: number[] = [];
  const colors: number[] = [];
  for (let blade = 0; blade < 7; blade += 1) {
    const yaw = (blade / 7) * Math.PI * 2 + rng() * 0.7;
    const [height, lean, width] = [0.65 + rng() * 0.35, 0.16 + rng() * 0.3, 0.05 + rng() * 0.02];
    const [cx, cz] = [Math.cos(yaw) * 0.1, Math.sin(yaw) * 0.1];
    const at = (t: number, side: number) => {
      const out = lean * t * t;
      const w = width * (1 - t * 0.85) * side;
      positions.push(
        cx + Math.cos(yaw) * out - Math.sin(yaw) * w,
        height * t,
        cz + Math.sin(yaw) * out + Math.cos(yaw) * w,
      );
      const light = 0.62 + t * 0.5;
      colors.push(light, light, light * 0.94);
    };
    at(0, -1);
    at(0, 1);
    at(0.55, -1);
    at(0.55, -1);
    at(0, 1);
    at(0.55, 1);
    at(0.55, -1);
    at(0.55, 1);
    at(1, 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  tuftGeometry = geometry;
  return geometry;
}

/** `shades`: the shadows of her objects, so that the grass is dark where the ground is dark. */
export function Grass({
  land,
  grass,
  count,
  shades,
  shadow,
}: {
  land: Land;
  grass: string;
  count: number;
  shades: readonly Shade[];
  shadow: Ambience["shadow"];
}) {
  const mesh = useRef<InstancedMesh>(null);
  /** Colour of each tuft in full light. */
  const lit = useRef<{ x: number; z: number; color: Color }[]>([]);
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const rng = createRng(4242);
    const [matrix, quaternion, up, color] = [new Matrix4(), new Quaternion(), new Vector3(0, 1, 0), new Color()];
    const [fresh, dry, moss] = [
      new Color(lighten(grass, 0.05)),
      new Color("#D8CF8E"),
      new Color(darken("#7FA36C", 0.05)),
    ];
    let used = 0;
    lit.current = [];
    for (let tries = 0; tries < count * 2 && used < count; tries += 1) {
      // Denser in the garden, thinner on the first slopes.
      const reach = tries % 5 === 0 ? 11.5 : 6.6;
      const [x, z] = [(rng() * 2 - 1) * reach, (rng() * 2 - 1) * reach];
      const y = land.height(x, z);
      const { path, sand, moss: damp, open } = land.ground(x, z);
      const [size, turn, warm] = [rng(), rng(), noise(x * 0.35, z * 0.35, 5)];
      if (y < WATER_LEVEL + 0.12 || path > 0.35 || sand > 0.42) continue;
      const [cx, cz] = [toCell(x), toCell(z)];
      const taken = land.occupied.has(`${cx}:${cz}`);
      if (taken && Math.hypot(x - (cx - 5.5), z - (cz - 5.5)) < 0.4) continue;
      const scale = (taken ? 0.13 : 0.17 + size * 0.13) * (open ? 1 : 1.35);
      matrix.compose(
        new Vector3(x, y - 0.01, z),
        quaternion.setFromAxisAngle(up, turn * Math.PI * 2),
        new Vector3(scale * 1.25, scale, scale * 1.25),
      );
      target.setMatrixAt(used, matrix);
      color
        .copy(fresh)
        .lerp(dry, smooth(0.5, 0.85, warm) * 0.5)
        .lerp(moss, damp * 0.8);
      target.setColorAt(used, color);
      lit.current.push({ x, z, color: color.clone() });
      used += 1;
    }
    target.count = used;
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    target.computeBoundingSphere();
  }, [land, grass, count]);
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const [color, dark] = [new Color(), tint(shadow.color, shadow.opacity * CAST)];
    lit.current.forEach((tuft, index) => {
      color.copy(tuft.color);
      const shade = shadeAt(shades, tuft.x, tuft.z);
      if (shade > 0) color.lerp(new Color().copy(tuft.color).multiply(dark), shade);
      target.setColorAt(index, color);
    });
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [land, grass, count, shades, shadow]);
  useEffect(() => {
    const target = mesh.current;
    return () => void target?.dispose();
  }, [count]);
  return (
    <instancedMesh
      key={count}
      ref={mesh}
      args={[getTuft(), GRASS_MATERIAL, count]}
      raycast={() => null}
      dispose={null}
    />
  );
}
