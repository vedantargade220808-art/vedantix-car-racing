import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { assetLoadingManager } from '../assets.js';

const cast = ['arjun', 'priya', 'andre', 'aisha'];
const loader = new GLTFLoader(assetLoadingManager);
const models = new Map();
const groundShadow = new THREE.PlaneGeometry(1.6, 1.6);
const handPosition = new THREE.Vector3();
const boneAxis = new THREE.Vector3(1, 0, 0);
const deviceAxis = new THREE.Vector3(0, 0, 1);
const wristDirection = new THREE.Vector3();
const armSide = new THREE.Vector3();
const boneDirection = new THREE.Vector3();
const localDirection = new THREE.Vector3();
const rootOrientation = new THREE.Quaternion();
const parentOrientation = new THREE.Quaternion();
const aimRotation = new THREE.Quaternion();
const deviceRotation = new THREE.Quaternion();
const drawDistance = 155;

const trafficLines = [
  'pedestrian-watch-driving',
  'pedestrian-see-road',
  'pedestrian-brakes',
  'pedestrian-eyes-road',
];
const startledLines = [
  'pedestrian-what-doing',
  'pedestrian-watch-out',
];

const shadowTextureSize = 32;
const shadowPixels = new Uint8Array(shadowTextureSize * shadowTextureSize * 4);
for (let i = 0; i < shadowPixels.length; i += 4) {
  const x = ((i / 4) % shadowTextureSize + 0.5) / shadowTextureSize * 2 - 1;
  const z = (Math.floor(i / 4 / shadowTextureSize) + 0.5) / shadowTextureSize * 2 - 1;
  shadowPixels[i + 3] = Math.round(150 * Math.max(0, 1 - x * x - z * z) ** 3);
}
const shadowTexture = new THREE.DataTexture(shadowPixels, shadowTextureSize, shadowTextureSize);
shadowTexture.magFilter = THREE.LinearFilter;
shadowTexture.minFilter = THREE.LinearFilter;
shadowTexture.needsUpdate = true;
const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });

function loadModel(name) {
  if (!models.has(name)) {
    const url = `assets/people/${name}.glb`;
    models.set(name, loader.loadAsync(url).catch(error => {
      models.delete(name);
      throw error;
    }));
  }
  return models.get(name);
}

export function loadPeopleModels() {
  return Promise.allSettled(cast.map(loadModel));
}

function playAction(actor, name, transition = 0.18) {
  const next = actor.actions?.[name];
  if (!next || actor.action === next) return;
  actor.action?.fadeOut(transition);
  next.reset().setEffectiveWeight(1).fadeIn(transition).play();
  actor.action = next;
}

export function createAvatar(scene, { name = 'Pune driver', variant = 0, castShadow = true } = {}) {
  const modelName = cast.includes(variant) ? variant : cast[Math.abs(Math.trunc(Number(variant) || 0)) % cast.length];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const hand = new THREE.Object3D();
  const shadow = new THREE.Mesh(groundShadow, shadowMaterial);
  root.name = name;
  body.name = 'Character body';
  hand.name = 'Right hand attachment';
  hand.position.set(-0.27, 0.89, 0.08);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.075;
  shadow.visible = false;
  root.add(body, hand, shadow);
  scene.add(root);

  const actor = { root, body, hand, shadow, reactionTime: 0, ready: false, action: null, clock: 0 };
  actor.loaded = loadModel(modelName).then(asset => {
    const model = clone(asset.scene);
    body.add(model);
    actor.model = model;
    const mixer = new THREE.AnimationMixer(model);
    actor.mixer = mixer;
    actor.actions = Object.fromEntries(asset.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
    actor.face = model.getObjectByName('Body');
    actor.wrist = model.getObjectByName('mixamorigRightHandMiddle1') || model.getObjectByName('mixamorigRightHand');
    if (!actor.isPedestrian) {
      actor.upperArm = model.getObjectByName('mixamorigRightArm');
      actor.forearm = model.getObjectByName('mixamorigRightForeArm');
      actor.deviceDirection = new THREE.Vector3(0, 0, 1);
      actor.devicePoseAmount = 0;
    }
    for (const name of ['Argue', 'Shrug']) {
      actor.actions[name]?.setLoop(THREE.LoopOnce, 1);
      if (actor.actions[name]) actor.actions[name].clampWhenFinished = true;
    }
    model.traverse(object => {
      if (object.isSkinnedMesh) {
        object.computeBoundingSphere();
        object.boundingSphere.radius += 0.36;
        object.receiveShadow = true;
        object.castShadow = castShadow;
      }
    });
    playAction(actor, 'Idle', 0);
    mixer.update(0);
    shadow.visible = true;
    actor.ready = true;
  }).catch(error => {
    console.warn(`Could not load ${modelName}'s pedestrian model.`, error);
    shadow.visible = false;
  });
  return actor;
}

function turnLimbToward(limb, direction, amount) {
  if (!limb) return;
  limb.parent.getWorldQuaternion(parentOrientation).invert();
  localDirection.copy(direction).normalize().applyQuaternion(parentOrientation);
  boneDirection.copy(boneAxis).applyQuaternion(limb.quaternion);
  aimRotation.setFromUnitVectors(boneDirection, localDirection).multiply(limb.quaternion);
  limb.quaternion.slerp(aimRotation, amount);
}

function liftDevice(actor, dt, direction) {
  actor.devicePoseAmount = THREE.MathUtils.damp(actor.devicePoseAmount, Number(Boolean(direction)), 14, dt);
  if (direction) actor.deviceDirection.copy(direction).normalize();
  actor.root.getWorldQuaternion(rootOrientation);
  const amount = actor.devicePoseAmount;
  if (amount > 0.001) {
    armSide.set(-1, 0, 0).applyQuaternion(rootOrientation);
    wristDirection.copy(actor.deviceDirection).multiplyScalar(0.63).addScaledVector(armSide, 0.23);
    wristDirection.y -= 0.43;
    turnLimbToward(actor.upperArm, wristDirection, amount);
    wristDirection.copy(actor.deviceDirection).addScaledVector(armSide, -0.12);
    wristDirection.y += 0.1;
    turnLimbToward(actor.forearm, wristDirection, amount);
    wristDirection.copy(actor.deviceDirection).applyQuaternion(rootOrientation.invert());
    deviceRotation.setFromUnitVectors(deviceAxis, wristDirection);
    actor.hand.quaternion.identity().slerp(deviceRotation, amount);
  } else actor.hand.quaternion.identity();
}

export function animateAvatar(actor, dt, speed = 0, aimDirection = null) {
  if (!actor.ready) return;
  actor.clock += dt;
  const strideSpeed = Math.abs(speed);
  const name = actor.pose || (strideSpeed > 0.2 ? 'Walk' : 'Idle');
  playAction(actor, name);
  if (name === 'Walk') actor.action.setEffectiveTimeScale(THREE.MathUtils.clamp(strideSpeed / 1.19, 0.55, 2.65));
  actor.mixer.update(dt);
  const face = actor.face;
  if (face?.morphTargetDictionary) {
    const blinkPhase = (actor.clock + (actor.index || 0) * 1.3) % 5.1;
    const blink = Math.max(0, 1 - Math.abs(blinkPhase - 0.13) * 12);
    const anger = name === 'Argue' ? 0.42 : 0;
    const jaw = name === 'Argue' || name === 'Shrug' ? Math.abs(Math.sin(actor.clock * 25)) * 0.22 : 0;
    const apply = (key, value) => {
      const index = face.morphTargetDictionary[key];
      if (index !== undefined) face.morphTargetInfluences[index] = value;
    };
    apply('eyeBlinkLeft', blink);
    apply('eyeBlinkRight', blink);
    apply('browDownLeft', anger);
    apply('browDownRight', anger);
    apply('jawOpen', jaw);
  }
  if (!actor.isPedestrian && actor.wrist) {
    liftDevice(actor, dt, aimDirection);
    actor.wrist.getWorldPosition(handPosition);
    actor.hand.position.copy(actor.root.worldToLocal(handPosition));
  }
}

function validSidewalk(world, x, z, minDistance = 4.65) {
  const distance = world.nearestRoadDistance(x, z);
  return distance >= minDistance && distance < 24 && !world.sweepBuildingCollision(x, z, x, z, 0.42);
}

function startingPlacements(world) {
  const placements = [];
  for (const [distance, side] of [[9, 1], [14, -1], [21, 1], [26, -1]]) {
    const t = 0.02 + distance / world.routeLength;
    for (const offset of [5.4, 6.6, 8, 10, 12, 14]) {
      const pose = world.getPoint(t, offset * side);
      const { x, z } = pose.point;
      if (!validSidewalk(world, x, z)) continue;
      placements.push({ x, z, yaw: pose.yaw + (side < 0 ? Math.PI : 0), t, offset: offset * side, side });
      break;
    }
  }
  return placements;
}

function sidewalkRoute(world, placement, index) {
  const center = new THREE.Vector3(placement.x, 0, placement.z);
  const locations = [];
  for (const direction of [-1, 1]) {
    const segment = [];
    let previous = center;
    for (let step = 1; step <= 5 + index % 3; step++) {
      const t = placement.t + step * 2.5 * direction / world.routeLength;
      const point = world.getPoint(t, placement.offset).point;
      if (!validSidewalk(world, point.x, point.z) || world.sweepBuildingCollision(previous.x, previous.z, point.x, point.z, 0.42)) break;
      segment.push(point);
      previous = point;
    }
    if (!segment.length) {
      const yaw = world.getPoint(placement.t).yaw;
      for (const angle of [0, -0.45, 0.45]) {
        const x = center.x + 2.5 * direction * Math.sin(yaw + angle);
        const z = center.z + 2.5 * direction * Math.cos(yaw + angle);
        if (validSidewalk(world, x, z) && !world.sweepBuildingCollision(center.x, center.z, x, z, 0.42)) {
          segment.push(new THREE.Vector3(x, 0, z));
          break;
        }
      }
    }
    locations.push(segment);
  }
  const points = [...locations[0].reverse(), center, ...locations[1]];
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + points[i].distanceTo(points[i - 1]));
  const length = distances[distances.length - 1];
  const at = distances[locations[0].length];
  return { points, distances, length, at, direction: placement.side > 0 ? 1 : -1 };
}

export function createPedestrians(scene, world, count = 42) {
  const placements = startingPlacements(world).slice(0, count);
  for (const placement of world.pedestrianPlacements(count)) {
    if (placements.length >= count) break;
    if (placements.some(other => Math.hypot(placement.x - other.x, placement.z - other.z) < 3.5)) continue;
    placements.push(placement);
  }
  return placements.map((placement, index) => {
    const actor = createAvatar(scene, { name: `Pedestrian ${index + 1}`, variant: (index + 1) % cast.length, castShadow: false });
    actor.root.position.set(placement.x, world.heightAt(placement.x, placement.z) + 0.06, placement.z);
    actor.root.rotation.y = placement.yaw;
    actor.isPedestrian = true;
    actor.index = index;
    actor.world = world;
    actor.route = sidewalkRoute(world, placement, index);
    actor.walkSpeed = 0.94 + (index % 5) * 0.12;
    actor.pauseTime = index % 4 * 0.26;
    actor.reactionCount = 0;
    actor.targetX = placement.x;
    actor.targetZ = placement.z;
    return actor;
  });
}

function turnToward(actor, yaw, dt) {
  const angle = yaw - actor.root.rotation.y;
  actor.root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-8 * dt));
}

function updateWalk(actor, dt, shouldAnimate) {
  const route = actor.route;
  actor.pose = null;
  let speed = 0;
  if (actor.pauseTime > 0) actor.pauseTime = Math.max(0, actor.pauseTime - dt);
  else if (route.length > 0.7) {
    route.at += route.direction * actor.walkSpeed * dt;
    if (route.at > route.length || route.at < 0) {
      route.at = THREE.MathUtils.clamp(route.at, 0, route.length);
      route.direction *= -1;
      actor.pauseTime = 0.55 + (actor.index % 4) * 0.21;
    }
    let index = 1;
    while (index < route.points.length - 1 && route.distances[index] < route.at) index++;
    const from = route.points[index - 1];
    const to = route.points[index];
    const t = (route.at - route.distances[index - 1]) / (route.distances[index] - route.distances[index - 1]);
    actor.targetX = THREE.MathUtils.lerp(from.x, to.x, t);
    actor.targetZ = THREE.MathUtils.lerp(from.z, to.z, t);
    turnToward(actor, Math.atan2(to.x - from.x, to.z - from.z) + (route.direction > 0 ? 0 : Math.PI), dt);
    speed = actor.walkSpeed;
  }
  actor.root.position.x = THREE.MathUtils.damp(actor.root.position.x, actor.targetX, 7, dt);
  actor.root.position.z = THREE.MathUtils.damp(actor.root.position.z, actor.targetZ, 7, dt);
  if (shouldAnimate) animateAvatar(actor, dt, speed);
}

function updateReaction(actor, dt, shouldAnimate) {
  actor.reactionTime = Math.max(0, actor.reactionTime - dt);
  const elapsed = actor.reactionDuration - actor.reactionTime;
  const pulse = actor.reactionKind === 'pulse';
  const step = THREE.MathUtils.smootherstep(elapsed, 0, pulse ? 0.28 : 0.46);
  const lean = pulse ? 0.24 : 1.35;
  const recover = 1 - THREE.MathUtils.smootherstep(elapsed, pulse ? 0.24 : 0.84, pulse ? 0.7 : 1.64);
  const tilt = lean * step * recover;
  actor.body.rotation.x = -tilt * 0.62;
  actor.body.rotation.z = tilt * actor.fallSide * 0.78;
  actor.body.position.y = Math.min(0.05, Math.abs(Math.sin(tilt)) * 0.05);
  actor.root.position.x = THREE.MathUtils.lerp(actor.hitX, actor.reactionX, step);
  actor.root.position.z = THREE.MathUtils.lerp(actor.hitZ, actor.reactionZ, step);
  turnToward(actor, actor.reactionYaw, dt);
  actor.pose = pulse ? 'Shrug' : elapsed > 1.15 ? 'Argue' : 'Shrug';
  if (shouldAnimate) animateAvatar(actor, dt);
  if (actor.reactionTime === 0) {
    actor.pose = null;
    actor.body.rotation.set(0, 0, 0);
    actor.body.position.y = 0;
  }
}

export function reactToPedestrian(actor, awayX, awayZ, kind = 'traffic') {
  if (actor.reactionTime > 0) return null;
  const pulse = kind === 'pulse';
  const distance = Math.hypot(awayX, awayZ) || 1;
  const dx = awayX / distance;
  const dz = awayZ / distance;
  const { x, z } = actor.root.position;
  const step = pulse ? 0.72 : 1.45;
  const targetX = x + dx * step;
  const targetZ = z + dz * step;
  const blocked = actor.world.sweepBuildingCollision(x, z, targetX, targetZ, 0.33);
  actor.hitX = x;
  actor.hitZ = z;
  actor.reactionX = blocked ? blocked.x : targetX;
  actor.reactionZ = blocked ? blocked.z : targetZ;
  actor.reactionYaw = Math.atan2(-dx, -dz);
  actor.reactionDuration = pulse ? 1.35 : 3.6;
  actor.reactionTime = actor.reactionDuration;
  actor.reactionKind = kind;
  actor.fallSide = actor.index % 2 ? -1 : 1;
  const lines = pulse ? startledLines : trafficLines;
  return lines[(actor.index + actor.reactionCount++) % lines.length];
}

export function updatePedestrians(people, dt, nearPosition) {
  for (const actor of people) {
    const { x, z } = actor.root.position;
    const near = !nearPosition || (x - nearPosition.x) ** 2 + (z - nearPosition.z) ** 2 < drawDistance ** 2;
    actor.root.visible = near && actor.ready;
    if (actor.reactionTime > 0) updateReaction(actor, dt, near);
    else updateWalk(actor, dt, near);
    actor.root.position.y = actor.world.heightAt(actor.root.position.x, actor.root.position.z) + 0.06;
  }
}
