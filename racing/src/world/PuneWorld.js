import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { puneMapUrl } from '../assets.js';
import { addPuneAtmosphere, addPuneStreetDetail } from './PuneStreetDetail.js';
import { createPuneAfterDark, getBridgeCrossing } from './PuneNight.js';

const CELL_SIZE = 72;
const BUILDING_TILE_SIZE = 350;
const ROAD_MARKING_TILE_SIZE = 520;

function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
}

function makeRibbonGeometry(paths, yOffset = 0.04, widthScale = 1) {
  const positions = [];
  const uvs = [];
  const indices = [];
  let vertexOffset = 0;
  for (const { points, width } of paths) {
    if (!points || points.length < 2) continue;
    const halfWidth = Math.max(0.045, width * widthScale * 0.5);
    const start = vertexOffset;
    let travelled = 0;
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i];
      if (i > 0) travelled += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      let dx = next[0] - prev[0];
      let dz = next[1] - prev[1];
      const length = Math.hypot(dx, dz) || 1;
      dx /= length; dz /= length;
      const sideX = dz;
      const sideZ = -dx;
      positions.push(x - sideX * halfWidth, yOffset, z - sideZ * halfWidth);
      positions.push(x + sideX * halfWidth, yOffset, z + sideZ * halfWidth);
      uvs.push(0, travelled / 9, 1, travelled / 9);
      if (i > 0) {
        const a = start + (i - 1) * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      vertexOffset += 2;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildingColor(id, kind) {
  const palette = kind === 'commercial' || kind === 'retail'
    ? [0xb5a58f, 0x938983, 0xaf9b7e, 0x90918b, 0xaf836b]
    : kind === 'industrial'
      ? [0x8c918e, 0xa0a09a, 0x858a88]
      : [0xaf9c80, 0x989792, 0xb0a492, 0xaa8b77, 0xb6a58a, 0x899897, 0x929679];
  const index = Math.abs((id * 1103515245 + 12345) | 0) % palette.length;
  return new THREE.Color(palette[index]);
}

function buildBuildings(buildings) {
  const geometries = [];
  for (const building of buildings) {
    const points = building.points;
    if (!points || points.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], -points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], -points[i][1]);
    shape.closePath();
    let geometry;
    try {
      geometry = new THREE.ExtrudeGeometry(shape, {
        depth: THREE.MathUtils.clamp(building.height || 9, 3, 60),
        bevelEnabled: false,
        curveSegments: 1,
        steps: 1,
      });
    } catch {
      continue;
    }
    geometry.rotateX(-Math.PI / 2);
    const color = buildingColor(building.id || 0, building.kind || 'residential');
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const elevation = positions.getY(i);
      const wallWeathering = 0.71 + Math.min(1, Math.max(0, elevation) / 5) * 0.29;
      const tint = normals.getY(i) > 0.5 ? 0.78 : wallWeathering;
      colors[i * 3] = color.r * tint;
      colors[i * 3 + 1] = color.g * tint;
      colors[i * 3 + 2] = color.b * tint;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometries.push(geometry);
  }
  if (!geometries.length) return null;
  const merged = mergeGeometries(geometries, false);
  geometries.forEach(geometry => geometry.dispose());
  if (merged) merged.computeBoundingSphere();
  return merged;
}

function buildingTileKey(x, z) {
  return `${Math.floor(x / BUILDING_TILE_SIZE)},${Math.floor(z / BUILDING_TILE_SIZE)}`;
}

function addBuildings(scene, buildings) {
  const tiles = new Map();
  for (const building of buildings) {
    if (!building.points || building.points.length < 3) continue;
    const key = buildingTileKey(building.points[0][0], building.points[0][1]);
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(building);
  }
  const facadeTexture = makeFacadeTexture();
  const facade = new THREE.MeshStandardMaterial({
    vertexColors: true, map: facadeTexture, bumpMap: facadeTexture, bumpScale: 0.05, roughness: 0.91, envMapIntensity: 0.42,
  });
  for (const tile of tiles.values()) {
    const geometry = buildBuildings(tile);
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, facade);
    mesh.name = 'Pune buildings';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function addBuildingWindows(scene, buildings, route) {
  const outer = new THREE.Shape();
  outer.moveTo(-0.82, -0.98);
  outer.lineTo(0.82, -0.98);
  outer.lineTo(0.82, 0.98);
  outer.lineTo(-0.82, 0.98);
  outer.closePath();
  const opening = new THREE.Path();
  opening.moveTo(-0.68, -0.78);
  opening.lineTo(-0.68, 0.78);
  opening.lineTo(0.68, 0.78);
  opening.lineTo(0.68, -0.78);
  opening.closePath();
  outer.holes.push(opening);

  const frameGeometry = new THREE.ShapeGeometry(outer);
  const paneGeometry = new THREE.PlaneGeometry(1.3, 1.5);
  paneGeometry.translate(0, 0, -0.035);
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x999081, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });
  const paneTexture = makeWindowTexture();
  const paneMaterial = new THREE.MeshStandardMaterial({
    map: paneTexture, roughness: 0.33, metalness: 0.23, envMapIntensity: 0.58, side: THREE.DoubleSide,
  });
  const litGeometry = paneGeometry.clone().translate(0, 0, 0.009);
  const litMaterial = new THREE.MeshBasicMaterial({ map: paneTexture, side: THREE.DoubleSide });
  const litColors = [0xe9bb7e, 0xb38054, 0xbb9d81, 0xd4aa7b, 0xaeafbc, 0xb28954];
  const nightWindows = new THREE.Group();
  nightWindows.name = 'Lit Pune windows';
  nightWindows.visible = false;
  scene.add(nightWindows);
  const tiles = new Map();
  const paneColors = [0x374f57, 0x4a636d, 0x687c83, 0x405254, 0x726858, 0x2a3c44, 0x80725f];
  const maxWindows = 61000;
  let count = 0;
  const random = seeded(450718);
  const dummy = new THREE.Object3D();
  const routeSamples = [];
  for (let i = 0; i < route.length; i += 4) routeSamples.push(route[i]);
  if (route.length && routeSamples[routeSamples.length - 1] !== route[route.length - 1]) routeSamples.push(route[route.length - 1]);
  const nearRouteFirst = buildings.map(building => {
    const points = building.points || [];
    const centerX = points.reduce((sum, point) => sum + point[0], 0) / Math.max(points.length, 1);
    const centerZ = points.reduce((sum, point) => sum + point[1], 0) / Math.max(points.length, 1);
    let nearestSquared = Infinity;
    for (const point of routeSamples) {
      const dx = centerX - point[0]; const dz = centerZ - point[1];
      nearestSquared = Math.min(nearestSquared, dx * dx + dz * dz);
    }
    return { building, nearestSquared, key: buildingTileKey(centerX, centerZ) };
  }).sort((a, b) => Number(Boolean(b.building.priority)) - Number(Boolean(a.building.priority)) || a.nearestSquared - b.nearestSquared);

  for (const { building, key } of nearRouteFirst) {
    const points = building.points;
    if (!points || points.length < 3 || count >= maxWindows) continue;
    if (!tiles.has(key)) tiles.set(key, []);
    const panes = tiles.get(key);
    const height = THREE.MathUtils.clamp(building.height || 9, 3, 60);
    const floorCount = Math.max(1, Math.floor((height - 1.4) / 3.1));
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const next = points[(i + 1) % points.length];
      area += points[i][0] * next[1] - next[0] * points[i][1];
    }

    for (let edge = 0; edge < points.length && count < maxWindows; edge++) {
      const a = points[edge];
      const b = points[(edge + 1) % points.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 5.2) continue;
      const bays = Math.min(8, Math.max(1, Math.floor(length / 4.2)));
      const outwardX = area >= 0 ? dz / length : -dz / length;
      const outwardZ = area >= 0 ? -dx / length : dx / length;
      const rotation = Math.atan2(outwardX, outwardZ);

      for (let floor = 0; floor < floorCount && count < maxWindows; floor++) {
        const y = 1.75 + floor * 3.1;
        if (y + 0.8 > height) continue;
        for (let bay = 0; bay < bays && count < maxWindows; bay++) {
          const t = (bay + 0.5) / bays;
          const x = a[0] + dx * t + outwardX * 0.04;
          const z = a[1] + dz * t + outwardZ * 0.04;
          dummy.position.set(x, y, z);
          dummy.rotation.y = rotation;
          dummy.updateMatrix();
          panes.push({ matrix: dummy.matrix.clone(), color: paneColors[Math.floor(random() * paneColors.length)] });
          count++;
        }
      }
    }
  }

  const color = new THREE.Color();
  for (const panes of tiles.values()) {
    if (!panes.length) continue;
    const frameMesh = new THREE.InstancedMesh(frameGeometry, frameMaterial, panes.length);
    const paneMesh = new THREE.InstancedMesh(paneGeometry, paneMaterial, panes.length);
    panes.forEach((pane, index) => {
      frameMesh.setMatrixAt(index, pane.matrix);
      paneMesh.setMatrixAt(index, pane.matrix);
      paneMesh.setColorAt(index, color.set(pane.color));
    });
    frameMesh.computeBoundingSphere();
    paneMesh.computeBoundingSphere();
    frameMesh.name = 'Pune building window frames';
    paneMesh.name = 'Pune building glass';
    scene.add(frameMesh, paneMesh);
    const litPanes = panes.filter(() => random() < 0.27);
    if (litPanes.length) {
      const lights = new THREE.InstancedMesh(litGeometry, litMaterial, litPanes.length);
      litPanes.forEach((pane, index) => {
        lights.setMatrixAt(index, pane.matrix);
        lights.setColorAt(index, color.set(litColors[Math.floor(random() * litColors.length)]));
      });
      lights.computeBoundingSphere();
      nightWindows.add(lights);
    }
  }
  return nightWindows;
}

function makeWindowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 112;
  const context = canvas.getContext('2d');
  const glass = context.createLinearGradient(22, 0, 81, 112);
  glass.addColorStop(0, '#d2d8da');
  glass.addColorStop(0.52, '#a5afb0');
  glass.addColorStop(0.64, '#7c8280');
  glass.addColorStop(1, '#697272');
  context.fillStyle = glass;
  context.fillRect(0, 0, 96, 112);
  context.fillStyle = 'rgba(231, 240, 242, 0.17)';
  context.beginPath();
  context.moveTo(0, 7);
  context.lineTo(96, 34);
  context.lineTo(96, 67);
  context.lineTo(0, 33);
  context.closePath();
  context.fill();
  context.fillStyle = '#797a6f';
  context.fillRect(46, 0, 4, 112);
  context.fillRect(0, 33, 96, 3);
  context.strokeStyle = '#5a5e57';
  context.lineWidth = 3;
  context.strokeRect(1.5, 1.5, 93, 109);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function surfaceTexture(seed, resolution, repeat, sample, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const context = canvas.getContext('2d');
  const random = seeded(seed);
  const image = context.createImageData(resolution, resolution);
  for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
    const i = (y * resolution + x) * 4;
    const shade = sample(x / resolution, y / resolution, random());
    image.data[i] = shade;
    image.data[i + 1] = shade + (color ? 3 : 0);
    image.data[i + 2] = shade + (color ? 4 : 0);
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = 8;
  return texture;
}

function asphaltPatch(u, v) {
  const x = u * Math.PI * 2;
  const y = v * Math.PI * 2;
  return Math.sin(x * 2 - y + Math.sin(y * 2)) * Math.sin(y * 3 - x * 2) * 0.8
    + Math.cos(x * 5 + y * 4) * Math.sin(y * 2) * 0.24;
}

function makeAsphaltMaterial() {
  const diffuse = surfaceTexture(63871, 512, [1, 1], (u, v, grain) => 52 + 10 * asphaltPatch(u, v) + 22 * grain);
  const wetness = surfaceTexture(63871, 512, [1, 1], (u, v, grain) => {
    const patch = THREE.MathUtils.smoothstep(asphaltPatch(u, v) + grain * 0.12, -0.48, 0.08);
    return 121 + patch * 72;
  }, false);
  return new THREE.MeshPhysicalMaterial({
    map: diffuse, roughness: 0.92, roughnessMap: wetness, bumpMap: diffuse, bumpScale: 0.029,
    metalness: 0.02, clearcoat: 0.15, clearcoatRoughness: 0.77, clearcoatRoughnessMap: wetness, envMapIntensity: 0.53,
  });
}

function makeFacadeTexture() {
  return surfaceTexture(1751, 128, [0.22, 0.26], (u, v, grain) => {
    const plaster = Math.cos(Math.PI * 2 * v * 3) * Math.sin(Math.PI * 2 * u * 4) * 7;
    const streaks = Math.cos(Math.PI * 2 * u * 18) * 4;
    return 221 + plaster + streaks + grain * 27;
  });
}

function makeGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#777765';
  context.fillRect(0, 0, 256, 256);
  let seed = 820411;
  for (let i = 0; i < 4600; i++) {
    seed = (seed * 16807) % 2147483647;
    const x = (seed / 2147483647) * 256;
    seed = (seed * 16807) % 2147483647;
    const y = (seed / 2147483647) * 256;
    const shade = 89 + (seed % 30);
    context.fillStyle = `rgba(${shade},${shade},${shade - 8},0.17)`;
    context.fillRect(x, y, 2 + (seed % 9), 2 + (seed % 6));
  }
  for (let i = 0; i < 130; i++) {
    seed = (seed * 16807) % 2147483647;
    const x = (seed / 2147483647) * 256;
    seed = (seed * 16807) % 2147483647;
    const y = (seed / 2147483647) * 256;
    context.fillStyle = i % 3 ? 'rgba(63,83,61,0.16)' : 'rgba(133,111,75,0.13)';
    context.beginPath(); context.ellipse(x, y, 5 + seed % 19, 4 + seed % 14, seed / 2147483647, 0, Math.PI * 2); context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(150, 150);
  texture.anisotropy = 4;
  return texture;
}

function getMapBounds(roads, buildings) {
  const bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  const include = (x, z) => {
    bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minZ = Math.min(bounds.minZ, z); bounds.maxZ = Math.max(bounds.maxZ, z);
  };
  for (const road of roads) for (const point of road.points || []) include(point[0], point[1]);
  for (const building of buildings) for (const point of building.points || []) include(point[0], point[1]);
  if (!Number.isFinite(bounds.minX)) return { minX: -2500, minZ: -2500, maxX: 2500, maxZ: 2500 };
  return bounds;
}

function addRoadMarkings(scene, roads) {
  const geometry = new THREE.BoxGeometry(0.12, 0.024, 2.4);
  const material = new THREE.MeshStandardMaterial({ color: 0xd3d0c3, roughness: 0.86, metalness: 0 });
  const tiles = new Map();
  const dummy = new THREE.Object3D();
  const limit = 26_000;
  let count = 0;
  for (const road of roads) {
    if (count >= limit) break;
    if (!road.driveable || !road.points || road.points.length < 2) continue;
    if (!['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(road.class)) continue;
    let travelled = 0;
    let nextDash = 1.4;
    for (let i = 1; i < road.points.length && count < limit; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.1) continue;
      while (nextDash < travelled + length && count < limit) {
        const t = (nextDash - travelled) / length;
        const x = a[0] + dx * t;
        const z = a[1] + dz * t;
        const tile = `${Math.floor(x / ROAD_MARKING_TILE_SIZE)},${Math.floor(z / ROAD_MARKING_TILE_SIZE)}`;
        if (!tiles.has(tile)) tiles.set(tile, []);
        dummy.position.set(x, 0.079, z);
        dummy.rotation.set(0, Math.atan2(dx, dz), 0);
        dummy.updateMatrix();
        tiles.get(tile).push(dummy.matrix.clone());
        count++;
        nextDash += 8;
      }
      travelled += length;
    }
  }
  for (const entries of tiles.values()) {
    const markings = new THREE.InstancedMesh(geometry, material, entries.length);
    entries.forEach((matrix, index) => markings.setMatrixAt(index, matrix));
    markings.computeBoundingSphere();
    markings.name = 'Pune primary road centre dashes';
    scene.add(markings);
  }
}

function addLabel(scene, name, x, z) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(18, 29, 27, 0.86)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#d7ef7a';
  context.lineWidth = 5;
  context.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  context.fillStyle = '#eff2e8';
  context.font = '800 34px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name.toUpperCase(), canvas.width / 2, canvas.height / 2, 470);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.position.set(x, 12, z);
  sprite.scale.set(27, 5.1, 1);
  sprite.name = `Pune landmark · ${name}`;
  scene.add(sprite);
}

function createGate(scene, getPoint, t = 0.16) {
  const gate = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffd074, emissive: 0x8e5114, emissiveIntensity: 0.65, metalness: 0.22, roughness: 0.34 });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.24, 10, 28), gold);
  hoop.name = 'checkpoint-hoop';
  gate.add(hoop);
  const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshBasicMaterial({ color: 0xffe6a4 }));
  top.position.y = 3.5;
  gate.add(top);
  for (const x of [-3.4, 3.4]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 3.5, 7), new THREE.MeshStandardMaterial({ color: 0x8f8060, roughness: 0.8 }));
    post.position.set(x, -1.4, 0);
    gate.add(post);
  }
  moveGate(gate, t);
  scene.add(gate);
  function moveGate(target, value) {
    const pose = getPoint(value, 0, 3.2);
    target.position.copy(pose.point);
    target.rotation.y = pose.yaw;
    target.userData.routeT = value;
  }
  return { gate, moveGate };
}

export async function createPuneWorld(scene, renderer) {
  const response = await fetch(puneMapUrl);
  if (!response.ok) throw new Error(`Pune OSM map failed to load: HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data.roads) || !Array.isArray(data.route) || data.roads.length < 100) {
    throw new Error('Pune OSM map is incomplete; refusing to present a placeholder city.');
  }

  addPuneAtmosphere(scene, renderer);

  const worldLimit = 3000;
  const groundTexture = makeGroundTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(worldLimit * 2, worldLimit * 2),
    new THREE.MeshStandardMaterial({ color: 0xd8d6b8, map: groundTexture, roughness: 1, metalness: 0, envMapIntensity: 0.32 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.045;
  ground.name = 'Pune city ground';
  ground.receiveShadow = true;
  scene.add(ground);

  addBuildings(scene, data.buildings || []);
  const windows = addBuildingWindows(scene, data.buildings || [], data.route);

  const shoulders = makeRibbonGeometry(data.roads, 0.005, 1.16);
  const shoulderMesh = new THREE.Mesh(shoulders, new THREE.MeshStandardMaterial({ color: 0x8b8070, roughness: 0.93, envMapIntensity: 0.39 }));
  shoulderMesh.name = 'Pune OSM road verges';
  shoulderMesh.frustumCulled = false;
  scene.add(shoulderMesh);

  const paths = new THREE.Mesh(
    makeRibbonGeometry(data.roads.filter(road => !road.driveable), 0.028, 1),
    new THREE.MeshStandardMaterial({ color: 0x918c7a, roughness: 0.91, envMapIntensity: 0.33 }),
  );
  paths.name = 'Pune footways';
  paths.receiveShadow = true;
  scene.add(paths);

  const roadGeometry = makeRibbonGeometry(data.roads.filter(road => road.driveable), 0.045, 1);
  const asphalt = new THREE.Mesh(roadGeometry, makeAsphaltMaterial());
  asphalt.receiveShadow = true;
  asphalt.name = 'Pune OSM street network';
  asphalt.frustumCulled = false;
  scene.add(asphalt);
  addRoadMarkings(scene, data.roads);

  const routePoints = data.route.slice(0, -1).map(([x, z]) => new THREE.Vector3(x, 0.09, z));
  const route = new THREE.CatmullRomCurve3(routePoints, true, 'catmullrom', 0.04);
  route.curveType = 'centripetal';
  route.closed = true;
  const routeRibbonPath = [];
  const samples = Math.max(600, Math.ceil(route.getLength() / 4));
  const accentPoints = [];
  for (let i = 0; i <= samples; i++) {
    const p = route.getPointAt(i / samples);
    accentPoints.push([p.x, p.z]);
  }
  routeRibbonPath.push({ points: accentPoints, width: 0.17 });
  const routeLine = new THREE.Mesh(
    makeRibbonGeometry(routeRibbonPath, 0.083, 1),
    new THREE.MeshStandardMaterial({ color: 0xdbc67a, roughness: 0.82, emissive: 0x4d411d, emissiveIntensity: 0.22 }),
  );
  routeLine.name = 'Pune city route · OSM streets';
  routeLine.frustumCulled = false;
  scene.add(routeLine);

  const roadSegments = [];
  const bins = new Map();
  const cellKey = (cx, cz) => `${cx},${cz}`;
  for (const road of data.roads) {
    if (!road.driveable || !road.points || road.points.length < 2) continue;
    const halfWidth = Math.max(2, (road.width || 7) * 0.5);
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const index = roadSegments.length;
      roadSegments.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], halfWidth });
      const steps = Math.max(1, Math.ceil(length / (CELL_SIZE * 0.45)));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const x = a[0] + dx * t;
        const z = a[1] + dz * t;
        const cx = Math.floor(x / CELL_SIZE);
        const cz = Math.floor(z / CELL_SIZE);
        const key = cellKey(cx, cz);
        if (!bins.has(key)) bins.set(key, []);
        const bucket = bins.get(key);
        if (bucket[bucket.length - 1] !== index) bucket.push(index);
      }
    }
  }

  const buildingBins = new Map();
  const collisionBuildings = [];
  for (const building of data.buildings || []) {
    if (!building.points || building.points.length < 3) continue;
    const xs = building.points.map(point => point[0]);
    const zs = building.points.map(point => point[1]);
    const footprint = {
      points: building.points,
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minZ: Math.min(...zs), maxZ: Math.max(...zs),
    };
    const index = collisionBuildings.push(footprint) - 1;
    const minCellX = Math.floor(footprint.minX / CELL_SIZE);
    const maxCellX = Math.floor(footprint.maxX / CELL_SIZE);
    const minCellZ = Math.floor(footprint.minZ / CELL_SIZE);
    const maxCellZ = Math.floor(footprint.maxZ / CELL_SIZE);
    for (let cx = minCellX; cx <= maxCellX; cx++) for (let cz = minCellZ; cz <= maxCellZ; cz++) {
      const key = cellKey(cx, cz);
      if (!buildingBins.has(key)) buildingBins.set(key, []);
      buildingBins.get(key).push(index);
    }
  }

  function buildingAt(x, z, radius) {
    const minCellX = Math.floor((x - radius) / CELL_SIZE);
    const maxCellX = Math.floor((x + radius) / CELL_SIZE);
    const minCellZ = Math.floor((z - radius) / CELL_SIZE);
    const maxCellZ = Math.floor((z + radius) / CELL_SIZE);
    const radiusSquared = radius * radius;
    for (let cx = minCellX; cx <= maxCellX; cx++) for (let cz = minCellZ; cz <= maxCellZ; cz++) {
      const candidates = buildingBins.get(cellKey(cx, cz));
      if (!candidates) continue;
      for (const index of candidates) {
        const building = collisionBuildings[index];
        if (x < building.minX - radius || x > building.maxX + radius || z < building.minZ - radius || z > building.maxZ + radius) continue;
        let inside = false;
        const points = building.points;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [ax, az] = points[j];
          const [bx, bz] = points[i];
          if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az || 1e-9) + ax) inside = !inside;
          const vx = bx - ax;
          const vz = bz - az;
          const lengthSquared = vx * vx + vz * vz || 1;
          const t = THREE.MathUtils.clamp(((x - ax) * vx + (z - az) * vz) / lengthSquared, 0, 1);
          const dx = x - (ax + vx * t);
          const dz = z - (az + vz * t);
          if (dx * dx + dz * dz <= radiusSquared) return true;
        }
        if (inside) return true;
      }
    }
    return false;
  }

  function sweepBuildingCollision(fromX, fromZ, toX, toZ, radius = 1.45, includeRail = false) {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / Math.max(0.45, radius * 0.38)));
    let safeX = fromX;
    let safeZ = fromZ;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const x = fromX + dx * t;
      const z = fromZ + dz * t;
      if (includeRail && bridgeRailAt(x, z, radius)) return { x: safeX, z: safeZ, rail: true };
      if (buildingAt(x, z, radius)) return { x: safeX, z: safeZ };
      safeX = x;
      safeZ = z;
    }
    return null;
  }

  const routeLength = route.getLength();
  function getPoint(t, offset = 0, heightOffset = 0) {
    const u = ((t % 1) + 1) % 1;
    const point = route.getPointAt(u);
    const tangent = route.getTangentAt(u).normalize();
    const right = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    point.addScaledVector(right, offset);
    point.y += heightOffset;
    return { point, tangent, yaw: Math.atan2(tangent.x, tangent.z) };
  }

  const { gate, moveGate } = createGate(scene, getPoint);
  const landmarks = data.routeAnchors || [];
  for (const landmark of landmarks) {
    if (landmark.point) addLabel(scene, landmark.name, landmark.point[0], landmark.point[1]);
  }

  function nearestRoadDistance(x, z) {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    let nearest = Infinity;
    for (let ring = 0; ring <= 2 && !Number.isFinite(nearest); ring++) {
      for (let ox = -ring; ox <= ring; ox++) for (let oz = -ring; oz <= ring; oz++) {
        if (Math.max(Math.abs(ox), Math.abs(oz)) !== ring) continue;
        const candidates = bins.get(cellKey(cx + ox, cz + oz));
        if (!candidates) continue;
        for (const index of candidates) {
          const segment = roadSegments[index];
          const vx = segment.bx - segment.ax;
          const vz = segment.bz - segment.az;
          const denom = vx * vx + vz * vz || 1;
          const t = THREE.MathUtils.clamp(((x - segment.ax) * vx + (z - segment.az) * vz) / denom, 0, 1);
          const dx = x - (segment.ax + vx * t);
          const dz = z - (segment.az + vz * t);
          nearest = Math.min(nearest, Math.hypot(dx, dz));
        }
      }
    }
    return nearest;
  }

  function roadClearance(x, z) {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    let nearest = Infinity;
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      const candidates = bins.get(cellKey(cx + ox, cz + oz));
      if (!candidates) continue;
      for (const index of candidates) {
        const { ax, az, bx, bz, halfWidth } = roadSegments[index];
        const vx = bx - ax;
        const vz = bz - az;
        const t = THREE.MathUtils.clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
        nearest = Math.min(nearest, Math.hypot(x - ax - vx * t, z - az - vz * t) - halfWidth);
      }
    }
    return nearest;
  }

  const bridge = getBridgeCrossing(data.roads);
  const bridgeSin = bridge ? Math.sin(bridge.bearing) : 0;
  const bridgeCos = bridge ? Math.cos(bridge.bearing) : 1;
  let afterDark = false;

  function bridgeRailAt(x, z, radius) {
    if (!bridge) return false;
    const dx = x - bridge.x, dz = z - bridge.z;
    const along = dx * bridgeSin + dz * bridgeCos;
    const lateral = dx * bridgeCos - dz * bridgeSin;
    return Math.abs(along) < bridge.length * 0.46 + radius
      && Math.abs(Math.abs(lateral) - (bridge.width * 0.5 + 0.28)) < radius + 0.115;
  }
  const street = addPuneStreetDetail(scene, data.roads, data.route, getPoint(0.02), buildingAt, roadClearance, bridge);
  const setAfterDark = createPuneAfterDark(scene, renderer, {
    asphalt: asphalt.material, windows, street, getPoint, buildings: data.buildings || [], bridge, roadClearance,
  });

  function pedestrianPlacements(count = 18) {
    const placements = [];
    const offsets = [7, 9, 11, 13, 15, 17, 19];
    for (let index = 0; index < count; index++) {
      const t = (0.024 + (index / count) * 0.94) % 1;
      const preferredSide = index % 2 ? 1 : -1;
      let placement = null;
      for (const offset of offsets) {
        for (const side of [preferredSide, -preferredSide]) {
          const pose = getPoint(t, offset * side);
          const x = pose.point.x;
          const z = pose.point.z;
          const roadDistance = nearestRoadDistance(x, z);
          if (roadDistance < 5.5 || roadDistance > 23 || buildingAt(x, z, 0.85)) continue;
          placement = { x, z, yaw: pose.yaw + (side > 0 ? 0 : Math.PI), side, offset: offset * side, t };
          break;
        }
        if (placement) break;
      }
      if (placement) placements.push(placement);
    }
    return placements;
  }

  const mapBounds = getMapBounds(data.roads, data.buildings || []);
  return {
    route,
    routeLength,
    getPoint,
    heightAt: () => 0,
    roadWidth: 8,
    worldLimit,
    mapScale: 0.039,
    roads: data.roads,
    buildings: data.buildings || [],
    mapBounds,
    dataLicense: data.meta.dataLicense,
    createGate: () => gate,
    moveGate,
    setRouteVisible(visible) { routeLine.visible = visible; },
    setAfterDark(enabled) {
      afterDark = Boolean(enabled);
      setAfterDark(afterDark);
    },
    nearestRoadDistance,
    sweepBuildingCollision,
    sweepMovementCollision(fromX, fromZ, toX, toZ, radius) {
      return sweepBuildingCollision(fromX, fromZ, toX, toZ, radius, afterDark);
    },
    pedestrianPlacements,
    districtAt(x, z) {
      if (x > 600) return 'PUNE CAMP';
      if (x < -650) return 'DECCAN GYMKHANA';
      if (z > 650) return 'SWARGATE';
      if (z < -350) return 'DECCAN';
      return 'PUNE PETHS';
    },
  };
}
