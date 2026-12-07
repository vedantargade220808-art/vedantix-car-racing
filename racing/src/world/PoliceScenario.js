import * as THREE from 'three';
import { createRaceCar, updateCarVisuals } from '../vehicles/RaceCar.js';
import { createHoldingCell } from './HoldingCell.js';

const ARREST_SECONDS = 2.2;
const HOLDING_SECONDS = 8;
const ESCAPE_DISTANCE = 160;
const PATROL_RADIUS = 1.25;
const { clamp, damp, smoothstep } = THREE.MathUtils;

function angleDelta(from, to) {
  const difference = to - from;
  return Math.atan2(Math.sin(difference), Math.cos(difference));
}

function markPatrolCar(root) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#142c46';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#dcb65c';
  ctx.fillRect(0, 13, canvas.width, 9);
  ctx.fillRect(0, 106, canvas.width, 9);
  ctx.fillStyle = '#f2f6f2';
  ctx.font = 'bold 65px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CITY POLICE', 256, 65);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new THREE.PlaneGeometry(1.64, 0.28);
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.55 });
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(geometry, material);
    decal.position.set(side * 1.08, 0.91, 0.02);
    decal.rotation.y = side * Math.PI / 2;
    decal.name = 'City Police door markings';
    root.add(decal);
  }

  const light = new THREE.PointLight(0x365dff, 0, 8, 2);
  light.position.set(0, 1.83, -0.08);
  root.add(light);
  return light;
}

export class PoliceScenario {
  constructor(scene, world) {
    this.world = world;
    this.patrol = createRaceCar(scene, { police: true, type: 'sedan', name: 'CITY POLICE INTERCEPTOR' });
    this.root = this.patrol.root;
    this.root.traverse(node => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    this.flare = markPatrolCar(this.root);
    this.cell = createHoldingCell();
    this.jailScene = this.cell.scene;
    this.cellPosition = this.cell.cellPosition;
    this.releasePose = world.getPoint(0.02);
    this.target = new THREE.Vector3();
    this.trail = [];
    this.reset();
  }

  get remaining() {
    if (this.stage === 'arrest') return Math.max(0, ARREST_SECONDS - this.stageTime);
    if (this.stage === 'jail') return Math.max(0, HOLDING_SECONDS - this.stageTime);
    return 0;
  }

  reset() {
    this.stage = 'idle';
    this.stageTime = 0;
    this.distance = Infinity;
    this.heat = 0;
    this.captureTime = 0;
    this.escapeTime = 0;
    this.decisionTime = 0;
    this.waypoint = null;
    this.root.visible = false;
    this.patrol.speed = 0;
    this.patrol.steer = 0;
    this.flare.intensity = 0;
    this.cell.door.position.x = 0;
    this.trail.length = 0;
  }

  clearPath(from, to, radius = PATROL_RADIUS) {
    return !this.world.sweepBuildingCollision(from.x, from.z, to.x, to.z, radius);
  }

  findSpawn(position, yaw, distance) {
    const directions = [0, 0.32, -0.32, 0.65, -0.65, 1.1, -1.1, 1.6, -1.6, 2.25, -2.25, Math.PI];
    let fallback = null;
    for (const gap of [distance, distance * 0.73, distance * 0.48, 9]) {
      for (const rotation of directions) {
        const angle = yaw + rotation;
        const candidate = new THREE.Vector3(position.x - Math.sin(angle) * gap, 0, position.z - Math.cos(angle) * gap);
        const limit = this.world.worldLimit - 2;
        if (Math.abs(candidate.x) > limit || Math.abs(candidate.z) > limit) continue;
        if (!this.clearPath(candidate, candidate, PATROL_RADIUS + 0.5)) continue;
        fallback ??= candidate;
        if (this.clearPath(candidate, position, 0.82)) return candidate;
      }
    }
    return fallback;
  }

  start({ position, yaw, mode = 'free' }) {
    if (this.stage !== 'idle') return false;
    const start = this.findSpawn(position, yaw, mode === 'pursuit' ? 49 : 37);
    if (!start) return false;

    this.target.copy(position);
    this.targetYaw = yaw;
    this.stage = 'pursuit';
    this.stageTime = 0;
    this.trail.push(this.target.clone());
    this.distance = Math.hypot(position.x - start.x, position.z - start.z);
    this.heat = 38;
    this.patrol.speed = 0;
    this.root.position.set(start.x, this.world.heightAt(start.x, start.z) + 0.04, start.z);
    this.root.rotation.set(0, Math.atan2(position.x - start.x, position.z - start.z), 0);
    this.root.visible = true;
    return true;
  }

  chooseWaypoint() {
    const origin = this.root.position;
    if (this.clearPath(origin, this.target, 1.05)) return this.target;
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const point = this.trail[i];
      if (Math.hypot(point.x - origin.x, point.z - origin.z) < 4.5) continue;
      if (this.clearPath(origin, point)) return point;
    }

    // Local probes keep the patrol moving around corners while a direct trace is blocked.
    const direction = Math.atan2(this.target.x - origin.x, this.target.z - origin.z);
    let best = null;
    let bestCost = Infinity;
    for (const offset of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.5, -2.5]) {
      const angle = direction + offset;
      const candidate = new THREE.Vector3(origin.x + Math.sin(angle) * 10, 0, origin.z + Math.cos(angle) * 10);
      if (!this.clearPath(origin, candidate)) continue;
      const roadDistance = Math.min(20, this.world.nearestRoadDistance(candidate.x, candidate.z));
      const cost = Math.hypot(this.target.x - candidate.x, this.target.z - candidate.z)
        + Math.abs(angleDelta(this.root.rotation.y, angle)) * 2 + roadDistance * 0.7;
      if (cost < bestCost) {
        best = candidate;
        bestCost = cost;
      }
    }
    return best ?? this.target;
  }

  updateLights(dt, time) {
    updateCarVisuals(this.patrol, dt, time);
    const phase = ((time * 2.6) % 1 + 1) % 1;
    const active = phase < 0.5 ? 0 : 1;
    this.patrol.sirenLights.forEach((light, index) => {
      light.material.emissiveIntensity = index === active ? 2.45 : 0.2;
      light.mesh.scale.y = 1;
    });
    this.flare.color.setHex(active === 0 ? 0x315aff : 0xff493a);
    this.flare.intensity = 9;
  }

  update(dt, { position, yaw, speed, inCar = true, time } = {}) {
    if (this.stage === 'idle') return null;
    this.stageTime += dt;
    if (this.stage === 'arrest') {
      this.updateLights(dt, time);
      if (this.stageTime < ARREST_SECONDS) return null;
      this.stage = 'jail';
      this.stageTime = 0;
      this.root.visible = false;
      return 'jailed';
    }
    if (this.stage === 'jail') {
      this.cell.door.position.x = smoothstep(this.stageTime, HOLDING_SECONDS - 2.3, HOLDING_SECONDS - 0.85) * 1.2;
      if (this.stageTime < HOLDING_SECONDS) return null;
      this.reset();
      return 'released';
    }

    this.target.copy(position);
    this.targetYaw = yaw;
    const lastMark = this.trail[this.trail.length - 1];
    if (Math.hypot(this.target.x - lastMark.x, this.target.z - lastMark.z) >= 5) {
      this.trail.push(this.target.clone());
      if (this.trail.length > 48) this.trail.shift();
    }

    const origin = this.root.position;
    const distance = Math.hypot(this.target.x - origin.x, this.target.z - origin.z);
    this.decisionTime -= dt;
    if (this.decisionTime <= 0 || (this.waypoint && this.waypoint !== this.target && origin.distanceTo(this.waypoint) < 3.5)) {
      this.waypoint = this.chooseWaypoint();
      this.decisionTime = 0.42;
    }

    const desiredYaw = Math.atan2(this.waypoint.x - origin.x, this.waypoint.z - origin.z);
    const turn = angleDelta(this.root.rotation.y, desiredYaw);
    const targetSpeed = Math.abs(speed);
    const stopGap = inCar ? 4.8 : 3.2;
    const closingSpeed = Math.sqrt(Math.max(0, distance - stopGap) * 16);
    const desiredSpeed = Math.min(48, targetSpeed + 12, targetSpeed + closingSpeed) * clamp(1.1 - Math.abs(turn) * 0.45, 0.16, 1);
    const acceleration = desiredSpeed > this.patrol.speed ? 10 : 19;
    this.patrol.speed += clamp(desiredSpeed - this.patrol.speed, -acceleration * dt, acceleration * dt);
    const yawRate = clamp(2.4 - this.patrol.speed * 0.037, 0.68, 2.25);
    this.root.rotation.y += clamp(turn, -yawRate * dt, yawRate * dt);
    this.patrol.steer = damp(this.patrol.steer, clamp(turn, -0.44, 0.44), 8, dt);

    const travel = this.patrol.speed * dt;
    const limit = this.world.worldLimit;
    const nextX = clamp(origin.x + Math.sin(this.root.rotation.y) * travel, -limit, limit);
    const nextZ = clamp(origin.z + Math.cos(this.root.rotation.y) * travel, -limit, limit);
    const impact = this.world.sweepBuildingCollision(origin.x, origin.z, nextX, nextZ, PATROL_RADIUS);
    const newX = impact?.x ?? nextX;
    const newZ = impact?.z ?? nextZ;
    const nextDistance = Math.hypot(this.target.x - newX, this.target.z - newZ);
    if (nextDistance < stopGap - 0.4 && nextDistance < distance) {
      this.patrol.speed = 0;
    } else {
      origin.set(newX, this.world.heightAt(newX, newZ) + 0.04, newZ);
      if (impact) this.patrol.speed *= 0.32;
    }
    this.distance = Math.hypot(this.target.x - origin.x, this.target.z - origin.z);
    this.heat = damp(this.heat, clamp(42 + (100 - this.distance) * 0.55, 18, 100), 2, dt);
    this.updateLights(dt, time);

    const withinReach = this.distance < (inCar ? 6.6 : 5.4) && targetSpeed < 5 && this.clearPath(origin, this.target, 0.18);
    this.captureTime = withinReach ? this.captureTime + dt : Math.max(0, this.captureTime - dt * 1.8);
    this.escapeTime = this.distance > ESCAPE_DISTANCE ? this.escapeTime + dt : 0;
    if (this.captureTime > 1.15) {
      this.stage = 'arrest';
      this.stageTime = 0;
      this.patrol.speed = 0;
      this.patrol.steer = 0;
      this.heat = 100;
      return 'arrested';
    }
    if (this.escapeTime > 3.2) {
      this.reset();
      return 'escaped';
    }
    return null;
  }

  updateCamera(camera) {
    if (this.stage !== 'arrest') return false;
    const duration = clamp(this.stageTime / ARREST_SECONDS, 0, 1);
    const angle = this.targetYaw + 1.97 + duration * 0.27;
    const radius = 6.3 - duration * 1.6;
    const x = this.target.x + Math.sin(angle) * radius;
    const z = this.target.z + Math.cos(angle) * radius;
    const clip = this.world.sweepBuildingCollision(this.target.x, this.target.z, x, z, 0.24);
    camera.position.set(clip?.x ?? x, this.target.y + 2.35, clip?.z ?? z);
    camera.lookAt(this.target.x * 0.69 + this.root.position.x * 0.31, this.target.y + 0.9, this.target.z * 0.69 + this.root.position.z * 0.31);
    return true;
  }

  render(renderer, gameplayCamera) {
    if (this.stage !== 'jail') return false;
    const { camera } = this.cell;
    if (camera.aspect !== gameplayCamera.aspect) {
      camera.aspect = gameplayCamera.aspect;
      camera.updateProjectionMatrix();
    }
    if (this.stageTime < HOLDING_SECONDS - 2.7) {
      const move = smoothstep(this.stageTime, 0, HOLDING_SECONDS - 2.7);
      camera.position.set(0.67 - 0.13 * move, 1.6 + 0.06 * move, 3.82 - 0.46 * move);
      camera.lookAt(-0.32, 1.18, -2.55);
    } else {
      camera.position.set(-1.64, 1.52, -2.62);
      camera.lookAt(0.27, 1.32, 0.92);
    }
    renderer.render(this.jailScene, camera);
    return true;
  }

  updateSiren(audio, time, paused = false) {
    const context = audio.context;
    if (!context || context.state === 'closed' || !audio.master) return;
    const audible = this.root.visible && !paused && audio.enabled;
    if (!this.siren && !audible) return;
    if (!this.siren) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = 'triangle';
      gain.gain.value = 0;
      tone.connect(gain).connect(audio.master);
      tone.start();
      this.siren = { tone, gain };
    }
    const volume = audible ? 0.058 / (1 + this.distance * 0.032) : 0;
    const pitch = 720 + Math.sin(time * 3.1) * 240;
    this.siren.tone.frequency.setTargetAtTime(pitch, context.currentTime, 0.06);
    this.siren.gain.gain.setTargetAtTime(volume, context.currentTime, 0.09);
  }
}
