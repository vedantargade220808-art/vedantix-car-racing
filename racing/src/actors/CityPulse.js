import * as THREE from 'three';

const cyan = 0x69ffe7;
const pale = 0xd7fff7;
const chargeTime = 1.05;
const pulseRange = 30;
const pulseSpeed = 66;
const localForward = new THREE.Vector3(0, 0, 1);
const reticle = new THREE.Vector2();
const torso = [
  { height: 0.48, radius: 0.26 },
  { height: 0.98, radius: 0.38 },
  { height: 1.48, radius: 0.24 },
];

function addMesh(parent, geometry, material, position = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position);
  parent.add(object);
  return object;
}

function glowMaterial(color) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
}

function createBurst(scene) {
  const root = new THREE.Group();
  const core = glowMaterial(pale);
  const halo = glowMaterial(cyan);
  const impact = glowMaterial(cyan);
  const point = addMesh(root, new THREE.SphereGeometry(0.045, 10, 8), core);
  const trail = addMesh(root, new THREE.CylinderGeometry(0.028, 0.003, 1, 8, 1, true), halo);
  trail.geometry.rotateX(Math.PI / 2);
  const sheath = addMesh(root, new THREE.TorusGeometry(0.095, 0.018, 6, 14), halo);
  const ring = addMesh(root, new THREE.TorusGeometry(0.38, 0.017, 6, 24), impact);
  const ringCross = addMesh(root, new THREE.TorusGeometry(0.26, 0.013, 5, 16), impact);
  ringCross.rotation.x = Math.PI / 2.6;
  root.visible = false;
  scene.add(root);
  return {
    root, core, halo, impact, point, trail, sheath, ring, ringCross,
    from: new THREE.Vector3(), to: new THREE.Vector3(), direction: new THREE.Vector3(),
    age: 0, travelTime: 0, distance: 0, active: false, target: null, onHit: null,
  };
}

function addCasing(parent, material, trim) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.16, 0.09);
  shape.lineTo(0.09, 0.09);
  shape.lineTo(0.16, 0.055);
  shape.lineTo(0.14, 0.018);
  shape.lineTo(0.015, 0.016);
  shape.lineTo(-0.025, -0.15);
  shape.lineTo(-0.105, -0.15);
  shape.lineTo(-0.11, -0.012);
  shape.lineTo(-0.16, 0.018);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.057, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.009, bevelSegments: 2, steps: 1,
  });
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(0.029, 0, 0);
  const casing = addMesh(parent, geometry, material);
  casing.castShadow = true;
  const grip = addMesh(parent, new THREE.BoxGeometry(0.072, 0.058, 0.071), trim, [0, -0.112, -0.062]);
  grip.rotation.x = -0.22;
}

export class CityPulse {
  constructor(scene, hand) {
    this.capacity = 6;
    this.charges = this.capacity;
    this.rechargeRemaining = 0;
    this.cooldown = 0;
    this.time = 0;
    this.burstIndex = 0;
    this.device = new THREE.Group();
    this.device.name = 'Arc capsule projector';
    this.device.position.y = 0.048;
    const shell = new THREE.MeshStandardMaterial({ color: 0x1e2837, roughness: 0.34, metalness: 0.58 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xe5934b, roughness: 0.63, metalness: 0.24 });
    const conductor = new THREE.MeshStandardMaterial({ color: 0x167b79, roughness: 0.26, metalness: 0.4, emissive: 0x2adfc6, emissiveIntensity: 0.55 });
    this.chargeMaterial = conductor;
    addCasing(this.device, shell, accent);
    this.chargeRings = new THREE.Group();
    this.chargeRings.position.set(0, 0.054, 0.151);
    this.device.add(this.chargeRings);
    addMesh(this.chargeRings, new THREE.TorusGeometry(0.053, 0.009, 8, 22), conductor);
    addMesh(this.chargeRings, new THREE.TorusGeometry(0.048, 0.007, 7, 20), accent, [0, 0, 0.056]);
    addMesh(this.chargeRings, new THREE.IcosahedronGeometry(0.034, 1), conductor, [0, 0, 0.027]);
    for (const side of [-1, 1]) {
      const fin = addMesh(this.device, new THREE.BoxGeometry(0.024, 0.021, 0.11), shell, [side * 0.043, 0.055, 0.151]);
      fin.rotation.y = side * 0.12;
      addMesh(this.device, new THREE.BoxGeometry(0.005, 0.008, 0.069), conductor, [side * 0.056, 0.055, 0.125]);
    }
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.054, 0.204);
    this.device.add(this.muzzle);
    this.spark = addMesh(this.muzzle, new THREE.IcosahedronGeometry(0.071, 1), glowMaterial(pale));
    this.spark.visible = false;
    hand?.add(this.device);
    this.bursts = Array.from({ length: 4 }, () => createBurst(scene));
    this.raycaster = new THREE.Raycaster();
    this.origin = new THREE.Vector3();
    this.end = new THREE.Vector3();
    this.sample = new THREE.Vector3();
    this.intercept = new THREE.Vector3();
    this.sphere = new THREE.Sphere();
    this.setVisible(false);
  }

  setVisible(visible) {
    this.device.visible = visible;
    if (!visible) this.spark.visible = false;
  }

  reset() {
    this.charges = this.capacity;
    this.rechargeRemaining = 0;
    this.cooldown = 0;
    this.setVisible(false);
    for (const burst of this.bursts) {
      burst.active = false;
      burst.root.visible = false;
      burst.target = null;
      burst.onHit = null;
    }
  }

  recharge() {
    if (this.charges === this.capacity || this.rechargeRemaining > 0) return false;
    this.rechargeRemaining = chargeTime;
    return true;
  }

  aim(position, camera, world, candidates) {
    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(reticle, camera);
    const ray = this.raycaster.ray;
    const near = Math.max(0.5, this.sample.subVectors(position, ray.origin).dot(ray.direction) + 0.28);
    let limit = near + pulseRange;
    if (ray.direction.y < -0.006) {
      const ground = world.heightAt?.(position.x, position.z) ?? 0;
      const floor = (ground - ray.origin.y) / ray.direction.y;
      if (floor > near) limit = Math.min(limit, floor);
    }
    ray.at(limit, this.end);
    const building = world.sweepBuildingCollision(ray.origin.x, ray.origin.z, this.end.x, this.end.z, 0.035);
    if (building) {
      const length = Math.hypot(ray.direction.x, ray.direction.z) || 1;
      limit = Math.min(limit, Math.hypot(building.x - ray.origin.x, building.z - ray.origin.z) / length);
    }
    let target = null;
    for (const candidate of candidates) {
      if (!candidate.root?.visible) continue;
      candidate.root.getWorldPosition(this.sample);
      const custom = candidate.pulseRadius !== undefined || candidate.pulseHeight !== undefined;
      const zones = custom ? [{ height: candidate.pulseHeight ?? 0.9, radius: candidate.pulseRadius ?? 0.38 }] : torso;
      for (const { height, radius } of zones) {
        this.sphere.center.copy(this.sample);
        this.sphere.center.y += height;
        this.sphere.radius = radius;
        if (!ray.intersectSphere(this.sphere, this.intercept)) continue;
        const depth = this.intercept.distanceTo(ray.origin);
        if (depth < near || depth >= limit) continue;
        limit = depth;
        target = candidate;
      }
    }
    ray.at(limit, this.end);
    return target;
  }

  fire(position, camera, world, candidates = [], onHit) {
    if (!this.device.visible || this.cooldown > 0 || this.rechargeRemaining > 0 || this.charges <= 0) return false;
    this.muzzle.getWorldPosition(this.origin);
    let target = this.aim(position, camera, world, candidates);
    const wall = world.sweepBuildingCollision(this.origin.x, this.origin.z, this.end.x, this.end.z, 0.06);
    if (wall) {
      const requested = Math.hypot(this.end.x - this.origin.x, this.end.z - this.origin.z) || 1;
      const allowed = Math.hypot(wall.x - this.origin.x, wall.z - this.origin.z);
      this.end.lerp(this.origin, 1 - THREE.MathUtils.clamp(allowed / requested, 0.025, 1));
      target = null;
    }
    const burst = this.bursts[this.burstIndex];
    this.burstIndex = (this.burstIndex + 1) % this.bursts.length;
    burst.from.copy(this.origin);
    burst.to.copy(this.end);
    burst.direction.subVectors(burst.to, burst.from).normalize();
    burst.distance = burst.from.distanceTo(burst.to);
    burst.travelTime = Math.max(0.035, burst.distance / pulseSpeed);
    burst.age = 0;
    burst.target = target;
    burst.onHit = onHit;
    burst.active = true;
    burst.root.quaternion.setFromUnitVectors(localForward, burst.direction);
    this.charges -= 1;
    this.cooldown = 0.245;
    if (this.charges === 0) this.recharge();
    this.updateBurst(burst, 0);
    return true;
  }

  updateBurst(burst, dt) {
    const traveling = burst.age < burst.travelTime;
    burst.age += dt;
    const progress = Math.min(1, burst.age / burst.travelTime);
    const fade = Math.max(0, 1 - (burst.age - burst.travelTime) / 0.32);
    const flying = progress < 1;
    burst.active = flying || fade > 0;
    burst.root.visible = burst.active;
    if (!flying && traveling && burst.target?.root.visible) burst.onHit?.(burst.target, burst.direction);
    if (!burst.active) return;
    burst.root.position.lerpVectors(burst.from, burst.to, progress);
    burst.point.visible = burst.trail.visible = burst.sheath.visible = flying;
    burst.ring.visible = burst.ringCross.visible = !flying;
    if (flying) {
      const tail = Math.max(0.01, Math.min(1.6, progress * burst.distance));
      burst.trail.position.z = -tail * 0.5;
      burst.trail.scale.z = tail;
      burst.core.opacity = 0.94;
      burst.halo.opacity = 0.8;
      burst.sheath.rotation.z = burst.age * 8;
    } else {
      burst.impact.color.setHex(burst.target ? 0xf4ffe3 : cyan);
      burst.impact.opacity = fade * 0.86;
      burst.ring.scale.setScalar(0.2 + (1 - fade) * 1.25);
      burst.ringCross.scale.setScalar(0.3 + (1 - fade) * 1.65);
    }
  }

  update(dt) {
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.rechargeRemaining > 0) {
      this.rechargeRemaining = Math.max(0, this.rechargeRemaining - dt);
      if (this.rechargeRemaining === 0) this.charges = this.capacity;
    }
    const flash = Math.max(0, (this.cooldown - 0.14) / 0.105);
    this.spark.visible = this.device.visible && flash > 0;
    this.spark.material.opacity = flash;
    this.spark.scale.setScalar(1.8 - flash * 0.7);
    this.spark.rotation.z = this.time * 12;
    this.device.rotation.x = -0.24 * flash;
    this.chargeRings.rotation.z = this.time * (this.rechargeRemaining > 0 ? 3.5 : 1.1);
    this.chargeMaterial.emissiveIntensity = this.rechargeRemaining > 0 ? 0.3 + Math.sin(this.time * 24) * 0.24 : 0.62 + flash * 1.8;
    for (const burst of this.bursts) if (burst.active) this.updateBurst(burst, dt);
  }
}
