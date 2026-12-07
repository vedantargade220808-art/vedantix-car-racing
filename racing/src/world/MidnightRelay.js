import * as THREE from 'three';
import { animateAvatar, createAvatar } from '../actors/People.js';

const START_T = 0.045;
const ARENA_T = 0.066;
const FINISH_T = 0.114;
const TIME_LIMIT = 130;
const CYAN = 0x66e7dc;
const AMBER = 0xffc66e;

const instructions = {
  approach: 'Drive to the illuminated entrance and bring the car to a stop.',
  dismount: 'Press E to step out, then walk into the marked courtyard.',
  tag: 'Aim the Pulse at the three gold-marked relay players. Each person needs one tag.',
  parcel: 'Walk to the glowing parcel to collect it.',
  return: 'Take the parcel back to your car. Press E to get in.',
  deliver: 'Drive the parcel through the handoff marker before time runs out.',
  complete: 'Parcel delivered.',
  failed: 'Time expired before the handoff.',
};

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function paint(parent, size, position, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function labelMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = '#163139';
  context.fillRect(0, 0, 512, 128);
  context.fillStyle = '#63ded3';
  context.fillRect(0, 0, 512, 9);
  context.fillRect(0, 119, 512, 9);
  context.fillStyle = '#effcf6';
  context.textAlign = 'center';
  context.font = 'bold 43px Arial';
  context.fillText('MIDNIGHT RELAY', 256, 77);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
}

function makeArena(scene, anchor) {
  const group = new THREE.Group();
  group.name = 'Fictional Midnight Relay courtyard';
  group.position.copy(anchor.point);
  group.position.y = 0.12;
  group.rotation.y = anchor.yaw;
  scene.add(group);

  const pad = new THREE.Mesh(new THREE.PlaneGeometry(10.9, 11.3), new THREE.MeshStandardMaterial({ color: 0x303b3b, roughness: 0.93 }));
  pad.rotation.x = -Math.PI / 2;
  pad.receiveShadow = true;
  group.add(pad);
  const frame = new THREE.MeshStandardMaterial({ color: 0x263b43, metalness: 0.49, roughness: 0.56 });
  const panel = new THREE.MeshBasicMaterial({ color: 0x335e61 });
  const light = new THREE.MeshBasicMaterial({ color: CYAN });
  const stripe = new THREE.MeshBasicMaterial({ color: 0x758481 });
  for (const z of [-5.51, 5.51]) paint(group, [10.69, 0.014, 0.065], [0, 0.015, z], stripe);
  for (const x of [-5.32, 5.32]) paint(group, [0.065, 0.014, 10.95], [x, 0.015, 0], stripe);
  for (const x of [-5.07, 5.07]) {
    for (const z of [-5.19, 5.19]) {
      paint(group, [0.28, 0.13, 0.28], [x, 0.06, z], frame);
      paint(group, [0.11, 0.027, 0.12], [x, 0.144, z], light);
    }
  }

  // The sign sits behind the players and leaves the street-side entrance open.
  for (const z of [-2, 2]) {
    paint(group, [0.15, 2.79, 0.15], [-5.24, 1.39, z], frame);
    paint(group, [0.029, 1.47, 0.038], [-5.145, 1.65, z], light);
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), labelMaterial());
  sign.position.set(-5.12, 2.15, 0);
  sign.rotation.y = Math.PI / 2;
  group.add(sign);
  paint(group, [0.23, 1.15, 4.34], [-5.28, 2.15, 0], panel);

  group.updateMatrixWorld(true);
  return group;
}

function makeParcel(scene) {
  const parcel = new THREE.Group();
  parcel.name = 'Midnight Relay delivery parcel';
  const shell = new THREE.MeshStandardMaterial({ color: 0x10333d, roughness: 0.45, metalness: 0.3 });
  const straps = new THREE.MeshStandardMaterial({ color: 0x859e8f, roughness: 0.76 });
  const lamp = new THREE.MeshBasicMaterial({ color: CYAN });
  paint(parcel, [0.49, 0.35, 0.62], [0, 0.22, 0], shell);
  for (const x of [-0.158, 0.158]) {
    paint(parcel, [0.052, 0.368, 0.636], [x, 0.223, 0], straps);
  }
  paint(parcel, [0.165, 0.026, 0.06], [0, 0.42, 0], straps);
  paint(parcel, [0.17, 0.048, 0.021], [0, 0.31, 0.316], lamp);
  scene.add(parcel);
  return parcel;
}

function makeMarker(scene) {
  const root = new THREE.Group();
  root.name = 'Midnight Relay objective marker';
  const material = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.87, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.91, 1, 60), material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.21;
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), material);
  root.add(ring, diamond);
  scene.add(root);
  return { root, ring, diamond };
}

function makeRouteArrows(scene, world, start, end) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.94, 0.35);
  shape.lineTo(0, -0.6);
  shape.lineTo(0.94, 0.35);
  shape.lineTo(0.94, 0.76);
  shape.lineTo(0, -0.18);
  shape.lineTo(-0.94, 0.76);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color: CYAN, toneMapped: false });
  const count = Math.max(1, Math.floor(world.routeLength * (end - start) / 16));
  const arrows = new THREE.InstancedMesh(geometry, material, count);
  const transform = new THREE.Object3D();
  for (let index = 0; index < count; index++) {
    const use = (index + 0.55) / (count + 0.2);
    const { point, yaw } = world.getPoint(THREE.MathUtils.lerp(start, end, use));
    transform.position.set(point.x, world.heightAt(point.x, point.z) + 0.165, point.z);
    transform.rotation.y = yaw;
    transform.updateMatrix();
    arrows.setMatrixAt(index, transform.matrix);
  }
  arrows.instanceMatrix.needsUpdate = true;
  arrows.computeBoundingSphere();
  arrows.name = 'Midnight Relay road chevrons';
  scene.add(arrows);
  return arrows;
}

function makeRoleplayer(scene, arena, name, variant, x, z, phase) {
  const actor = createAvatar(scene, { name, variant });
  const anchor = arena.localToWorld(new THREE.Vector3(x, 0, z));
  const material = new THREE.MeshBasicMaterial({ color: AMBER });
  const pennant = new THREE.Mesh(new THREE.OctahedronGeometry(0.20), material);
  pennant.position.y = 2.12;
  actor.root.add(pennant);
  return Object.assign(actor, { anchor, pennant, phase, tagged: false, tagTime: 0 });
}

export class MidnightRelay {
  constructor(scene, world) {
    this.world = world;
    this.spawnT = START_T;
    this.entry = world.getPoint(ARENA_T).point;
    this.finish = world.getPoint(FINISH_T).point;
    this.venue = makeArena(scene, world.getPoint(ARENA_T, -14));
    this.venuePosition = this.venue.position;
    this.objective = makeMarker(scene);
    this.marker = this.objective.root;
    this.approachArrows = makeRouteArrows(scene, world, START_T, ARENA_T);
    this.deliveryArrows = makeRouteArrows(scene, world, ARENA_T, FINISH_T);
    this.parcel = makeParcel(scene);
    this.parcelPosition = this.venue.localToWorld(new THREE.Vector3(-3.3, 0, 0));
    this.rivals = [
      makeRoleplayer(scene, this.venue, 'Relay player Neel', 'andre', -1.1, -3.45, 0.8),
      makeRoleplayer(scene, this.venue, 'Relay player Meera', 'priya', -2.7, 0.22, 2.6),
      makeRoleplayer(scene, this.venue, 'Relay player Tara', 'aisha', -0.95, 3.45, 4.2),
    ];
    this.reset();
  }

  get current() {
    const tagged = this.rivals.filter(rival => rival.tagged).length;
    const progress = this.stage === 'tag' ? `TAGS ${tagged} / ${this.rivals.length}`
      : this.stage === 'parcel' ? 'PARCEL READY'
      : ['return', 'deliver'].includes(this.stage) ? 'PARCEL SECURED' : 'RELAY CHECK-IN';
    return {
      title: 'Midnight Relay',
      brief: 'Join a courtyard Pulse-tag match and carry the relay parcel to its handoff.',
      instruction: instructions[this.stage] ?? instructions.approach,
      progress,
    };
  }

  get tagTargets() {
    return this.stage === 'tag' ? this.rivals.filter(rival => !rival.tagged) : [];
  }

  reset() {
    this.stage = 'idle';
    this.remaining = 0;
    this.clock = 0;
    this.venue.visible = false;
    this.marker.visible = false;
    this.parcel.visible = false;
    this.approachArrows.visible = false;
    this.deliveryArrows.visible = false;
    for (const rival of this.rivals) {
      rival.root.position.copy(rival.anchor);
      rival.root.visible = false;
      rival.tagged = false;
      rival.tagTime = 0;
      rival.pose = null;
      rival.pennant.material.color.setHex(AMBER);
    }
  }

  start() {
    this.reset();
    this.stage = 'approach';
    this.remaining = TIME_LIMIT;
    this.venue.visible = true;
    this.approachArrows.visible = true;
    this.setMarker(this.entry, 3.7);
  }

  setMarker(point, radius) {
    this.marker.position.set(point.x, this.world.heightAt(point.x, point.z), point.z);
    this.marker.visible = true;
    this.objective.ring.scale.setScalar(radius);
  }

  tag(actor) {
    if (this.stage !== 'tag' || !this.rivals.includes(actor) || actor.tagged) return false;
    actor.tagged = true;
    actor.tagTime = 0.92;
    actor.pennant.material.color.setHex(CYAN);
    return true;
  }

  animateRivals(dt, playerPosition) {
    const nearby = distance(this.venuePosition, playerPosition) < 90;
    for (const rival of this.rivals) {
      rival.root.visible = nearby;
      if (!nearby) continue;
      if (!rival.tagged) {
        const moving = this.stage === 'tag';
        const phase = this.clock * 1.45 + rival.phase;
        if (moving) {
          rival.root.position.set(
            rival.anchor.x + Math.sin(phase) * 0.69,
            rival.anchor.y,
            rival.anchor.z + Math.cos(phase) * 0.56,
          );
        }
        const stepX = Math.cos(phase) * 0.69 * 1.45;
        const stepZ = -Math.sin(phase) * 0.56 * 1.45;
        rival.root.rotation.y = moving
          ? Math.atan2(stepX, stepZ)
          : Math.atan2(playerPosition.x - rival.root.position.x, playerPosition.z - rival.root.position.z);
        animateAvatar(rival, dt, moving ? Math.hypot(stepX, stepZ) : 0);
      } else {
        rival.tagTime = Math.max(0, rival.tagTime - dt);
        rival.pose = rival.tagTime > 0 ? 'Shrug' : null;
        animateAvatar(rival, dt);
      }
      rival.pennant.rotation.y = this.clock * 1.8;
      rival.pennant.position.y = 2.09 + Math.sin(this.clock * 2.8 + rival.phase) * 0.11;
    }
  }

  update(dt, { position, onFoot, vehiclePosition }) {
    if (['idle', 'complete', 'failed'].includes(this.stage)) return null;
    this.clock += dt;
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.remaining === 0) {
      this.stage = 'failed';
      this.marker.visible = false;
      this.approachArrows.visible = false;
      this.deliveryArrows.visible = false;
      return 'failed';
    }
    this.animateRivals(dt, position);
    this.objective.diamond.position.y = 3.0 + Math.sin(this.clock * 2.7) * 0.26;
    this.objective.diamond.rotation.y = this.clock * 1.6;

    switch (this.stage) {
      case 'approach':
        if (!onFoot && distance(position, this.entry) <= 8) {
          this.stage = 'dismount';
          this.approachArrows.visible = false;
          this.setMarker(this.venuePosition, 4.7);
          return 'arrived';
        }
        break;
      case 'dismount':
        if (onFoot && distance(position, this.venuePosition) <= 9) {
          this.stage = 'tag';
          this.marker.visible = false;
          return 'tagging';
        }
        break;
      case 'tag':
        if (this.rivals.every(rival => rival.tagged)) {
          this.stage = 'parcel';
          this.setMarker(this.parcelPosition, 1.25);
          this.parcel.position.copy(this.parcelPosition);
          this.parcel.visible = true;
          return 'parcel';
        }
        break;
      case 'parcel':
        if (onFoot && distance(position, this.parcelPosition) <= 1.65) {
          this.stage = 'return';
          this.parcel.visible = false;
          this.setMarker(vehiclePosition ?? this.entry, 3);
          return 'collected';
        }
        break;
      case 'return':
        if (!onFoot) {
          this.stage = 'deliver';
          this.deliveryArrows.visible = true;
          this.setMarker(this.finish, 4.3);
          return 'delivery';
        }
        if (vehiclePosition) this.setMarker(vehiclePosition, 3);
        break;
      case 'deliver':
        if (!onFoot && distance(position, this.finish) <= 8) {
          this.stage = 'complete';
          this.marker.visible = false;
          this.deliveryArrows.visible = false;
          return 'complete';
        }
        break;
    }
    return null;
  }
}
