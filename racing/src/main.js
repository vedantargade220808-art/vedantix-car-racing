import * as THREE from 'three';
import { puneMapUrl } from './assets.js';
import { createPuneWorld } from './world/PuneWorld.js';
import { createRaceCar, updateCarVisuals, GARAGE_CARS } from './vehicles/RaceCar.js';
import { EngineAudio } from './audio/EngineAudio.js';
import { dialogueLines } from './audio/dialogue.js';
import { createPedestrians, updatePedestrians, reactToPedestrian, createAvatar, animateAvatar } from './actors/People.js';
import { PoliceScenario } from './world/PoliceScenario.js';
import { MidnightRelay } from './world/MidnightRelay.js';
import { CityStories } from './world/CityStories.js';
import { CityPulse } from './actors/CityPulse.js';
import { RacingHUD } from './ui/RacingHUD.js';
import { TouchControls } from './ui/TouchControls.js';
import { RenderQuality } from './rendering/RenderQuality.js';
import './style.css';

const root = document.getElementById('game-root');
root.classList.toggle('touch-input', window.matchMedia('(pointer: coarse)').matches);
window.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') root.classList.add('touch-input');
}, { capture: true, passive: true });
document.getElementById('map-download').href = puneMapUrl;

function showStartupError(message) {
  const menu = document.getElementById('start-screen');
  const description = menu.querySelector('.hero-copy p');
  description.setAttribute('role', 'alert');
  description.textContent = message;
  menu.querySelector('.event-select').hidden = true;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 1000);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (error) {
  showStartupError('3D graphics could not start. Try a browser with WebGL support and hardware acceleration.');
  throw error;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-label', 'Vedantix Car Racing 3D game view');
root.prepend(renderer.domElement);

const ambient = new THREE.HemisphereLight(0xd9e9e6, 0x354438, 1.68);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffe4bf, 2.45);
sun.position.set(-170, 250, 145);
sun.castShadow = true;
sun.shadow.camera.left = -65; sun.shadow.camera.right = 65;
sun.shadow.camera.top = 65; sun.shadow.camera.bottom = -65;
sun.shadow.camera.near = 240; sun.shadow.camera.far = 430;
sun.shadow.bias = -0.00016;
sun.shadow.normalBias = 0.035;
sun.shadow.radius = 4;
scene.add(sun);
scene.add(sun.target);
const renderQuality = new RenderQuality(renderer, sun.shadow, {
  compact: window.matchMedia('(pointer: coarse)').matches,
});
renderQuality.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
const fill = new THREE.DirectionalLight(0xb9d6da, 0.72);
fill.position.set(150, 80, -180);
scene.add(fill);
const headlights = new THREE.SpotLight(0xe9f6ff, 64, 65, 0.33, 0.64, 1.66);
headlights.visible = false;
scene.add(headlights, headlights.target);

const world = await createPuneWorld(scene, renderer).catch(error => {
  showStartupError('The Pune map could not load. Download a fresh copy of the game and open it again.');
  throw error;
});
world.setRouteVisible?.(false);
const terrainHeight = world.heightAt;
const pedestrians = createPedestrians(scene, world, 48);
const avatar = createAvatar(scene, { name: 'Player', variant: 0 });
avatar.root.visible = false;
const pulse = new CityPulse(scene, avatar.hand);
const police = new PoliceScenario(scene, world);
const prisoner = createAvatar(police.jailScene, { name: 'Player in holding cell', variant: 0 });
prisoner.root.position.copy(police.cellPosition);
prisoner.root.rotation.y = 0.1;
const stories = new CityStories(world);
const relay = new MidnightRelay(scene, world);
let selectedCarId = 'chiron';
let player = createRaceCar(scene, GARAGE_CARS[selectedCarId]);
const trafficColors = [0xc5b38e, 0x56646a, 0x9a7772, 0xd3d8d4, 0x694d3f, 0x626b8c];
const trafficTypes = ['sedan', 'suv', 'coupe'];
const traffic = [0.029, 0.033, 0.043, 0.065, 0.12, 0.15, 0.22, 0.27, 0.36, 0.44, 0.52, 0.65, 0.78, 0.91].map((start, index) => ({
  car: createRaceCar(scene, {
    color: trafficColors[index % trafficColors.length],
    type: trafficTypes[index % trafficTypes.length],
    name: 'City traffic',
  }),
  start, t: start, direction: index % 2 ? 1 : -1, cruise: 9 + (index * 7 % 8),
}));
for (const { car } of traffic) {
  car.root.scale.setScalar(0.83);
  car.root.visible = false;
}
for (const car of [player, ...traffic.map(entry => entry.car)]) {
  car.root.traverse(object => {
    if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; }
  });
}
const audio = new EngineAudio();
audio.setVehicle(GARAGE_CARS[selectedCarId].performance);
const hud = new RacingHUD();
const gate = world.createGate(0.15);
gate.visible = false;

const state = {
  mode: 'free', active: false, paused: false, finished: false,
  speed: 0, yaw: 0, steer: 0, nitro: 100, rpm: 850, gear: 1, reverse: false, boost: 0,
  timer: 0, eventDuration: 0, elapsed: 0, gatesPassed: 0,
  gateCount: 8, onFoot: false, walkYaw: 0, walkSpeed: 0,
  aiming: false, aimPitch: -0.045, tagTime: 0,
  cameraIndex: 0, showFps: false, offroad: false,
  cameraOrbitYaw: 0, cameraOrbitPitch: 0.27,
  fps: 0, uiClock: 0, offroadClock: 0,
  time: 0, idleTime: 0,
  collisionCooldown: 0, cameraShake: 0,
};
const keyboard = new Set();
const playKeys = new Set(['w', 'a', 's', 'd', ' ', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
const touchControls = new TouchControls(document.getElementById('touch-controls'), canPlay);
const hasInput = key => keyboard.has(key) || touchControls.has(key);
const cameraDistances = [7.4, 10.8, 15.5];
const cameraTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
const lookAtTarget = new THREE.Vector3();
const forward = new THREE.Vector3();
const walkTarget = new THREE.Vector3();
const movement = new THREE.Vector3();
const aimDirection = new THREE.Vector3();
const visiblePlayer = () => state.onFoot ? avatar.root : player.root;
const inCustody = () => police.stage === 'arrest' || police.stage === 'jail';
let lastFrame = performance.now();
let fpsClock = 0;
let fpsFrames = 0;
let cameraLastFov = camera.fov;
let snapCamera = true;
let cameraDrag = null;

function canPlay() {
  return state.active && !state.paused && !state.finished && !inCustody();
}

function clearGameInput() {
  keyboard.clear();
  touchControls.clear();
  clearCameraDrag();
}

function setCarPose(car, x, z, yaw, y = terrainHeight(x, z) + 0.03) {
  car.root.position.set(x, y, z);
  car.root.rotation.set(0, yaw, 0);
  car.speed = 0;
  car.steer = 0;
}

function selectCar(id) {
  const profile = GARAGE_CARS[id];
  if (!profile || id === selectedCarId) return;
  const position = player.root.position.clone();
  const yaw = player.root.rotation.y;
  const oldRoot = player.root;
  scene.remove(oldRoot);
  const materials = new Set();
  oldRoot.traverse(object => {
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach(material => materials.add(material));
    else if (object.material) materials.add(object.material);
  });
  materials.forEach(material => material.dispose());
  selectedCarId = id;
  player = createRaceCar(scene, { ...profile });
  player.root.traverse(object => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
  setCarPose(player, position.x, position.z, yaw, position.y);
  player.root.rotation.z = 0;
  audio.setVehicle(profile.performance);
  state.rpm = profile.performance.idleRpm;
  state.gear = 1;
  state.boost = 0;
  hud.setSelectedCar(id);
  hud.toast(`RIDE SELECTED · ${profile.name}`, 1700);
}

function resetRun(mode) {
  audio.stopDialogue();
  state.mode = mode;
  state.active = true;
  state.paused = false;
  state.finished = false;
  state.speed = 0;
  state.gear = 1;
  state.reverse = false;
  state.rpm = GARAGE_CARS[selectedCarId].performance.idleRpm;
  state.boost = 0;
  state.nitro = 100;
  state.elapsed = 0;
  state.onFoot = false;
  state.walkSpeed = 0;
  avatar.root.visible = false;
  pulse.reset();
  state.aiming = false;
  state.tagTime = 0;
  hud.setPulse({ aiming: false });
  police.reset();
  stories.reset();
  relay.reset();
  if (mode === 'story') stories.start();
  if (mode === 'relay') relay.start();
  setAfterDark(mode === 'relay');
  clearGameInput();
  for (const entry of traffic) { entry.t = entry.start; entry.car.speed = 0; }
  state.gatesPassed = 0;
  state.offroad = false;
  state.offroadClock = 0;
  state.collisionCooldown = 0;
  state.cameraShake = 0;
  state.gateCount = mode === 'delivery' ? 5 : 8;
  state.eventDuration = mode === 'sprint' ? 145 : mode === 'delivery' ? 185 : mode === 'pursuit' ? 90 : 0;
  state.timer = state.eventDuration;
  state.yaw = 0;
  state.steer = 0;
  state.cameraIndex = 0;
  state.cameraOrbitYaw = 0;
  state.cameraOrbitPitch = 0.27;
  hud.setReverse(false);
  const pose = world.getPoint(mode === 'story' ? stories.spawnT : mode === 'relay' ? relay.spawnT : 0.02);
  state.yaw = pose.yaw;
  setCarPose(player, pose.point.x, pose.point.z, state.yaw, terrainHeight(pose.point.x, pose.point.z) + 0.04);
  player.root.rotation.z = 0;
  player.root.visible = true;
  if (mode === 'pursuit') police.start({ position: player.root.position, yaw: state.yaw, mode });
  world.setRouteVisible?.(mode === 'sprint' || mode === 'delivery' || mode === 'story');
  gate.visible = mode === 'sprint' || mode === 'delivery' || mode === 'story';
  world.moveGate(gate, mode === 'story' ? stories.target : (0.02 + 1 / state.gateCount) % 1);
  snapCamera = true;
  state.idleTime = 0;
  hud.hideStart(); hud.hideResults(); hud.setPaused(false); hud.setMode(mode);
  hud.setOnFoot(false, false);
  hud.setCustody('idle', 0);
  touchControls.setActive(true);
  hud.clearDialogue();
  if (mode === 'free') {
    hud.toast(root.classList.contains('touch-input') ? 'HOLD GAS TO DRIVE · SWIPE TO LOOK' : 'WASD / ARROWS TO DRIVE · E EXIT VEHICLE', 3200);
  }
  if (mode === 'sprint') hud.toast('PUNE CITY SPRINT · PASS ALL 8 GATES', 2700);
  if (mode === 'delivery') hud.toast('DELIVERY RUN · REACH ALL 5 DROP POINTS', 2700);
  if (mode === 'pursuit') hud.toast('INTERCEPTOR DEPLOYED  ·  OPEN THE GAP', 2700);
  if (mode === 'relay') hud.toast('MIDNIGHT RELAY · FOLLOW THE CYAN ARROWS', 3000);
  if (mode === 'story') hud.toast('PUNE STORIES · ' + stories.current.title, 2700);
  audio.start();
}

function finishRun(won, title, copy) {
  if (state.finished) return;
  audio.stopDialogue();
  state.finished = true;
  state.active = false;
  state.paused = false;
  gate.visible = false;
  police.reset();
  setAiming(false);
  pulse.reset();
  if (state.mode === 'relay') relay.reset();
  clearGameInput();
  touchControls.setActive(false);
  hud.setPaused(false);
  hud.showResults({ won, title, copy, time: formatTime(state.elapsed) });
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  const ms = Math.floor((seconds % 1) * 100).toString().padStart(2, '0');
  return `${m}:${s}.${ms}`;
}

function setPaused(value) {
  if (!state.active || state.finished || inCustody()) return;
  if (value) {
    clearGameInput();
    audio.stopDialogue();
  } else {
    audio.start();
  }
  state.paused = value;
  hud.setPaused(value);
  touchControls.setActive(canPlay());
}

function openMenu() {
  audio.stopDialogue();
  state.active = false;
  state.paused = false;
  state.finished = false;
  state.speed = 0;
  state.reverse = false;
  hud.setReverse(false);
  player.speed = 0;
  state.onFoot = false;
  avatar.root.visible = false;
  pulse.reset();
  state.aiming = false;
  state.tagTime = 0;
  hud.setPulse({ aiming: false });
  police.reset();
  stories.reset();
  relay.reset();
  clearGameInput();
  touchControls.setActive(false);
  world.setRouteVisible?.(false);
  setAfterDark(false);
  gate.visible = false;
  hud.setOnFoot(false, false);
  hud.setCustody('idle', 0);
  hud.clearDialogue();
  snapCamera = true;
  hud.setPaused(false);
  hud.hideResults();
  hud.showStart();
}

function setAfterDark(enabled) {
  world.setAfterDark?.(enabled);
  root.classList.toggle('after-dark', enabled);
  ambient.color.setHex(enabled ? 0x9ab3fa : 0xd9e9e6);
  ambient.groundColor.setHex(enabled ? 0x534355 : 0x354438);
  ambient.intensity = enabled ? 0.71 : 1.68;
  sun.color.setHex(enabled ? 0x92abff : 0xffe4bf);
  sun.intensity = enabled ? 0.65 : 2.45;
  fill.color.setHex(enabled ? 0xc6b4ea : 0xb9d6da);
  fill.intensity = enabled ? 0.41 : 0.72;
  renderer.toneMappingExposure = enabled ? 1.17 : 1.04;
  headlights.visible = enabled;
}

function changeQuality() {
  renderQuality.cycleMode();
  hud.setQuality(renderQuality.mode);
}

function toggleAudio() {
  const enabled = audio.toggle();
  hud.setAudio(enabled);
  hud.toast(enabled ? 'ENGINE AUDIO ON' : 'ENGINE AUDIO OFF');
}

function toggleReverse() {
  if (!state.active || state.paused || state.finished || state.onFoot || inCustody()) return;
  if (Math.abs(state.speed) > 0.8) {
    hud.toast('BRAKE TO A STOP BEFORE SHIFTING', 1500);
    return;
  }
  state.speed = 0;
  state.reverse = !state.reverse;
  state.gear = 1;
  audio.shift();
  hud.setReverse(state.reverse);
  const gas = root.classList.contains('touch-input') ? 'GAS' : 'W OR ↑';
  hud.toast(state.reverse ? 'REVERSE GEAR · HOLD ' + gas + ' TO BACK UP' : 'DRIVE GEAR SELECTED', 1800);
}

function changeCamera() {
  if (!canPlay()) return;
  state.cameraIndex = (state.cameraIndex + 1) % cameraDistances.length;
  hud.toast('CAMERA ' + (state.cameraIndex + 1) + ' / 3');
}

function rechargePulse() {
  if (canPlay() && state.aiming && state.onFoot) pulse.recharge();
}

hud.bind({
  start: resetRun,
  pause: () => setPaused(!state.paused),
  resume: () => setPaused(false),
  menu: openMenu,
  again: () => resetRun(state.mode),
  camera: changeCamera,
  recharge: rechargePulse,
  quality: changeQuality,
  audio: toggleAudio,
  reverse: toggleReverse,
  interact: toggleVehicle,
  equipPulse: togglePulse,
  selectCar,
});
hud.setMode('free');
hud.setSelectedCar(selectedCarId);
hud.setQuality(renderQuality.mode);
hud.setAudio(true);

function onKeyDown(event) {
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  if (key === 'escape') {
    if (state.active && !event.repeat) setPaused(!state.paused);
    return;
  }
  if (state.paused) {
    if (key === 't' && !event.repeat) resetRun(state.mode);
    return;
  }
  if (key === 'f' && !event.repeat) state.showFps = !state.showFps;
  if (!canPlay()) return;
  if (playKeys.has(key)) event.preventDefault();
  if (event.repeat) return;
  if (key === 'c') { changeCamera(); return; }
  if (key === 'e') { toggleVehicle(); return; }
  if (key === 'q') { togglePulse(); return; }
  if (key === ' ' && state.aiming) { firePulse(); return; }
  if (key === 'r') {
    if (state.aiming && state.onFoot) rechargePulse();
    else toggleReverse();
    return;
  }
  if (key === 't') { resetRun(state.mode); return; }
  if (playKeys.has(key)) keyboard.add(key);
}
function onKeyUp(event) { keyboard.delete(event.key.toLowerCase()); }
window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);
window.addEventListener('blur', clearGameInput);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearGameInput();
});

renderer.domElement.addEventListener('pointerdown', event => {
  if (event.button !== 0 || cameraDrag || !canPlay()) return;
  cameraDrag = {
    id: event.pointerId, x: event.clientX, y: event.clientY,
    aiming: state.aiming, travel: 0,
  };
  renderer.domElement.setPointerCapture(event.pointerId);
  root.classList.add('camera-dragging');
});
renderer.domElement.addEventListener('pointermove', event => {
  if (!cameraDrag || cameraDrag.id !== event.pointerId) return;
  const dx = event.clientX - cameraDrag.x;
  const dy = event.clientY - cameraDrag.y;
  cameraDrag.x = event.clientX; cameraDrag.y = event.clientY;
  cameraDrag.travel += Math.abs(dx) + Math.abs(dy);
  if (state.aiming) {
    if (cameraDrag.travel > 4) moveAim(-dx * 0.005, -dy * 0.005);
  } else {
    state.cameraOrbitYaw -= dx * 0.008;
    state.cameraOrbitPitch = THREE.MathUtils.clamp(state.cameraOrbitPitch - dy * 0.006, 0.045, 1.26);
  }
});
function finishCameraDrag(event) {
  if (!cameraDrag || cameraDrag.id !== event.pointerId) return;
  const fire = event.type === 'pointerup' && cameraDrag.aiming && cameraDrag.travel <= 4;
  clearCameraDrag();
  if (fire) firePulse();
}
function clearCameraDrag() {
  if (!cameraDrag) return;
  const pointerId = cameraDrag.id;
  cameraDrag = null;
  root.classList.remove('camera-dragging');
  if (renderer.domElement.hasPointerCapture(pointerId)) renderer.domElement.releasePointerCapture(pointerId);
}
renderer.domElement.addEventListener('pointerup', finishCameraDrag);
renderer.domElement.addEventListener('pointercancel', finishCameraDrag);
renderer.domElement.addEventListener('lostpointercapture', finishCameraDrag);

function resize() {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderQuality.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
window.addEventListener('resize', resize);

function nearestRoadDistance(x, z) {
  return world.nearestRoadDistance(x, z);
}

function updateTraffic(dt) {
  const focus = visiblePlayer().position;
  for (const entry of traffic) {
    const { car, direction } = entry;
    const lane = direction * 1.25;
    const pose = world.getPoint(entry.t, lane);
    const yaw = pose.yaw + (direction < 0 ? Math.PI : 0);
    const dx = focus.x - pose.point.x;
    const dz = focus.z - pose.point.z;
    const distance = Math.hypot(dx, dz);
    const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const inLane = ahead > 0 && ahead < 16 && Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < 2.4;
    let targetSpeed = inLane ? Math.min(entry.cruise, Math.max(0, (ahead - 5.5) * 1.4)) : entry.cruise;
    for (const other of traffic) {
      if (other === entry || other.direction !== direction) continue;
      const gap = ((other.t - entry.t) * direction + 1) % 1 * world.routeLength;
      if (gap < 19) targetSpeed = Math.min(targetSpeed, Math.max(0, (gap - 5.2) * 1.5));
    }
    car.speed = THREE.MathUtils.damp(car.speed, targetSpeed, targetSpeed < car.speed ? 4.8 : 1.2, dt);
    entry.t = (entry.t + direction * car.speed * dt / world.routeLength + 1) % 1;
    car.root.visible = distance < 160;
    if (!car.root.visible) continue;
    const offset = world.sweepBuildingCollision(pose.point.x, pose.point.z, pose.point.x, pose.point.z, 0.9)
      ? world.getPoint(entry.t).point
      : pose.point;
    car.root.position.set(offset.x, terrainHeight(offset.x, offset.z) + 0.04, offset.z);
    car.root.rotation.y = yaw;
    updateCarVisuals(car, dt, state.time);
  }
}

function stopVehicle() {
  state.speed = 0;
  state.steer = 0;
  state.reverse = false;
  state.boost = 0;
  player.speed = 0;
  player.steer = 0;
  player.root.rotation.z = 0;
}

function placeOnFoot(position, yaw) {
  touchControls.clear();
  clearCameraDrag();
  state.onFoot = true;
  hud.setOnFoot(true, true);
  state.walkYaw = yaw;
  state.walkSpeed = 0;
  avatar.root.position.copy(position);
  avatar.root.rotation.y = yaw;
  avatar.root.visible = true;
  setAiming(false);
  state.cameraOrbitYaw = 0;
  state.cameraOrbitPitch = 0.18;
  snapCamera = true;
}

function toggleVehicle() {
  if (!state.active || state.paused || state.finished || inCustody()) return;
  const position = player.root.position;
  if (state.onFoot) {
    if (avatar.root.position.distanceTo(position) > 3.8) {
      hud.toast('MOVE CLOSER TO YOUR CAR', 1600);
      return;
    }
    touchControls.clear();
    clearCameraDrag();
    state.onFoot = false;
    hud.setOnFoot(false, true);
    avatar.root.visible = false;
    setAiming(false);
    state.cameraOrbitYaw = 0;
    state.cameraOrbitPitch = 0.27;
    snapCamera = true;
    return;
  }
  if (Math.abs(state.speed) > 0.8) {
    hud.toast('STOP THE CAR TO GET OUT', 1600);
    return;
  }
  for (const side of [1, -1]) {
    const x = position.x + Math.cos(state.yaw) * 1.95 * side;
    const z = position.z - Math.sin(state.yaw) * 1.95 * side;
    if (world.sweepMovementCollision(position.x, position.z, x, z, 0.32)) continue;
    if (traffic.some(({ car }) => car.root.visible && Math.hypot(car.root.position.x - x, car.root.position.z - z) < 1.55)) continue;
    stopVehicle();
    placeOnFoot(walkTarget.set(x, terrainHeight(x, z) + 0.06, z), state.yaw);
    return;
  }
  hud.toast('NO ROOM TO OPEN THE DOOR', 1500);
}

function updateWalking(dt) {
  if (state.aiming) {
    moveAim(
      (Number(keyboard.has('arrowleft')) - Number(keyboard.has('arrowright'))) * dt * 1.65,
      (Number(keyboard.has('arrowup')) - Number(keyboard.has('arrowdown'))) * dt * 1.15,
    );
  }
  const viewYaw = state.walkYaw + state.cameraOrbitYaw;
  const walkingKey = (key, arrow) => hasInput(key) || (!state.aiming && hasInput(arrow));
  const forwardInput = Number(walkingKey('w', 'arrowup')) - Number(walkingKey('s', 'arrowdown'));
  const sideInput = Number(walkingKey('a', 'arrowleft')) - Number(walkingKey('d', 'arrowright'));
  const position = avatar.root.position;
  movement.set(
    Math.sin(viewYaw) * forwardInput + Math.cos(viewYaw) * sideInput,
    0,
    Math.cos(viewYaw) * forwardInput - Math.sin(viewYaw) * sideInput,
  );
  const length = movement.length();
  let pace = length > 0 ? state.aiming ? 1.75 : hasInput('shift') ? 5.3 : 2.0 : 0;
  state.walkSpeed = THREE.MathUtils.damp(state.walkSpeed, pace, 11, dt);
  if (pace > 0) {
    movement.multiplyScalar(1 / length);
    walkTarget.copy(position).addScaledVector(movement, state.walkSpeed * dt);
    walkTarget.x = THREE.MathUtils.clamp(walkTarget.x, -world.worldLimit, world.worldLimit);
    walkTarget.z = THREE.MathUtils.clamp(walkTarget.z, -world.worldLimit, world.worldLimit);
    const hit = world.sweepMovementCollision(position.x, position.z, walkTarget.x, walkTarget.z, 0.32);
    const canMove = !hit && ![player, ...nearTraffic()].some(car => {
      const dx = walkTarget.x - car.root.position.x;
      const dz = walkTarget.z - car.root.position.z;
      const yaw = car.root.rotation.y;
      return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < 1.25
        && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < 2.3;
    });
    if (canMove) position.copy(walkTarget);
    else pace = 0;
    if (!state.aiming) {
      const targetYaw = Math.atan2(movement.x, movement.z);
      const angle = Math.atan2(Math.sin(targetYaw - avatar.root.rotation.y), Math.cos(targetYaw - avatar.root.rotation.y));
      avatar.root.rotation.y += angle * (1 - Math.exp(-12 * dt));
    }
  }
  position.y = terrainHeight(position.x, position.z) + 0.06;
  if (state.aiming) avatar.root.rotation.y = viewYaw;
  animateAvatar(avatar, dt, pace ? state.walkSpeed : 0, state.aiming ? getAimDirection(viewYaw) : undefined);
}

function nearTraffic() {
  return traffic.filter(({ car }) => car.root.visible).map(({ car }) => car);
}

function setAiming(aiming) {
  if (state.aiming !== aiming) {
    snapCamera = true;
    clearCameraDrag();
  }
  state.aiming = aiming;
  state.tagTime = 0;
  if (aiming) state.aimPitch = -0.045;
  pulse.setVisible(aiming);
  updatePulseHUD();
}

function togglePulse() {
  if (!state.active || state.paused || !state.onFoot || inCustody()) return;
  setAiming(!state.aiming);
}

function moveAim(yawChange, pitchChange) {
  state.cameraOrbitYaw += yawChange;
  state.aimPitch = THREE.MathUtils.clamp(state.aimPitch + pitchChange, -0.69, 0.58);
}

function getAimDirection(yaw) {
  const horizontal = Math.cos(state.aimPitch);
  return aimDirection.set(Math.sin(yaw) * horizontal, Math.sin(state.aimPitch), Math.cos(yaw) * horizontal);
}

function updatePulseHUD() {
  hud.setPulse({
    aiming: state.aiming && state.active && !state.paused && !inCustody(),
    charge: pulse.charges,
    capacity: pulse.capacity,
    recharging: pulse.rechargeRemaining > 0,
    tagged: state.tagTime > 0,
  });
}

function firePulse() {
  if (!state.active || state.paused || !state.onFoot || !state.aiming || inCustody()) return;
  if (snapCamera) updateCamera(0);
  const targets = state.mode === 'relay' ? [...relay.tagTargets, ...pedestrians] : pedestrians;
  if (!pulse.fire(avatar.root.position, camera, world, targets, (target, direction) => {
    state.tagTime = 0.21;
    if (state.mode === 'relay' && relay.tag(target)) return;
    if (!pedestrians.includes(target)) return;
    const reaction = reactToPedestrian(target, direction.x, direction.z, 'pulse');
    if (reaction) speakLine(reaction);
    if (state.mode === 'relay') dispatchPolice('PATROL DISPATCHED · INCIDENT REPORTED');
  })) return;
  audio.playPulse();
  state.cameraShake = 0.18;
  if (state.mode !== 'relay') dispatchPolice('PATROL DISPATCHED · PULSE REPORTED');
}

function updatePlayer(dt) {
  const performance = GARAGE_CARS[selectedCarId].performance;
  const topSpeed = performance.topSpeed / 3.6;
  const up = hasInput('w') || hasInput('arrowup');
  const down = hasInput('s') || hasInput('arrowdown');
  const left = hasInput('a') || hasInput('arrowleft');
  const rightKey = hasInput('d') || hasInput('arrowright');
  const drift = hasInput(' ');
  const nitro = !state.reverse && hasInput('shift') && state.nitro > 0 && state.speed > 2;
  // At yaw 0 the car points south (+Z); positive yaw turns left (east).
  const steer = (left ? 1 : 0) - (rightKey ? 1 : 0);

  const oldX = player.root.position.x;
  const oldZ = player.root.position.z;
  const speedRatio = Math.min(Math.abs(state.speed) / topSpeed, 1);
  const launchAcceleration = 27.78 / performance.zeroTo100 * 1.08;
  const gearDirection = state.reverse ? -1 : 1;
  if (up) state.speed += gearDirection * launchAcceleration * (1 - speedRatio * 0.76) * dt;
  if (down && Math.abs(state.speed) > 0.35) state.speed -= Math.sign(state.speed) * 18 * dt;
  else if (down) state.speed = 0;
  if (!up && !down) state.speed -= Math.sign(state.speed) * (drift ? 5.8 : 1.7) * dt;
  state.speed -= Math.sign(state.speed) * (0.22 + state.speed * state.speed * 0.00009) * dt;
  if (nitro) {
    state.speed += launchAcceleration * 0.48 * dt;
    state.nitro = Math.max(0, state.nitro - 30 * dt);
  } else {
    state.nitro = Math.min(100, state.nitro + 8.5 * dt);
  }
  state.offroadClock -= dt;
  if (state.offroadClock <= 0) {
    state.offroad = nearestRoadDistance(player.root.position.x, player.root.position.z) > world.roadWidth * 0.5 + 5;
    state.offroadClock = 0.18;
  }
  if (state.offroad) state.speed -= Math.sign(state.speed) * 8.5 * dt;
  const nitroTopSpeed = topSpeed + (nitro ? 12 / 3.6 : 0);
  state.speed = THREE.MathUtils.clamp(state.speed, -13, nitroTopSpeed);

  const speedFactor = Math.min(Math.abs(state.speed) / 3.5, 1);
  const steeringAngle = steer * (drift ? 0.58 : 0.48) * (1 - speedRatio * 0.52);
  const bicycleRate = (state.speed / 2.9) * Math.tan(steeringAngle);
  const maxYawRate = (drift ? 1.42 : 1.05) * (1 - speedRatio * 0.62);
  state.yaw += THREE.MathUtils.clamp(bicycleRate, -maxYawRate, maxYawRate) * dt * speedFactor;
  state.steer = THREE.MathUtils.damp(state.steer, steer * (drift ? 0.55 : 0.4), 8, dt);
  forward.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  player.root.position.x += forward.x * state.speed * dt;
  player.root.position.z += forward.z * state.speed * dt;
  player.root.position.x = THREE.MathUtils.clamp(player.root.position.x, -world.worldLimit, world.worldLimit);
  player.root.position.z = THREE.MathUtils.clamp(player.root.position.z, -world.worldLimit, world.worldLimit);
  const buildingImpact = world.sweepMovementCollision(oldX, oldZ, player.root.position.x, player.root.position.z, 1.55);
  if (buildingImpact) {
    player.root.position.x = buildingImpact.x;
    player.root.position.z = buildingImpact.z;
    if (state.collisionCooldown <= 0) {
      const impactStrength = Math.min(1, Math.abs(state.speed) / 36);
      state.speed *= -0.08;
      state.cameraShake = 0.22 + impactStrength * 0.42;
      state.collisionCooldown = 0.55;
      audio.impact(impactStrength);
      hud.toast(buildingImpact.rail ? 'BRIDGE RAIL IMPACT · CAR STOPPED' : 'BUILDING IMPACT · CAR STOPPED', 1300);
    }
  }
  player.root.position.y = terrainHeight(player.root.position.x, player.root.position.z) + 0.04;
  player.root.rotation.y = state.yaw;
  player.root.rotation.z = THREE.MathUtils.damp(player.root.rotation.z, -state.steer * (drift ? 0.12 : 0.045), 7, dt);
  player.speed = state.speed;
  player.steer = state.steer;
  updateCarVisuals(player, dt, state.time);
  state.collisionCooldown = Math.max(0, state.collisionCooldown - dt);
  resolveTrafficCollisions();
  resolvePedestrianCollisions(oldX, oldZ);

  const gearThresholds = performance.gears === 7
    ? [0.19, 0.32, 0.46, 0.61, 0.76, 0.9, 1]
    : [0.17, 0.29, 0.41, 0.53, 0.66, 0.79, 0.91, 1];
  const drivenRatio = Math.min(Math.abs(state.speed) / topSpeed, 0.999);
  const nextGear = state.speed < -0.5 ? 1 : Math.max(1, gearThresholds.findIndex(limit => drivenRatio <= limit) + 1);
  const gearLow = nextGear === 1 ? 0 : gearThresholds[nextGear - 2];
  const gearHigh = gearThresholds[nextGear - 1];
  const gearRpm = THREE.MathUtils.clamp((drivenRatio - gearLow) / Math.max(0.01, gearHigh - gearLow), 0, 1);
  state.gear = nextGear;
  state.rpm = state.reverse || state.speed < -0.5
    ? performance.idleRpm + (up || down ? 1050 : 120)
    : performance.idleRpm + gearRpm * (performance.redlineRpm - performance.idleRpm) * (up ? 1 : 0.72);
  const targetBoost = performance.turboCount ? (up ? 0.22 + speedRatio * 0.46 + (nitro ? 0.22 : 0) : 0) : 0;
  state.boost = THREE.MathUtils.damp(state.boost, targetBoost, up ? 2.6 : 1.65, dt);
  audio.update({
    speed: state.speed,
    rpm: state.rpm,
    throttle: up,
    boost: state.boost,
    slip: drift ? Math.abs(state.steer) : 0,
    gear: state.reverse || state.speed < -0.5 ? 'R' : state.gear,
  });
}

function resolveTrafficCollisions() {
  if (state.collisionCooldown > 0) return;
  for (const car of nearTraffic()) {
    const dx = player.root.position.x - car.root.position.x;
    const dz = player.root.position.z - car.root.position.z;
    const distance = Math.hypot(dx, dz);
    const collisionRadius = 2.45;
    if (distance >= collisionRadius) continue;
    const nx = distance > 0.001 ? dx / distance : Math.sin(state.yaw);
    const nz = distance > 0.001 ? dz / distance : Math.cos(state.yaw);
    player.root.position.x = car.root.position.x + nx * (collisionRadius + 0.08);
    player.root.position.z = car.root.position.z + nz * (collisionRadius + 0.08);
    const playerVx = Math.sin(state.yaw) * state.speed;
    const playerVz = Math.cos(state.yaw) * state.speed;
    const otherVx = Math.sin(car.root.rotation.y) * car.speed;
    const otherVz = Math.cos(car.root.rotation.y) * car.speed;
    const relativeImpact = Math.min(1, Math.hypot(playerVx - otherVx, playerVz - otherVz) / 40);
    state.speed *= 1 - relativeImpact * 0.62;
    state.yaw += nx * relativeImpact * 0.11;
    state.cameraShake = 0.18 + relativeImpact * 0.5;
    state.collisionCooldown = 0.65;
    audio.impact(relativeImpact);
    hud.toast('TRAFFIC IMPACT · CONTROL THE CAR', 1300);
    if (relativeImpact > 0.62) dispatchPolice('PATROL DISPATCHED · COLLISION REPORTED');
    break;
  }
}

let lastVoice = -Infinity;

function speakLine(id, duration = 3200) {
  const { speaker, text } = dialogueLines.get(id);
  hud.dialogue(speaker, text, duration);
  if (!audio.enabled || state.time - lastVoice < 1.6) return;
  lastVoice = state.time;
  audio.playDialogue(id);
}

function dispatchPolice(message) {
  const mode = state.mode === 'pursuit' || stories.pursuitStarted ? 'pursuit' : state.mode;
  const dispatched = police.start({ position: visiblePlayer().position, yaw: state.onFoot ? avatar.root.rotation.y : state.yaw, mode });
  if (dispatched) hud.toast(message, 2500);
  return dispatched;
}

function resolvePedestrianCollisions(oldX, oldZ) {
  if (state.collisionCooldown > 0 || Math.abs(state.speed) < 2.2) return;
  const position = player.root.position;
  const dx = position.x - oldX;
  const dz = position.z - oldZ;
  const distanceSquared = dx * dx + dz * dz || 1;
  for (const person of pedestrians) {
    const near = person.root.position;
    const t = THREE.MathUtils.clamp(((near.x - oldX) * dx + (near.z - oldZ) * dz) / distanceSquared, 0, 1);
    const separationX = near.x - (oldX + dx * t);
    const separationZ = near.z - (oldZ + dz * t);
    const distance = Math.hypot(separationX, separationZ);
    if (distance > 1.65) continue;
    const nx = distance > 0.01 ? separationX / distance : Math.cos(state.yaw);
    const nz = distance > 0.01 ? separationZ / distance : -Math.sin(state.yaw);
    const reaction = reactToPedestrian(person, nx, nz);
    if (!reaction) continue;
    position.x = oldX;
    position.z = oldZ;
    state.speed *= 0.30;
    state.cameraShake = 0.32;
    state.collisionCooldown = 0.75;
    audio.impact(0.55);
    speakLine(reaction);
    dispatchPolice('PATROL DISPATCHED · COLLISION REPORTED');
    break;
  }
}

function updatePolice(dt) {
  const actor = visiblePlayer();
  const event = police.update(dt, {
    position: actor.position, yaw: actor.rotation.y,
    speed: state.onFoot ? state.walkSpeed : state.speed, inCar: !state.onFoot, time: state.time,
  });
  if (event === 'arrested') {
    clearGameInput();
    touchControls.setActive(false);
    stopVehicle();
    setAiming(false);
    pulse.reset();
    state.walkSpeed = 0;
    speakLine(state.onFoot ? 'police-arrest-foot' : 'police-arrest-car');
  } else if (event === 'jailed') {
    prisoner.root.position.copy(police.cellPosition);
    prisoner.root.rotation.y = 0.1;
  } else if (event === 'released') {
    if (state.mode === 'story') stories.retry();
    else if (state.mode === 'relay') relay.start();
    else state.mode = 'free';
    const { point, yaw } = state.mode === 'story' ? world.getPoint(stories.spawnT)
      : state.mode === 'relay' ? world.getPoint(relay.spawnT) : police.releasePose;
    hud.setMode(state.mode);
    world.setRouteVisible?.(state.mode === 'story');
    pulse.reset();
    setCarPose(player, point.x, point.z, yaw);
    state.yaw = yaw;
    placeOnFoot(walkTarget.set(
      point.x + Math.cos(yaw) * 2.25,
      terrainHeight(point.x, point.z) + 0.06,
      point.z - Math.sin(yaw) * 2.25,
    ), yaw);
    clearGameInput();
    touchControls.setActive(canPlay());
    speakLine('player-release', 4300);
    hud.toast('RELEASED · YOUR CAR IS NEARBY', 2300);
  } else if (event === 'escaped') {
    if (state.mode === 'pursuit') finishRun(true, 'You got away.', 'The patrol lost contact.');
    else hud.toast('PATROL LOST CONTACT', 2200);
  }
  if (police.stage === 'jail') {
    const walking = police.remaining < 1.8;
    if (walking) {
      const t = THREE.MathUtils.clamp((1.8 - police.remaining) / 1.8, 0, 1);
      const start = police.cellPosition;
      prisoner.root.position.x = THREE.MathUtils.lerp(start.x, 0, Math.min(t * 1.65, 1));
      prisoner.root.position.z = THREE.MathUtils.lerp(start.z, 1.1, t);
      prisoner.root.rotation.y = t < 0.6 ? 0.42 : 0;
    }
    animateAvatar(prisoner, dt, walking ? 1.55 : 0);
  }
}

function updateEvent(dt) {
  if (state.mode === 'free' || inCustody()) return;
  state.elapsed += dt;
  if (state.mode === 'relay') {
    updateRelay(dt);
    return;
  }
  if (state.mode === 'story') {
    updateStory(dt);
    return;
  }
  state.timer = Math.max(0, state.eventDuration - state.elapsed);
  if (state.mode === 'sprint' || state.mode === 'delivery') {
    const targetT = (0.02 + (state.gatesPassed + 1) / state.gateCount) % 1;
    world.moveGate(gate, targetT);
    const distance = Math.hypot(player.root.position.x - gate.position.x, player.root.position.z - gate.position.z);
    if (!state.onFoot && distance < 7.6) {
      state.gatesPassed += 1;
      if (state.gatesPassed >= state.gateCount) {
        finishRun(true, state.mode === 'delivery' ? 'Delivery complete.' : 'Clean run.', state.mode === 'delivery' ? 'All five drop points reached on time.' : 'All eight gates cleared. Central Pune is yours.');
      } else {
        hud.toast(state.mode === 'delivery' ? `DROP POINT ${state.gatesPassed} / ${state.gateCount}` : `CHECKPOINT ${state.gatesPassed} / ${state.gateCount}`, 1200);
      }
    }
    if (state.timer <= 0 && !state.finished) finishRun(false, 'Time expired.', state.mode === 'delivery' ? 'The delivery clock ran out before the final drop point.' : 'The sprint clock ran out before the final checkpoint.');
  } else if (state.mode === 'pursuit') {
    if (state.timer <= 0 && !state.finished) {
      police.reset();
      finishRun(true, 'Shift complete.', 'You survived the interceptor run.');
    }
  }
}

function updateStory(dt) {
  const actor = visiblePlayer();
  const outcome = stories.update(dt, actor.position, state.onFoot, police.stage);
  if (outcome === 'dispatch' && !dispatchPolice('DISPATCH SIGNAL RECEIVED · PATROL INBOUND')) {
    stories.pursuitStarted = false;
  }
  if (outcome === 'complete') {
    finishRun(true, 'Pune Stories complete.', 'All four jobs are in the books.');
    return;
  }
  if (outcome === 'next') hud.toast('NEW MISSION · ' + stories.current.title, 2600);
  if (outcome === 'retry') hud.toast('TIME EXPIRED · MISSION RESTARTED', 2300);
  gate.visible = stories.target !== null;
  if (gate.visible) world.moveGate(gate, stories.target);
}

function updateRelay(dt) {
  const outcome = relay.update(dt, {
    position: visiblePlayer().position, onFoot: state.onFoot, vehiclePosition: player.root.position,
  });
  if (outcome === 'arrived') {
    speakLine('medha-relay', 4100);
  }
  if (outcome === 'tagging') {
    const touch = root.classList.contains('touch-input');
    hud.toast(touch ? 'DRAW PULSE · SWIPE TO AIM · TAP TO TAG' : 'Q DRAW PULSE · DRAG TO AIM · CLICK TO TAG', 4200);
  }
  if (outcome === 'collected') hud.toast('PARCEL SECURED · BACK TO YOUR CAR', 2600);
  if (outcome === 'delivery') dispatchPolice('PATROL INBOUND · REACH THE HANDOFF');
  if (outcome === 'complete') finishRun(true, 'Relay complete.', 'The late-night parcel reached its handoff.');
  if (outcome === 'failed') finishRun(false, 'Handoff missed.', 'The relay timer ran out.');
}

function updateCamera(dt) {
  const actor = visiblePlayer();
  const position = actor.position;
  const onFoot = state.onFoot;
  const aiming = onFoot && state.aiming;
  const distance = aiming ? 2.55 : onFoot ? 3.8 + state.cameraIndex * 1.35 : cameraDistances[state.cameraIndex];
  const yaw = onFoot ? state.walkYaw : state.yaw;
  const cameraYaw = yaw + state.cameraOrbitYaw;
  const eyeHeight = aiming ? 1.59 : onFoot ? 1.55 : 1.10;
  const shoulder = aiming ? -0.68 : 0;
  lookAtTarget.set(position.x, position.y + eyeHeight, position.z);
  desiredCamera.set(
    position.x - Math.sin(cameraYaw) * distance + Math.cos(cameraYaw) * shoulder,
    lookAtTarget.y + (aiming ? 0.12 : distance * Math.tan(state.cameraOrbitPitch)),
    position.z - Math.cos(cameraYaw) * distance - Math.sin(cameraYaw) * shoulder,
  );
  const obstructed = world.sweepBuildingCollision(position.x, position.z, desiredCamera.x, desiredCamera.z, 0.24);
  if (obstructed) {
    const fraction = Math.max(0.12, Math.hypot(obstructed.x - position.x, obstructed.z - position.z) / distance);
    desiredCamera.lerp(lookAtTarget, 1 - fraction);
  }
  cameraTarget.lerp(desiredCamera, snapCamera || obstructed ? 1 : 1 - Math.exp(-(onFoot ? 10 : 5.5) * dt));
  snapCamera = false;
  state.cameraShake = THREE.MathUtils.damp(state.cameraShake, 0, 7, dt);
  if (!onFoot) {
    lookAtTarget.x += Math.sin(yaw) * 2.4;
    lookAtTarget.z += Math.cos(yaw) * 2.4;
  }
  camera.position.copy(cameraTarget);
  if (state.cameraShake > 0.002) {
    camera.position.x += Math.sin(state.time * 91) * state.cameraShake * 0.12;
    camera.position.y += Math.cos(state.time * 77) * state.cameraShake * 0.07;
  }
  if (aiming) lookAtTarget.copy(camera.position).addScaledVector(getAimDirection(cameraYaw), 14);
  camera.lookAt(lookAtTarget);
  camera.updateMatrixWorld();
  if (headlights.visible) {
    const carPosition = player.root.position;
    const dx = Math.sin(state.yaw), dz = Math.cos(state.yaw);
    headlights.position.set(carPosition.x + dx * 2.24, carPosition.y + 0.72, carPosition.z + dz * 2.24);
    headlights.target.position.set(carPosition.x + dx * 24, carPosition.y + 0.17, carPosition.z + dz * 24);
  }
  sun.target.position.copy(position);
  sun.position.set(position.x - 170, position.y + 250, position.z + 145);
  const fov = aiming ? 47 : onFoot ? 59 : 64 + Math.min(Math.abs(state.speed) / (GARAGE_CARS[selectedCarId].performance.topSpeed / 3.6), 1) * 11;
  if (Math.abs(cameraLastFov - fov) > 0.3) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
    cameraLastFov = fov;
  }
  police.updateCamera(camera);
}

function updateHUD() {
  const actor = visiblePlayer();
  const performance = GARAGE_CARS[selectedCarId].performance;
  const relayActive = state.mode === 'relay' && !state.finished;
  const story = relayActive ? relay.current : state.mode === 'story' && !state.finished ? stories.current : null;
  const marker = relayActive ? relay.marker : gate;
  const nearCar = avatar.root.position.distanceTo(player.root.position) <= 3.8;
  hud.setOnFoot(state.onFoot, nearCar, state.active);
  hud.setCustody(police.stage, police.remaining);
  updatePulseHUD();
  hud.update({
    speed: state.speed, gear: state.reverse || state.speed < -0.5 ? 'R' : state.gear, reverse: state.reverse, rpm: state.rpm, rpmMax: performance.redlineRpm, nitro: state.nitro,
    mode: state.mode, heat: police.heat, copDistance: police.distance, wanted: police.stage === 'pursuit',
    district: world.districtAt(actor.position.x, actor.position.z),
    timer: relayActive ? relay.remaining : story ? stories.remaining : state.timer,
    timerVisible: relayActive || (story ? stories.remaining > 0 : state.mode !== 'free' && state.mode !== 'story'),
    onFoot: state.onFoot, x: actor.position.x, z: actor.position.z, yaw: actor.rotation.y,
    route: world.route, roads: world.roads, buildings: world.buildings, mapBounds: world.mapBounds, mapScale: world.mapScale,
    gate: marker, cops: police.root, offroad: state.offroad,
    fps: state.fps, showFps: state.showFps, story,
  });
  if (state.mode === 'sprint') hud.setProgress(`GATES  ${state.gatesPassed} / ${state.gateCount}`);
  if (state.mode === 'delivery') hud.setProgress(`DROP POINTS  ${state.gatesPassed} / ${state.gateCount}`);
  if (state.mode === 'pursuit') hud.setProgress(police.stage === 'idle' ? 'CONTACT LOST' : 'ESCAPE THE PATROL');
  if (state.mode === 'free') hud.setProgress(state.onFoot ? 'ON FOOT' : 'FREE DRIVE');
  if (relayActive) {
    hud.setProgress(story.progress);
    hud.setMarker(marker?.visible ? Math.hypot(actor.position.x - marker.position.x, actor.position.z - marker.position.z) : null);
  } else if (story) {
    hud.setProgress(`MISSION ${stories.index + 1} / ${stories.count}`);
    hud.setMarker(stories.marker ? Math.hypot(actor.position.x - stories.marker.x, actor.position.z - stories.marker.z) : null);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(0, (now - lastFrame) / 1000);
  const dt = Math.min(elapsed, 0.05);
  lastFrame = now;
  state.time += dt;
  if (elapsed > 1) { fpsClock = 0; fpsFrames = 0; }
  else { fpsClock += elapsed; fpsFrames++; }
  if (fpsClock >= 0.5) { state.fps = fpsFrames / fpsClock; fpsClock = 0; fpsFrames = 0; }
  if (state.active && !state.paused && !inCustody()) renderQuality.observeFrame(elapsed * 1000);
  else renderQuality.resetSamples();
  if (!state.active) {
    state.idleTime += dt;
    const pose = world.getPoint(0.02 + Math.sin(state.idleTime * 0.018) * 0.006);
    if (!state.finished) {
      player.root.position.set(pose.point.x, terrainHeight(pose.point.x, pose.point.z) + 0.04, pose.point.z);
      state.yaw = pose.yaw;
      player.root.rotation.y = state.yaw;
    }
    updateCarVisuals(player, dt, state.time);
  } else if (!state.paused && !state.finished) {
    if (!inCustody()) {
      if (state.onFoot) updateWalking(dt);
      else updatePlayer(dt);
    }
    updatePolice(dt);
    if (state.active) updateEvent(dt);
  }
  if (!state.active || state.paused || state.onFoot || inCustody()) {
    audio.update({ speed: 0, rpm: GARAGE_CARS[selectedCarId].performance.idleRpm, throttle: false, boost: 0, gear: 1, parked: true });
  }
  police.updateSiren(audio, state.time, !state.active || state.paused);
  if (!state.paused) {
    updateTraffic(dt);
    updatePedestrians(pedestrians, dt, visiblePlayer().position);
    state.tagTime = Math.max(0, state.tagTime - dt);
    pulse.update(dt);
  }
  updateCamera(dt);
  state.uiClock += dt;
  if (state.uiClock > 0.075) { state.uiClock = 0; updateHUD(); }
  if (!police.render(renderer, camera)) renderer.render(scene, camera);
}

requestAnimationFrame(frame);
