import * as THREE from 'three';

const NIGHT_STOREFRONTS = [
  { t: 0.0215, name: 'TEA CORNER', caption: 'KATTA CHAI', neon: '#9cfcc4', ink: '#0a2a24' },
  { t: 0.0305, name: 'HOT SNACKS', caption: 'LATE NIGHT KITCHEN', neon: '#ffbe82', ink: '#311f26' },
  { t: 0.066, name: 'BIKE REPAIRS', caption: 'CITY CYCLE WORKS', neon: '#8ddddf', ink: '#152b36' },
  { t: 0.17, name: 'BOOKSHOP', caption: 'BOOK CORNER', neon: '#f3c4f2', ink: '#312337' },
  { t: 0.3, name: 'FLORIST', caption: 'GULMOHAR FLOWERS', neon: '#ffc381', ink: '#30242a' },
  { t: 0.46, name: 'TEA CORNER', caption: 'KATTA CHAI', neon: '#9cfcc4', ink: '#0b2825' },
  { t: 0.61, name: 'HOT SNACKS', caption: 'LATE NIGHT KITCHEN', neon: '#ffbb82', ink: '#311f26' },
  { t: 0.79, name: 'BOOKSHOP', caption: 'BOOK CORNER', neon: '#e4c6ff', ink: '#2c2237' },
  { t: 0.92, name: 'FLORIST', caption: 'GULMOHAR FLOWERS', neon: '#ffca8c', ink: '#312329' },
];

export function getBridgeCrossing(roads) {
  const bridge = roads.find(road => road.name === 'Baba Bhide Bridge');
  if (!bridge || bridge.points.length < 2) return null;
  const [ax, az] = bridge.points[0];
  const [bx, bz] = bridge.points.at(-1);
  const length = Math.hypot(bx - ax, bz - az);
  return {
    x: (ax + bx) * 0.5, z: (az + bz) * 0.5, length, width: bridge.width,
    bearing: Math.atan2(bx - ax, bz - az), waterLength: length * 0.81, waterWidth: 500,
  };
}

function createNightSky() {
  const width = 512;
  const height = 256;
  const data = new Float32Array(width * height * 4);
  const upper = new THREE.Color(0x0a152d);
  const horizon = new THREE.Color(0x34465a);
  const clouds = new THREE.Color(0x4e526b);
  const town = new THREE.Color(0x726164);
  const moonlight = new THREE.Color(0xabc9ff);
  const earth = new THREE.Color(0x1b2334);
  const moon = new THREE.Vector3(0.65, 0.34, 0.69).normalize();
  const color = new THREE.Color();
  for (let y = 0; y < height; y++) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    const up = Math.sin(elevation);
    const ring = Math.cos(elevation);
    const horizonFade = Math.exp(-Math.abs(up) * 9);
    for (let x = 0; x < width; x++) {
      const azimuth = ((x + 0.5) / width - 0.5) * Math.PI * 2;
      const east = Math.cos(azimuth) * ring;
      const south = Math.sin(azimuth) * ring;
      const glow = Math.max(0, east * moon.x + up * moon.y + south * moon.z);
      if (up >= 0) {
        color.copy(upper).lerp(horizon, horizonFade);
        const cityGlow = Math.max(0, Math.cos(azimuth - 1.1));
        color.lerp(town, horizonFade * cityGlow * 0.39);
        const haze = Math.sin(azimuth * 4 + elevation * 21 + Math.sin(azimuth * 3)) * Math.cos(azimuth * 8 - elevation * 14);
        color.lerp(clouds, THREE.MathUtils.smoothstep(haze, 0.18, 0.95) * Math.exp(-up * 4) * 0.41);
        color.lerp(moonlight, glow ** 50 * 0.36);
        color.multiplyScalar(1 + glow ** 13000 * 10);
        const star = (Math.imul(x + 359, 2246822519) ^ Math.imul(y + 431, 3266489917)) >>> 0;
        if (up > 0.16 && star % 1627 === 0) color.lerp(moonlight, 0.06 + (star % 83) / 650);
      } else {
        color.copy(earth).lerp(horizon, horizonFade * 0.89);
      }
      const index = (y * width + x) * 4;
      data[index] = color.r;
      data[index + 1] = color.g;
      data[index + 2] = color.b;
      data[index + 3] = 1;
    }
  }
  const sky = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.LinearSRGBColorSpace;
  sky.wrapS = THREE.RepeatWrapping;
  sky.magFilter = THREE.LinearFilter;
  sky.minFilter = THREE.LinearFilter;
  sky.needsUpdate = true;
  return sky;
}

function makeReflectanceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const pattern = context.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = (x + 0.5) / 64 - 1;
    const v = (y + 0.5) / 64 - 1;
    const index = (y * 128 + x) * 4;
    const distance = Math.min(1, Math.sqrt(u * u + v * v));
    const ripple = Math.cos(v * 120 + Math.cos(u * 36) * 0.9) * Math.sin(u * 186 + v * 18);
    const gravel = (((Math.imul(x, 2246822519) ^ Math.imul(y, 3266489917)) >>> 0) & 255) / 255;
    pattern.data[index] = pattern.data[index + 1] = pattern.data[index + 2] = 255;
    pattern.data[index + 3] = (1 - distance) ** 2 * (161 + ripple * 38 + gravel * 47);
  }
  context.putImageData(pattern, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

function addStreetLightPools(group, lamps) {
  const tiles = new Map();
  for (const lamp of lamps) {
    const key = `${Math.floor(lamp.x / 250)},${Math.floor(lamp.z / 250)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(lamp);
  }
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map: makeReflectanceTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    opacity: 0.45, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const color = new THREE.Color();
  const fixture = new THREE.Object3D();
  for (const samples of tiles.values()) {
    const pools = new THREE.InstancedMesh(geometry, material, samples.length * 2);
    for (const [i, lamp] of samples.entries()) {
      const sin = Math.sin(lamp.yaw);
      const cos = Math.cos(lamp.yaw);
      const warm = i % 6 !== 2;
      fixture.position.set(lamp.x + sin * 3.4, 0.059, lamp.z + cos * 3.4);
      fixture.rotation.y = lamp.yaw;
      fixture.scale.set(13.8, 1, 8.1);
      fixture.updateMatrix();
      pools.setMatrixAt(i * 2, fixture.matrix);
      pools.setColorAt(i * 2, color.set(warm ? 0xb97c48 : 0x587caa));
      fixture.position.set(lamp.x + sin * 4.4, 0.060, lamp.z + cos * 4.4);
      fixture.rotation.y = lamp.yaw + Math.PI / 2;
      fixture.scale.set(2.1, 1, 12.8);
      fixture.updateMatrix();
      pools.setMatrixAt(i * 2 + 1, fixture.matrix);
      pools.setColorAt(i * 2 + 1, color.set(warm ? 0xd59955 : 0x759bc0));
    }
    pools.computeBoundingSphere();
    pools.name = 'Streetlamp reflections';
    group.add(pools);
  }
  return { geometry, material };
}

function drawShopSign(branding) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = branding.ink;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.lineWidth = 2;
  context.strokeStyle = branding.neon;
  context.shadowBlur = 10;
  context.shadowColor = branding.neon;
  context.strokeRect(11, 10, 490, 139);
  context.fillStyle = branding.neon;
  context.textAlign = 'center';
  context.font = 'bold 66px Arial, sans-serif';
  context.fillText(branding.name, 256, 85, 445);
  context.font = 'bold 21px Arial, sans-serif';
  context.fillText(branding.caption, 256, 122);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.DoubleSide });
}

function findFacade(samples, buildings, used) {
  let best = null;
  for (const { position, approach } of samples) {
    for (const building of buildings) {
      const points = building.points;
      if (used.has(building) || !points || points.length < 3 || building.height < 3.3) continue;
      if (!points.some(([x, z]) => Math.hypot(x - position.x, z - position.z) < 28)) continue;
      let area = 0;
      for (let i = 0; i < points.length; i++) {
        const [x1, z1] = points[i];
        const [x2, z2] = points[(i + 1) % points.length];
        area += x1 * z2 - x2 * z1;
      }
      for (let i = 0; i < points.length; i++) {
        const [ax, az] = points[i];
        const [bx, bz] = points[(i + 1) % points.length];
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 5) continue;
        const dx = (bx - ax) / length;
        const dz = (bz - az) / length;
        const normalX = area >= 0 ? dz : -dz;
        const normalZ = area >= 0 ? -dx : dx;
        const t = THREE.MathUtils.clamp((position.x - ax) * dx + (position.z - az) * dz, 2.5, length - 2.5);
        const x = ax + dx * t;
        const z = az + dz * t;
        const facingStreet = (position.x - x) * normalX + (position.z - z) * normalZ;
        const facingApproach = (approach.x - x) * normalX + (approach.z - z) * normalZ;
        if (facingStreet < 2 || facingApproach < 1.5) continue;
        const distance = Math.hypot(position.x - x, position.z - z);
        if (distance > 30) continue;
        const approachAngle = facingApproach / Math.hypot(approach.x - x, approach.z - z);
        const score = distance + (1 - approachAngle) * 11;
        if (!best || score < best.score) best = { building, x, z, nx: normalX, nz: normalZ, length, score };
      }
    }
  }
  return best;
}

function addStorefronts(group, getPoint, buildings, reflections) {
  const used = new Set();
  const rectangle = new THREE.PlaneGeometry(1, 1);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const frame = new THREE.MeshStandardMaterial({ color: 0x2a2b32, roughness: 0.53, metalness: 0.46 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffcf8e, toneMapped: false });
  const display = new THREE.MeshBasicMaterial({ color: 0xa98150 });
  for (const branding of NIGHT_STOREFRONTS) {
    const approach = getPoint(branding.t === 0.0215 ? 0.02 : branding.t - 0.003).point;
    const samples = [-0.0007, 0, 0.0009].map(delta => ({ position: getPoint(branding.t + delta).point, approach }));
    const facade = findFacade(samples, buildings, used);
    if (!facade) continue;
    used.add(facade.building);
    const { x, z, nx, nz, length } = facade;
    const storefront = new THREE.Group();
    storefront.position.set(x + nx * 0.06, 0, z + nz * 0.06);
    storefront.rotation.y = Math.atan2(nx, nz);
    storefront.name = branding.caption;
    const put = (geometry, material, x, y, z, sx, sy, sz = 1) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      storefront.add(mesh);
      return mesh;
    };
    const span = Math.min(4.85, length - 0.15);
    put(box, frame, 0, 2.73, 0.18, span + 0.1, 0.97, 0.37);
    put(rectangle, drawShopSign(branding), 0, 2.73, 0.37, span, 0.87);
    put(box, frame, 0, 1.14, 0.08, span, 2.17, 0.12);
    put(rectangle, display, 0, 1.22, 0.147, span - 0.38, 1.56);
    for (const x of [-span * 0.23, span * 0.23]) put(box, frame, x, 1.23, 0.17, 0.066, 1.58, 0.04);
    put(box, frame, 0, 0.73, 0.18, span - 0.37, 0.23, 0.035);
    put(box, lamp, 0, 2.2, 0.175, span - 0.25, 0.046, 0.035);
    group.add(storefront);

    const reflectMaterial = reflections.material.clone();
    reflectMaterial.color.set(branding.neon);
    reflectMaterial.opacity = 0.45;
    const reflection = new THREE.Mesh(reflections.geometry, reflectMaterial);
    reflection.position.set(x + nx * 5.2, 0.061, z + nz * 5.2);
    reflection.rotation.y = storefront.rotation.y;
    reflection.scale.set(span * 0.96, 1, 11.1);
    reflection.name = `${branding.caption} reflection`;
    group.add(reflection);
  }
}

function addRelayCorridor(group, getPoint, existing, roadClearance) {
  const lamps = [];
  for (let i = 0; i < 44; i++) {
    const t = 0.0428 + i * 0.00172;
    const side = i % 2 ? -1 : 1;
    const pose = getPoint(t, side * 5.6);
    const { x, z } = pose.point;
    if (side < 0 && t > 0.064 && t < 0.068) continue;
    if (roadClearance(x, z) < 0.45 || existing.some(lamp => Math.hypot(x - lamp.x, z - lamp.z) < 15)) continue;
    lamps.push({ x, z, yaw: pose.yaw - side * Math.PI / 2 });
  }

  const tube = new THREE.CylinderGeometry(0.55, 0.68, 1, 7);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const metal = new THREE.MeshStandardMaterial({ color: 0x515760, roughness: 0.62, metalness: 0.38 });
  const housing = new THREE.MeshStandardMaterial({ color: 0x383c49, roughness: 0.51 });
  const luminous = new THREE.MeshBasicMaterial({ color: 0xffe4b6, toneMapped: false });
  const posts = new THREE.InstancedMesh(tube, metal, lamps.length);
  const arms = new THREE.InstancedMesh(box, metal, lamps.length);
  const fixtures = new THREE.InstancedMesh(box, housing, lamps.length);
  const bulbs = new THREE.InstancedMesh(box, luminous, lamps.length);
  const part = new THREE.Object3D();
  for (const [i, lamp] of lamps.entries()) {
    const sin = Math.sin(lamp.yaw);
    const cos = Math.cos(lamp.yaw);
    part.rotation.y = lamp.yaw;
    part.position.set(lamp.x, 3.13, lamp.z);
    part.scale.set(0.13, 6.25, 0.13);
    part.updateMatrix();
    posts.setMatrixAt(i, part.matrix);
    part.position.set(lamp.x + sin * 0.65, 6.2, lamp.z + cos * 0.65);
    part.scale.set(0.1, 0.085, 1.4);
    part.updateMatrix();
    arms.setMatrixAt(i, part.matrix);
    part.position.set(lamp.x + sin * 1.3, 6.15, lamp.z + cos * 1.3);
    part.scale.set(0.34, 0.15, 0.58);
    part.updateMatrix();
    fixtures.setMatrixAt(i, part.matrix);
    part.position.y = 6.066;
    part.scale.set(0.28, 0.025, 0.51);
    part.updateMatrix();
    bulbs.setMatrixAt(i, part.matrix);
  }
  group.add(posts, arms, fixtures, bulbs);
  return lamps;
}

function makeWaterTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const pattern = context.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const u = x * Math.PI * 2 / canvas.width;
    const v = y * Math.PI * 2 / canvas.height;
    const wave = Math.sin(v * 9 + Math.cos(u * 3) * 0.56) * 0.38 + Math.sin(u * 5 + v * 21) * 0.16;
    const shade = 121 + wave * 61;
    const index = (y * canvas.width + x) * 4;
    pattern.data[index] = shade;
    pattern.data[index + 1] = shade + 6;
    pattern.data[index + 2] = shade + 10;
    pattern.data[index + 3] = 255;
  }
  context.putImageData(pattern, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(13, 5);
  texture.anisotropy = 8;
  return texture;
}

function addBridgeScenery(group, bridge) {
  if (!bridge) return;
  const { length } = bridge;
  const crossing = new THREE.Group();
  crossing.name = 'Baba Bhide Bridge';
  crossing.position.set(bridge.x, 0, bridge.z);
  crossing.rotation.y = bridge.bearing;

  const water = new THREE.PlaneGeometry(bridge.waterWidth, bridge.waterLength);
  water.rotateX(-Math.PI / 2);
  const rippleTexture = makeWaterTexture();
  const surface = new THREE.Mesh(water, new THREE.MeshStandardMaterial({
    color: 0x223e52, roughness: 0.32, metalness: 0.52, envMapIntensity: 0.7,
    emissive: 0x20374b, emissiveMap: rippleTexture, bumpMap: rippleTexture, bumpScale: 0.046,
  }));
  surface.position.y = -0.029;
  crossing.add(surface);

  const box = new THREE.BoxGeometry(1, 1, 1);
  const barrier = new THREE.MeshStandardMaterial({ color: 0x7d8089, roughness: 0.86 });
  const reflector = new THREE.MeshBasicMaterial({ color: 0x9bcdde });
  const count = Math.floor(length * 0.94 / 4);
  const posts = new THREE.InstancedMesh(box, barrier, count * 2);
  const reflectors = new THREE.InstancedMesh(box, reflector, count * 2);
  const matrix = new THREE.Matrix4();
  for (const [i, side] of [-1, 1].entries()) {
    const offset = side * (bridge.width * 0.5 + 0.28);
    const rail = new THREE.Mesh(box, barrier);
    rail.position.set(offset, 0.38, 0);
    rail.scale.set(0.19, 0.19, length * 0.92);
    crossing.add(rail);
    for (let j = 0; j < count; j++) {
      const at = (j / (count - 1) - 0.5) * length * 0.92;
      matrix.makeScale(0.23, 0.53, 0.23).setPosition(offset, 0.28, at);
      posts.setMatrixAt(i * count + j, matrix);
      matrix.makeScale(0.25, 0.038, 0.25).setPosition(offset, 0.547, at);
      reflectors.setMatrixAt(i * count + j, matrix);
    }
  }
  crossing.add(posts, reflectors);
  group.add(crossing);
}

function lightOpening(scene, lamps, spawn) {
  const nearby = lamps.map(lamp => ({ lamp, distance: Math.hypot(lamp.x - spawn.x, lamp.z - spawn.z) }))
    .filter(entry => entry.distance < 49).sort((a, b) => a.distance - b.distance).slice(0, 3);
  for (const { lamp } of nearby) {
    const light = new THREE.PointLight(0xe6ac74, 58, 17, 2.0);
    light.position.set(lamp.x + Math.sin(lamp.yaw) * 1.2, 6.35, lamp.z + Math.cos(lamp.yaw) * 1.2);
    scene.add(light);
  }
}

export function createPuneAfterDark(scene, renderer, { asphalt, windows, street, getPoint, buildings, bridge, roadClearance }) {
  const day = { background: scene.background, environment: scene.environment, fog: scene.fog, wetness: asphalt.clearcoat };
  const night = new THREE.Group();
  night.name = 'Pune after dark';
  night.visible = false;
  scene.add(night);
  const fog = new THREE.Fog(0x344457, 64, 480);
  let enabled = false;
  let sky = null;
  let environment = null;
  return function setAfterDark(next) {
    if (Boolean(next) === enabled) return;
    enabled = Boolean(next);
    if (enabled && !sky) {
      sky = createNightSky();
      if (renderer) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        environment = pmrem.fromEquirectangular(sky).texture;
        pmrem.dispose();
      }
      addBridgeScenery(night, bridge);
      const relayLamps = addRelayCorridor(night, getPoint, street.lamps, roadClearance);
      const lamps = [...street.lamps, ...relayLamps];
      const reflections = addStreetLightPools(night, lamps);
      addStorefronts(night, getPoint, buildings, reflections);
      lightOpening(night, lamps, getPoint(0.045).point);
    }
    night.visible = enabled;
    windows.visible = enabled;
    scene.background = enabled ? sky : day.background;
    scene.environment = enabled ? environment : day.environment;
    scene.fog = enabled ? fog : day.fog;
    asphalt.clearcoat = enabled ? 0.34 : day.wetness;
    street.setAfterDark(enabled);
  };
}
