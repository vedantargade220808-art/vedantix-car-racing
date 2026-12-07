import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetLoadingManager } from '../assets.js';

export const GARAGE_CARS = Object.freeze({
  urus: {
    name: 'LAMBORGHINI URUS', label: 'URUS', category: 'REAL MODEL · TWIN-TURBO V8', color: 0x244b38, type: 'urus',
    performance: { topSpeed: 305, zeroTo100: 3.6, idleRpm: 850, redlineRpm: 6800, gears: 8, cylinders: 8, turboCount: 2, pitch: 0.92 },
  },
  chiron: {
    name: 'BUGATTI CHIRON', label: 'CHIRON', category: 'REAL MODEL · QUAD-TURBO W16', color: 0x1648b4, type: 'chiron',
    performance: { topSpeed: 420, zeroTo100: 2.4, idleRpm: 900, redlineRpm: 6800, gears: 7, cylinders: 16, turboCount: 4, pitch: 0.76 },
  },
  comet: {
    name: 'COMET V8', label: 'COMET', category: 'TWIN-TURBO V8 · ORIGINAL', color: 0xe7473e, type: 'supercar',
    performance: { topSpeed: 320, zeroTo100: 3.5, idleRpm: 900, redlineRpm: 7800, gears: 8, cylinders: 8, turboCount: 2, pitch: 1.02 },
  },
  silver: {
    name: 'SILVER GT', label: 'SILVER GT', category: 'TURBO INLINE-6 · ORIGINAL', color: 0xc8ced0, type: 'coupe',
    performance: { topSpeed: 275, zeroTo100: 4.2, idleRpm: 800, redlineRpm: 7200, gears: 8, cylinders: 6, turboCount: 1, pitch: 1.08 },
  },
  mesa: {
    name: 'MESA XL', label: 'MESA XL', category: 'NATURALLY-ASPIRATED V8 · ORIGINAL', color: 0x202a28, type: 'suv',
    performance: { topSpeed: 235, zeroTo100: 5.2, idleRpm: 780, redlineRpm: 6200, gears: 8, cylinders: 8, turboCount: 0, pitch: 0.86 },
  },
  volt: {
    name: 'VOLT S', label: 'VOLT S', category: 'HIGH-REV V10 · ORIGINAL', color: 0xf2c834, type: 'supercar',
    performance: { topSpeed: 335, zeroTo100: 3.2, idleRpm: 950, redlineRpm: 8500, gears: 7, cylinders: 10, turboCount: 0, pitch: 1.18 },
  },
});

function part(parent, geometry, material, position, name = '') {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

function profileMesh(parent, points, width, material, name) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], index) => index ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, steps: 1, bevelEnabled: true, bevelSegments: 1, bevelThickness: 0.035, bevelSize: 0.035 });
  geometry.translate(0, 0, -width / 2);
  geometry.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  parent.add(mesh);
  return mesh;
}

const LOWER_SILHOUETTES = {
  supercar: [
    [-2.4, 0.36], [-2.15, 0.52], [-1.32, 0.64], [-0.72, 0.94], [-0.16, 1.02],
    [0.58, 0.94], [1.34, 0.68], [2.22, 0.49], [2.36, 0.36],
  ],
  coupe: [
    [-2.35, 0.37], [-2.12, 0.59], [-1.35, 0.73], [-0.64, 1.03], [0.25, 1.08],
    [0.98, 0.93], [1.58, 0.7], [2.25, 0.52], [2.36, 0.37],
  ],
  sedan: [
    [-2.38, 0.37], [-2.18, 0.6], [-1.36, 0.76], [-0.63, 1.18], [0.32, 1.2],
    [1.0, 0.92], [1.66, 0.73], [2.26, 0.53], [2.37, 0.37],
  ],
};

const carLoader = new GLTFLoader(assetLoadingManager);
carLoader.setMeshoptDecoder(MeshoptDecoder);

function alignImportedCar(imported, root, { color, frontNames, rearNames, length, materialNames, wheelSpinAxis }) {
  const fitted = new THREE.Group();
  fitted.add(imported);
  imported.updateMatrixWorld(true);
  const findAxles = names => {
    const points = [];
    imported.traverse(object => {
      if (names.includes(object.name)) points.push(object.getWorldPosition(new THREE.Vector3()));
    });
    return points;
  };
  const front = findAxles(frontNames);
  const rear = findAxles(rearNames);
  if (front.length && rear.length) {
    const frontCenter = front.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / front.length);
    const rearCenter = rear.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / rear.length);
    const axleDirection = frontCenter.sub(rearCenter);
    fitted.rotation.y = -Math.atan2(axleDirection.x, axleDirection.z);
  }
  fitted.updateMatrixWorld(true);
  let bounds = new THREE.Box3().setFromObject(fitted);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const modelLength = Math.max(dimensions.x, dimensions.z);
  if (modelLength > 0) fitted.scale.setScalar(length / modelLength);
  fitted.updateMatrixWorld(true);
  bounds = new THREE.Box3().setFromObject(fitted);
  fitted.position.set(
    -(bounds.min.x + bounds.max.x) * 0.5,
    Math.max(0, -bounds.min.y),
    -(bounds.min.z + bounds.max.z) * 0.5,
  );

  const wheelPivots = [];
  imported.traverse(object => {
    if (/^(FL|FR|RL|RR)$/.test(object.name)) wheelPivots.push({ node: object, front: object.name[0] === 'F', spinAxis: wheelSpinAxis, steerBase: object.rotation.y });
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(material => {
        if (materialNames.includes(material.name)) {
          material.color.setHex(color);
          material.roughness = 0.24;
          material.metalness = 0.48;
          material.needsUpdate = true;
        }
      });
    }
  });
  root.add(fitted);
  root.userData.modelWheels = wheelPivots;
  return fitted;
}

function attachUrusModel(root, color) {
  const fallback = new THREE.Group();
  fallback.name = 'urus-loading-fallback';
  const paint = new THREE.MeshStandardMaterial({ color: 0x252b29, roughness: 0.28, metalness: 0.42 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x223638, roughness: 0.16, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151a19, roughness: 0.72 });
  part(fallback, new THREE.BoxGeometry(2.22, 0.86, 4.68), paint, [0, 0.9, 0], 'urus-loading-body');
  part(fallback, new THREE.BoxGeometry(1.92, 0.92, 2.38), glass, [0, 1.62, -0.05], 'urus-loading-cabin');
  part(fallback, new THREE.BoxGeometry(1.98, 0.1, 2.58), dark, [0, 2.12, -0.08], 'urus-loading-roof');
  for (const x of [-1.08, 1.08]) for (const z of [-1.52, 1.52]) {
    const tire = part(fallback, new THREE.CylinderGeometry(0.46, 0.46, 0.3, 18), dark, [x, 0.48, z], 'urus-loading-tire');
    tire.rotation.z = Math.PI / 2;
  }
  root.add(fallback);

  carLoader.load('assets/vehicles/lamborghini-urus/scene.gltf', ({ scene: imported }) => {
    const fitted = alignImportedCar(imported, root, {
      color,
      frontNames: ['FL', 'FR'],
      rearNames: ['RL', 'RR'],
      length: 4.72,
      materialNames: ['WhiteCar'],
      wheelSpinAxis: 'x',
    });
    fitted.name = 'licensed-lamborghini-urus-model';
    fallback.visible = false;
    root.userData.urusReady = true;
  }, undefined, error => {
    console.error('Licensed Urus model could not load; using the local SUV fallback.', error);
  });
}

function attachChironModel(root, color) {
  const fallback = new THREE.Group();
  fallback.name = 'chiron-loading-fallback';
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.24, metalness: 0.48 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18252f, roughness: 0.13, metalness: 0.18, transparent: true, opacity: 0.92 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.66, metalness: 0.16 });
  part(fallback, new THREE.BoxGeometry(2.05, 0.76, 4.54), paint, [0, 0.78, 0], 'chiron-loading-body');
  part(fallback, new THREE.BoxGeometry(1.72, 0.68, 1.95), glass, [0, 1.39, -0.05], 'chiron-loading-cabin');
  part(fallback, new THREE.BoxGeometry(1.8, 0.09, 2.08), dark, [0, 1.75, -0.06], 'chiron-loading-roof');
  for (const x of [-1.02, 1.02]) for (const z of [-1.48, 1.48]) {
    const tire = part(fallback, new THREE.CylinderGeometry(0.43, 0.43, 0.28, 20), dark, [x, 0.43, z], 'chiron-loading-tire');
    tire.rotation.z = Math.PI / 2;
  }
  root.add(fallback);

  carLoader.load('assets/vehicles/bugatti-chiron/chiron.glb', ({ scene: imported }) => {
    const fitted = alignImportedCar(imported, root, {
      color,
      frontNames: ['wheel_FL', 'wheel_FR'],
      rearNames: ['wheel_RL', 'wheel_RR'],
      length: 4.54,
      materialNames: ['Paint'],
      wheelSpinAxis: 'z',
    });
    fitted.name = 'cc-by-bugatti-chiron-model';
    fallback.visible = false;
    root.userData.chironReady = true;
  }, undefined, error => {
    console.error('Bugatti Chiron model could not load; using the local hypercar fallback.', error);
  });
}

export function createRaceCar(scene, { color = 0xe7473e, police = false, name = 'COMET V8', type = 'supercar' } = {}) {
  const root = new THREE.Group();
  root.name = name;
  const isUrus = type === 'urus';
  const isSuv = type === 'suv' || isUrus;
  const isSedan = type === 'sedan' || police;
  const paint = new THREE.MeshStandardMaterial({ color: police ? 0xdce1dc : color, roughness: 0.27, metalness: 0.38 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17211f, roughness: 0.3, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x273e43, roughness: 0.14, metalness: 0.28, transparent: true, opacity: 0.9 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121515, roughness: 0.92 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xa7b2aa, roughness: 0.31, metalness: 0.75 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xffefbf, emissive: 0x9a6a26, emissiveIntensity: 0.45 });
  const redLamp = new THREE.MeshStandardMaterial({ color: 0xf65f50, emissive: 0x9d1e16, emissiveIntensity: 0.48 });

  if (isUrus) {
    attachUrusModel(root, color);
  } else if (type === 'chiron') {
    attachChironModel(root, color);
  } else if (isSuv) {
    // Taller, squared-off original luxury SUV silhouette.
    part(root, new THREE.BoxGeometry(2.24, 0.82, 4.78), paint, [0, 0.91, 0], 'mesa-xl-body');
    part(root, new THREE.BoxGeometry(2.12, 0.62, 1.25), paint, [0, 1.55, 1.62], 'raised-suv-hood');
    part(root, new THREE.BoxGeometry(1.92, 0.94, 2.45), glass, [0, 1.65, -0.08], 'panoramic-suv-cabin');
    part(root, new THREE.BoxGeometry(1.98, 0.13, 2.6), dark, [0, 2.18, -0.1], 'suv-roof');
    part(root, new THREE.BoxGeometry(2.28, 0.11, 0.2), dark, [0, 0.5, 2.39], 'suv-front-guard');
    for (const x of [-0.72, 0.72]) {
      part(root, new THREE.BoxGeometry(0.38, 0.11, 0.07), lamp, [x, 1.16, 2.42], 'suv-headlamp');
      part(root, new THREE.BoxGeometry(0.4, 0.15, 0.07), redLamp, [x, 1.05, -2.41], 'suv-tail-lamp');
    }
    for (const x of [-1.1, 1.1]) part(root, new THREE.BoxGeometry(0.06, 0.08, 1.35), dark, [x, 0.93, -0.1], 'suv-side-trim');
  } else {
    const silhouette = police ? LOWER_SILHOUETTES.sedan : LOWER_SILHOUETTES[type] || LOWER_SILHOUETTES.supercar;
    profileMesh(root, silhouette, type === 'coupe' ? 2.0 : 2.08, paint, `${type}-sculpted-body`);
    const cabinPoints = isSedan
      ? [[-1.4, 1.06], [-0.67, 1.68], [0.38, 1.7], [1.2, 1.08]]
      : type === 'coupe'
        ? [[-1.34, 1.01], [-0.62, 1.58], [0.34, 1.62], [1.1, 1.02]]
        : [[-1.16, 0.98], [-0.56, 1.51], [0.25, 1.54], [0.94, 0.98]];
    profileMesh(root, cabinPoints, isSedan ? 1.62 : 1.5, glass, 'tinted-glass-cabin');
    if (isSedan) {
      part(root, new THREE.BoxGeometry(1.32, 0.12, 0.92), paint, [0, 1.72, -0.17], 'sedan-roof');
    } else if (type === 'coupe') {
      part(root, new THREE.BoxGeometry(1.28, 0.1, 0.92), dark, [0, 1.61, -0.1], 'coupe-roof-glass');
    } else {
      part(root, new THREE.BoxGeometry(1.1, 0.1, 0.8), dark, [0, 1.54, -0.1], 'supercar-roof');
    }
    const hasWing = !isSedan;
    if (hasWing) {
      part(root, new THREE.BoxGeometry(0.16, 0.36, 0.1), paint, [-0.72, 1.17, -1.72], 'rear-wing-mount');
      part(root, new THREE.BoxGeometry(0.16, 0.36, 0.1), paint, [0.72, 1.17, -1.72], 'rear-wing-mount');
      part(root, new THREE.BoxGeometry(1.85, 0.13, 0.27), paint, [0, 1.36, -1.73], 'subtle-rear-wing');
    }
    for (const x of [-0.72, 0.72]) {
      part(root, new THREE.BoxGeometry(0.46, 0.085, 0.065), lamp, [x, 0.84, 2.35], 'front-headlamp');
      part(root, new THREE.BoxGeometry(0.45, 0.12, 0.065), redLamp, [x, 0.83, -2.33], 'rear-lamp');
    }
    part(root, new THREE.BoxGeometry(2.1, 0.13, 0.2), dark, [0, 0.42, 2.38], 'front-splitter');
    part(root, new THREE.BoxGeometry(1.92, 0.16, 0.2), dark, [0, 0.42, -2.38], 'rear-diffuser');
    if (type === 'supercar') {
      part(root, new THREE.BoxGeometry(1.02, 0.13, 0.07), dark, [0, 0.59, 2.38], 'wide-front-air-intake');
      for (const side of [-1, 1]) {
        part(root, new THREE.BoxGeometry(0.12, 0.27, 0.58), dark, [side * 1.01, 0.73, -0.28], 'deep-side-air-intake');
        part(root, new THREE.BoxGeometry(0.17, 0.12, 0.25), paint, [side * 0.99, 1.12, 0.48], 'aero-mirror');
        part(root, new THREE.BoxGeometry(0.055, 0.035, 0.7), dark, [side * 0.42, 0.972, 1.18], 'sculpted-hood-crease');
      }
      for (let i = 0; i < 4; i++) part(root, new THREE.BoxGeometry(1.12, 0.035, 0.12), dark, [0, 1.025, -0.48 - i * 0.21], 'rear-engine-vent');
    }
  }

  const wheels = [];
  const wheelRadius = isSuv ? 0.47 : 0.4;
  const wheelX = isSuv ? 1.11 : 1.04;
  const wheelZ = isSuv ? 1.55 : 1.48;
  if (!isUrus && type !== 'chiron') {
    for (const x of [-wheelX, wheelX]) for (const z of [-wheelZ, wheelZ]) {
      const pivot = new THREE.Group(); pivot.position.set(x, wheelRadius + 0.025, z); root.add(pivot);
      const wheel = part(pivot, new THREE.CylinderGeometry(wheelRadius, wheelRadius, isSuv ? 0.31 : 0.27, 18), rubber, [0, 0, 0], 'performance-tire'); wheel.rotation.z = Math.PI / 2;
      const hub = part(pivot, new THREE.CylinderGeometry(wheelRadius * 0.48, wheelRadius * 0.48, isSuv ? 0.33 : 0.29, 12), alloy, [0, 0, 0], 'alloy-wheel'); hub.rotation.z = Math.PI / 2;
      wheels.push({ pivot, wheel, hub, front: z > 0, radius: wheelRadius });
    }
  }

  const underglow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshBasicMaterial({ color: police ? 0x1f4dff : color, transparent: true, opacity: 0.12, depthWrite: false }));
  underglow.rotation.x = -Math.PI / 2; underglow.scale.set(0.9, 1.55, 1); underglow.position.y = 0.035; root.add(underglow);

  const sirenLights = [];
  if (police) {
    part(root, new THREE.BoxGeometry(1.0, 0.17, 0.3), dark, [0, 1.87, 0.1], 'interceptor-lightbar');
    for (const side of [-1, 1]) {
      const material = new THREE.MeshStandardMaterial({ color: side < 0 ? 0x315aff : 0xff463a, emissive: side < 0 ? 0x183bff : 0xee2014, emissiveIntensity: 0.2 });
      const light = part(root, new THREE.BoxGeometry(0.34, 0.17, 0.29), material, [side * 0.28, 1.89, 0.1], 'patrol-flasher');
      sirenLights.push({ mesh: light, material, phase: side });
    }
    const stripe = new THREE.MeshStandardMaterial({ color: 0x203c50, roughness: 0.6, metalness: 0.12 });
    for (const side of [-1, 1]) part(root, new THREE.BoxGeometry(0.055, 0.2, 1.4), stripe, [side * 1.04, 0.94, 0.03], 'unmarked-interceptor-side-stripe');
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.85, 22), new THREE.MeshBasicMaterial({ color: 0x07110e, transparent: true, opacity: 0.26, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(isSuv ? 0.95 : 0.82, 1.38, 1); shadow.position.y = 0.025; root.add(shadow);
  scene.add(root);
  return { root, wheels, sirenLights, speed: 0, steer: 0, police, type };
}

export function updateCarVisuals(car, dt, timeSeconds) {
  for (const wheel of car.wheels) {
    if (wheel.front) wheel.pivot.rotation.y = car.steer ?? 0;
    wheel.wheel.rotation.x -= (car.speed ?? 0) * dt / (wheel.radius ?? 0.4);
    wheel.hub.rotation.x -= (car.speed ?? 0) * dt / (wheel.radius ?? 0.4);
  }
  for (const light of car.sirenLights) {
    const on = Math.sin(timeSeconds * 14 + light.phase * Math.PI) > 0;
    light.material.emissiveIntensity = on ? 1.5 : 0.12;
    light.mesh.scale.y = on ? 1.25 : 0.8;
  }
  for (const wheel of car.root.userData.modelWheels || []) {
    wheel.node.rotation[wheel.spinAxis] -= (car.speed ?? 0) * dt / 0.46;
    if (wheel.front) wheel.node.rotation.y = wheel.steerBase + (car.steer ?? 0);
  }
}
