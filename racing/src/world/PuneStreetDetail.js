import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const MAJOR_ROADS = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
const CELL = 320;

function noise(x, y, z) {
  return 0.5 + Math.sin(x * 2.7 + Math.sin(z * 3.4 + y)) * Math.cos(z * 6.7 - y * 6 + Math.sin(x * 3.8)) * 0.32
    + Math.sin(z * 13.6 + y * 12 + x * 10.2) * 0.12;
}

export function addPuneAtmosphere(scene, renderer) {
  const width = 512;
  const height = 256;
  const data = new Float32Array(width * height * 4);
  const sun = new THREE.Vector3(-0.62, 0.62, 0.48).normalize();
  const zephyr = new THREE.Color(0x6a9bc2);
  const horizon = new THREE.Color(0xe2d6bb);
  const cloud = new THREE.Color(0xd2d8d8);
  const terrain = new THREE.Color(0x50574f);
  const lit = new THREE.Color(0xffc893);
  const result = new THREE.Color();
  for (let row = 0; row < height; row++) {
    const elevation = Math.PI * ((row + 0.5) / height - 0.5);
    const y = Math.sin(elevation);
    const ring = Math.cos(elevation);
    const skyFalloff = Math.pow(1 - Math.max(0, y), 3.1);
    for (let col = 0; col < width; col++) {
      const azimuth = Math.PI * 2 * ((col + 0.5) / width - 0.5);
      const x = Math.cos(azimuth) * ring;
      const z = Math.sin(azimuth) * ring;
      const sunAngle = Math.max(0, x * sun.x + y * sun.y + z * sun.z);
      if (y > 0) {
        result.copy(zephyr).lerp(horizon, skyFalloff * 0.9);
        const cloudAmount = THREE.MathUtils.smoothstep(noise(x, y * 3.8, z), 0.51, 0.84);
        result.lerp(cloud, cloudAmount * Math.min(0.74, y * 4 + 0.06));
        result.lerp(lit, 0.55 * sunAngle ** 11);
        result.multiplyScalar(1 + 2.6 * sunAngle ** 210);
      } else {
        const distant = THREE.MathUtils.smoothstep(y, -0.17, 0.01);
        const reflectionBand = 0.7 + 0.4 * noise(x * 3, y * 4, z * 3);
        result.copy(terrain).multiplyScalar(reflectionBand).lerp(horizon, distant * 0.88);
      }
      const i = (row * width + col) * 4;
      data[i] = result.r;
      data[i + 1] = result.g;
      data[i + 2] = result.b;
      data[i + 3] = 1;
    }
  }
  const sky = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.LinearSRGBColorSpace;
  sky.wrapS = THREE.RepeatWrapping;
  sky.magFilter = THREE.LinearFilter;
  sky.minFilter = THREE.LinearFilter;
  sky.needsUpdate = true;
  scene.background = sky;
  scene.fog = new THREE.Fog(0xc1c4b7, 120, 685);
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(sky).texture;
    pmrem.dispose();
  }
}

function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
}

function treeGeometry(seed) {
  const random = seeded(seed);
  const geometries = [];
  const colorGeometry = (geometry, color, spread) => {
    const unindexed = geometry.index ? geometry.toNonIndexed() : geometry;
    if (unindexed !== geometry) geometry.dispose();
    const count = unindexed.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 3) {
      const value = 1 + (random() - 0.48) * spread;
      for (let vertex = i; vertex < i + 3; vertex++) {
        colors[3 * vertex] = color.r * value;
        colors[3 * vertex + 1] = color.g * value;
        colors[3 * vertex + 2] = color.b * value;
      }
    }
    unindexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometries.push(unindexed);
  };
  const branch = (start, end, base, tip) => {
    const vector = end.clone().sub(start);
    const center = start.clone().addScaledVector(vector, 0.5);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vector.clone().normalize());
    const geometry = new THREE.CylinderGeometry(tip, base, vector.length(), 7);
    geometry.applyQuaternion(rotation);
    geometry.translate(center.x, center.y, center.z);
    colorGeometry(geometry, new THREE.Color(0x57493c), 0.44);
  };
  const foliageColors = [0x3e5939, 0x4f663e, 0x607650, 0x546644, 0x344d38].map(color => new THREE.Color(color));
  const tuft = (x, y, z, width, tall) => {
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i);
      const py = position.getY(i);
      const pz = position.getZ(i);
      const scale = 0.78 + noise(px * 1.8 + x, py + y, pz * 1.8 + z) * 0.42;
      position.setXYZ(i, x + px * scale * width, y + py * scale * tall, z + pz * scale * width);
    }
    colorGeometry(geometry, foliageColors[Math.floor(random() * foliageColors.length)], 0.25);
  };
  const fork = new THREE.Vector3(0.04, 2.12, 0);
  branch(new THREE.Vector3(0, 0, 0), fork, 0.23, 0.115);
  branch(fork, new THREE.Vector3(-0.14, 4.27, 0.08), 0.135, 0.048);
  for (let i = 0; i < 7; i++) {
    const angle = i * Math.PI * 2 / 7 + random() * 0.5;
    const radius = 1.3 + random() * 0.64;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = 3.55 + random() * 1.25;
    branch(fork, new THREE.Vector3(x, y, z), 0.09, 0.025);
    tuft(x, y + 0.38, z, 0.9 + random() * 0.55, 0.67 + random() * 0.48);
    tuft(x * 1.25, y + 0.69, z * 1.25, 0.56 + random() * 0.34, 0.54 + random() * 0.34);
  }
  tuft(-0.2, 5.3, 0, 1.6, 1.2);
  const geometry = mergeGeometries(geometries);
  geometries.forEach(part => part.dispose());
  return geometry;
}

function makeBatches(scene) {
  const groups = new Map();
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  return {
    put(geometry, material, x, y, z, sx = 1, sy = 1, sz = 1, yaw = 0, color = 0xffffff, shadows = false) {
      const key = `${geometry.id},${material.id},${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      if (!groups.has(key)) groups.set(key, { geometry, material, matrices: [], colors: [], shadows });
      const group = groups.get(key);
      transform.position.set(x, y, z);
      transform.scale.set(sx, sy, sz);
      transform.rotation.y = yaw;
      transform.updateMatrix();
      group.matrices.push(transform.matrix.clone());
      group.colors.push(color);
    },
    addToScene() {
      for (const { geometry, material, matrices, colors, shadows } of groups.values()) {
        const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
        const tinted = colors.some(color => color !== 0xffffff);
        matrices.forEach((matrix, i) => {
          mesh.setMatrixAt(i, matrix);
          if (tinted) mesh.setColorAt(i, tint.set(colors[i]));
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = shadows;
        mesh.receiveShadow = true;
        mesh.name = 'Pune street details';
        scene.add(mesh);
      }
    },
  };
}

function makeWayfindingLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const context = canvas.getContext('2d');
  context.fillStyle = '#215c52';
  context.fillRect(0, 0, 512, 192);
  context.strokeStyle = '#e5efdf';
  context.lineWidth = 5;
  context.strokeRect(8, 8, 496, 176);
  context.fillStyle = '#f4f5e8';
  context.textAlign = 'center';
  context.font = 'bold 62px Arial, sans-serif';
  context.fillText('DECCAN', 256, 85);
  context.font = 'bold 39px Arial, sans-serif';
  context.fillText('BUS STOP', 256, 150);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.52, side: THREE.DoubleSide });
}

export function addPuneStreetDetail(scene, roads, route, spawn, buildingAt, roadClearance, bridge) {
  const random = seeded(4211);
  const batch = makeBatches(scene);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cylinder = new THREE.CylinderGeometry(0.5, 0.55, 1, 8);
  const flatPanel = new THREE.PlaneGeometry(1, 1);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xdedcc7, roughness: 0.72 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.49, metalness: 0.48 });
  const canopy = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, vertexColors: true, envMapIntensity: 0.44 });
  const bulb = new THREE.MeshStandardMaterial({ color: 0xffe4aa, emissive: 0xffbb74, emissiveIntensity: 0.8 });
  const trees = [treeGeometry(717), treeGeometry(68), treeGeometry(1989)];
  const skySign = makeWayfindingLabel();
  const lamps = [];
  const spawnFront = new THREE.Vector2(spawn.tangent.x, spawn.tangent.z);
  const spawnRight = new THREE.Vector2(spawnFront.y, -spawnFront.x);
  const spawnPoint = new THREE.Vector2(spawn.point.x, spawn.point.z);
  const bridgeSin = Math.sin(bridge?.bearing ?? 0);
  const bridgeCos = Math.cos(bridge?.bearing ?? 0);
  const occupied = new Set();
  const reserve = (x, z, spacing) => {
    const key = `${spacing},${Math.floor(x / spacing)},${Math.floor(z / spacing)}`;
    if (occupied.has(key)) return false;
    occupied.add(key);
    return true;
  };
  const addTree = (x, z, size) => {
    if (bridge) {
      const dx = x - bridge.x;
      const dz = z - bridge.z;
      if (Math.abs(dx * bridgeSin + dz * bridgeCos) < bridge.waterLength * 0.5 + 1.1
        && Math.abs(dx * bridgeCos - dz * bridgeSin) < bridge.waterWidth * 0.5) return;
    }
    if (!reserve(x, z, 11)) return;
    const tree = trees[Math.floor(random() * trees.length)];
    batch.put(tree, canopy, x, 0.04, z, size, size, size, 2 * Math.PI * random(), 0xffffff, true);
    batch.put(cylinder, concrete, x, 0.047, z, 1.7, 0.19, 1.7, 0, 0x81746a);
  };
  const addLamp = (x, z, yaw) => {
    if (!reserve(x, z, 17)) return;
    lamps.push({ x, z, yaw });
    const ox = Math.sin(yaw);
    const oz = Math.cos(yaw);
    batch.put(cylinder, metal, x, 3.43, z, 0.13, 6.86, 0.13, yaw, 0x5a6361, true);
    batch.put(cylinder, concrete, x, 0.23, z, 0.25, 0.46, 0.25, yaw, 0x64665c);
    batch.put(box, metal, x + ox * 0.46, 6.8, z + oz * 0.46, 0.1, 0.1, 1.02, yaw, 0x62675f);
    batch.put(box, metal, x + ox * 1.05, 6.75, z + oz * 1.05, 0.34, 0.14, 0.56, yaw, 0x515950);
    batch.put(box, bulb, x + ox * 1.05, 6.663, z + oz * 1.05, 0.26, 0.025, 0.43, yaw);
  };
  const addShelter = (x, z, yaw) => {
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const prop = (geometry, material, side, height, depth, sx, sy, sz, color, shadows = false) => {
      batch.put(geometry, material, x + rx * side + fx * depth, height, z + rz * side + fz * depth, sx, sy, sz, yaw, color, shadows);
    };
    prop(box, concrete, 0, 0.07, 0, 6.7, 0.25, 3.35, 0x8e8580);
    prop(box, concrete, 0, 0.154, 0.92, 6.6, 0.09, 0.34, 0xbaa872);
    for (const side of [-2.55, 2.55]) {
      for (const depth of [-0.68, 0.68]) prop(box, metal, side, 1.43, depth, 0.11, 2.7, 0.11, 0x3c5253, true);
      prop(box, metal, side * 0.73, 0.41, -0.34, 0.12, 0.52, 0.34, 0x3c5253);
      prop(box, metal, side * 0.73, 0.78, -0.6, 0.12, 0.8, 0.1, 0x3c5253);
    }
    prop(box, metal, 0, 2.76, 0, 5.55, 0.12, 1.71, 0x426665, true);
    prop(box, bulb, 0, 2.626, 0, 3.75, 0.07, 0.12, 0xffffff);
    prop(box, concrete, 0, 0.67, -0.34, 4.35, 0.1, 0.51, 0x746a56);
    prop(box, concrete, 0, 0.93, -0.62, 4.35, 0.24, 0.09, 0x746a56);
    prop(box, metal, 0, 2.53, 0.79, 2.58, 0.42, 0.08, 0x234c42);
    prop(flatPanel, skySign, 0, 2.53, 0.838, 2.55, 0.4, 1, 0xffffff);
  };

  let shelterPlaced = false;
  for (const distance of [14, 20, 27, 9]) {
    for (const side of [-1, 1]) {
      for (const offset of [6.5, 8, 10.5, 13]) {
        const point = spawnPoint.clone().addScaledVector(spawnFront, distance).addScaledVector(spawnRight, side * offset);
        if (roadClearance(point.x, point.y) < 1.75 || buildingAt(point.x, point.y, 3.9)) continue;
        addShelter(point.x, point.y, spawn.yaw - side * Math.PI / 2);
        const behind = point.clone().addScaledVector(spawnRight, side * 3.8);
        if (roadClearance(behind.x, behind.y) > 2.8 && !buildingAt(behind.x, behind.y, 2.8)) addTree(behind.x, behind.y, 1.23);
        shelterPlaced = true;
        break;
      }
      if (shelterPlaced) break;
    }
    if (shelterPlaced) break;
  }

  for (const advance of [-14, 1, 18, 33, 51, 70, 91]) {
    const along = spawnPoint.clone().addScaledVector(spawnFront, advance);
    for (const side of [-1, 1]) {
      for (const offset of [4.5, 6.5, 9.5, 13, 16.5]) {
        const x = along.x + spawnRight.x * side * offset;
        const z = along.y + spawnRight.y * side * offset;
        if (roadClearance(x, z) < 0.78 || buildingAt(x, z, 1)) continue;
        addLamp(x, z, spawn.yaw - side * Math.PI / 2);
        const tx = x + spawnRight.x * side * 3.2;
        const tz = z + spawnRight.y * side * 3.2;
        if (roadClearance(tx, tz) > 2.6 && !buildingAt(tx, tz, 2.4)) addTree(tx, tz, 0.95 + random() * 0.35);
        break;
      }
    }
  }

  // Keep most geometry and props within sight of the playable loop.
  const routeCells = new Set();
  for (const [x, z] of route) routeCells.add(`${Math.floor(x / 96)},${Math.floor(z / 96)}`);
  const isNearRoute = (x, z) => {
    const cx = Math.floor(x / 96);
    const cz = Math.floor(z / 96);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      if (routeCells.has(`${cx + ox},${cz + oz}`)) return true;
    }
    return false;
  };
  for (const road of roads) {
    if (!road.driveable || !MAJOR_ROADS.has(road.class) || road.width < 6) continue;
    let lengthAlong = 0;
    let nextLamp = 5 + random() * 21;
    const half = road.width * 0.5;
    for (let i = 1; i < road.points.length; i++) {
      const [ax, az] = road.points[i - 1];
      const [bx, bz] = road.points[i];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 0.2) continue;
      const dx = (bx - ax) / length;
      const dz = (bz - az) / length;
      const yaw = Math.atan2(dx, dz);
      const x = (ax + bx) * 0.5;
      const z = (az + bz) * 0.5;
      if (isNearRoute(x, z)) {
        for (const side of [-1, 1]) {
          const rx = dz * side;
          const rz = -dx * side;
          const curbX = x + rx * (half + 0.16);
          const curbZ = z + rz * (half + 0.16);
          const walkX = x + rx * (half + 0.87);
          const walkZ = z + rz * (half + 0.87);
          if (length > 5 && roadClearance(curbX, curbZ) > 0.08 && !buildingAt(walkX, walkZ, 0.67)) {
            const span = Math.min(length - 0.9, 45);
            batch.put(box, concrete, curbX, 0.055, curbZ, 0.28, 0.16, span, yaw, 0xa49d8b);
            batch.put(box, concrete, walkX, 0.039, walkZ, 1.34, 0.15, span, yaw, 0x938a77);
          }
        }
        if (road.width >= 7 && length > 12 && random() < 0.1 && reserve(x, z, 65)) {
          for (let across = -half + 0.95; across <= half - 0.7; across += 1.08) {
            batch.put(box, paint, x + dz * across, 0.073, z - dx * across, 0.56, 0.014, 2.6, yaw, 0xe4e0ce);
          }
        }
      }
      while (nextLamp < lengthAlong + length) {
        const distance = nextLamp - lengthAlong;
        nextLamp += 32 + random() * 12;
        if (distance < 2 || length - distance < 2 || !isNearRoute(x, z)) continue;
        const side = random() < 0.5 ? 1 : -1;
        const rx = dz * side;
        const rz = -dx * side;
        const px = ax + dx * distance + rx * (half + 1.15);
        const pz = az + dz * distance + rz * (half + 1.15);
        if (roadClearance(px, pz) < 0.68 || buildingAt(px, pz, 0.45)) continue;
        addLamp(px, pz, yaw - side * Math.PI / 2);
        const tx = px + rx * 2.5 + dx * (4 + random() * 5);
        const tz = pz + rz * 2.5 + dz * (4 + random() * 5);
        if (roadClearance(tx, tz) > 2.15 && !buildingAt(tx, tz, 2.6)) addTree(tx, tz, 0.78 + random() * 0.52);
      }
      lengthAlong += length;
    }
  }
  batch.addToScene();
  return {
    lamps,
    setAfterDark(enabled) {
      bulb.emissiveIntensity = enabled ? 2.3 : 0.8;
      skySign.emissive.set(enabled ? 0x778d79 : 0x000000);
      skySign.emissiveMap = skySign.map;
      skySign.needsUpdate = true;
    },
  };
}
