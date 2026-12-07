export class RacingHUD {
  constructor() {
    this.byId = id => document.getElementById(id);
    this.map = this.byId('minimap');
    this.ctx = this.map.getContext('2d');
    this.mapBase = document.createElement('canvas');
    this.mapBase.width = this.map.width; this.mapBase.height = this.map.height;
    this.mapBaseCtx = this.mapBase.getContext('2d');
    this.mapBaseReady = false;
    this.handlers = {};
  }

  bind(handlers) {
    this.handlers = handlers;
    this.byId('relay-button').addEventListener('click', () => handlers.start('relay'));
    this.byId('stories-button').addEventListener('click', () => handlers.start('story'));
    this.byId('free-drive-button').addEventListener('click', () => handlers.start('free'));
    this.byId('sprint-button').addEventListener('click', () => handlers.start('sprint'));
    this.byId('pursuit-button').addEventListener('click', () => handlers.start('pursuit'));
    this.byId('delivery-button').addEventListener('click', () => handlers.start('delivery'));
    this.byId('pause-button').addEventListener('click', handlers.pause);
    this.byId('resume-button').addEventListener('click', handlers.resume);
    this.byId('menu-button').addEventListener('click', handlers.menu);
    this.byId('results-menu-button').addEventListener('click', handlers.menu);
    this.byId('again-button').addEventListener('click', handlers.again);
    this.byId('restart-button').addEventListener('click', handlers.again);
    this.byId('quality-button').addEventListener('click', handlers.quality);
    this.byId('audio-button').addEventListener('click', handlers.audio);
    this.byId('reverse-button').addEventListener('click', handlers.reverse);
    this.byId('touch-reverse').addEventListener('click', handlers.reverse);
    this.byId('touch-camera').addEventListener('click', handlers.camera);
    this.byId('touch-recharge').addEventListener('click', handlers.recharge);
    this.byId('interact-button').addEventListener('click', handlers.interact);
    this.byId('pulse-button').addEventListener('click', handlers.equipPulse);
    this.byId('garage-grid').querySelectorAll('[data-car]').forEach(button => {
      button.addEventListener('click', () => handlers.selectCar(button.dataset.car));
    });
  }

  showStart() { this.byId('start-screen').classList.remove('hidden'); }
  hideStart() { this.byId('start-screen').classList.add('hidden'); }
  setPaused(value) { this.byId('pause-screen').classList.toggle('hidden', !value); }
  showResults({ won, title, copy, time }) {
    this.byId('result-kicker').textContent = won ? 'EVENT COMPLETE' : 'RUN OVER';
    this.byId('result-title').textContent = title;
    this.byId('result-copy').textContent = copy;
    this.byId('result-time').textContent = time;
    this.byId('results-screen').classList.remove('hidden');
  }
  hideResults() { this.byId('results-screen').classList.add('hidden'); }
  setMode(mode) {
    const names = { relay: 'MIDNIGHT RELAY', story: 'PUNE STORIES', free: 'FREE DRIVE', sprint: 'PUNE CITY SPRINT', pursuit: 'INTERCEPTOR RUN', delivery: 'DELIVERY RUN' };
    const info = {
      relay: ['PUNE AFTER DARK', 'Midnight Relay', 'Drive to the meeting point.'],
      story: ['PUNE STORIES', 'First Call', 'Drive to the first marker.'],
      free: ['PUNE · OPEN CITY', 'Find your line.', 'Drive real central Pune streets and explore the city.'],
      sprint: ['CHECKPOINT EVENT', 'Stay on the gas.', 'Pass all 8 route gates before time expires.'],
      pursuit: ['POLICE INTERCEPTOR', 'Lose the patrol.', 'Keep moving and evade the interceptor.'],
      delivery: ['CITY DELIVERY', 'Make every drop.', 'Reach all five marked drop points before the timer expires.'],
    };
    this.byId('event-name').textContent = names[mode];
    this.byId('objective-kicker').textContent = info[mode][0];
    this.byId('objective-title').textContent = info[mode][1];
    this.byId('objective-copy').textContent = info[mode][2];
    this.byId('story-brief').classList.toggle('hidden', mode !== 'story' && mode !== 'relay');
    this.setMarker(null);
    this.byId('objective-progress').textContent = mode === 'sprint' ? 'GATES  0 / 8' : mode === 'delivery' ? 'DROP POINTS  0 / 5' : mode === 'pursuit' ? 'ESCAPE THE PATROL' : 'FREE DRIVE';
    this.byId('heat-card').classList.toggle('hidden', mode !== 'pursuit');
  }
  setProgress(text) { this.byId('objective-progress').textContent = text; }
  setMarker(distance) {
    const node = this.byId('objective-marker');
    node.classList.toggle('hidden', distance === null);
    if (distance !== null) node.textContent = `${Math.round(distance)} m to marker`;
  }
  setTimer(seconds, visible) {
    this.byId('event-timer').textContent = visible ? `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2, '0')}:${Math.floor(Math.max(0, seconds) % 60).toString().padStart(2, '0')}` : '--:--';
  }
  setQuality(label) { this.byId('quality-label').textContent = label.toUpperCase(); }
  setAudio(enabled) { this.byId('audio-label').textContent = enabled ? 'ON' : 'OFF'; }
  setReverse(enabled) {
    if (this.reverse === enabled) return;
    this.reverse = enabled;
    for (const id of ['reverse-button', 'touch-reverse']) {
      const button = this.byId(id);
      button.classList.toggle('active', enabled);
      button.setAttribute('aria-pressed', String(enabled));
      button.setAttribute('aria-label', enabled ? 'Shift to drive gear' : 'Shift to reverse gear');
    }
    this.byId('reverse-button').title = enabled ? 'Shift to drive (R)' : 'Shift to reverse (R)';
    this.byId('touch-reverse').textContent = enabled ? 'DRIVE' : 'REVERSE';
  }
  setSelectedCar(id) {
    this.byId('garage-grid').querySelectorAll('[data-car]').forEach(button => {
      const selected = button.dataset.car === id;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }
  toast(text, duration = 2200) {
    const node = this.byId('interaction-toast');
    node.textContent = text;
    node.classList.remove('hidden');
    clearTimeout(this.toastHandle);
    this.toastHandle = setTimeout(() => node.classList.add('hidden'), duration);
  }
  setOnFoot(onFoot, nearCar, active = true) {
    this.byId('game-root').classList.toggle('on-foot', onFoot);
    this.byId('driving-controls').classList.toggle('hidden', onFoot || !active);
    this.byId('walking-controls').classList.toggle('hidden', !onFoot || !active);
    this.byId('vehicle-actions').classList.toggle('hidden', !active);
    this.byId('interact-button').classList.toggle('hidden', onFoot && !nearCar);
    this.byId('interact-label').textContent = onFoot ? 'Enter car' : 'Exit car';
    this.byId('pulse-button').classList.toggle('hidden', !onFoot);
  }

  setPulse({ aiming, charge = 0, capacity = 1, recharging = false, tagged = false }) {
    this.byId('game-root').classList.toggle('pulse-aiming', aiming);
    this.byId('crosshair').classList.toggle('hidden', !aiming);
    this.byId('crosshair').classList.toggle('tagged', tagged);
    this.byId('pulse-card').classList.toggle('hidden', !aiming);
    this.byId('aim-controls').classList.toggle('hidden', !aiming);
    this.byId('pulse-button').setAttribute('aria-pressed', String(aiming));
    this.byId('pulse-label').textContent = aiming ? 'Holster Pulse' : 'Draw Pulse';
    if (!aiming) return;
    this.byId('pulse-charge').textContent = `${charge} / ${capacity}`;
    this.byId('pulse-fill').style.width = `${charge / capacity * 100}%`;
    const touch = this.byId('game-root').classList.contains('touch-input');
    const rechargeHint = touch ? 'TAP RECHARGE' : 'PRESS R TO RECHARGE';
    const fireHint = touch ? 'SWIPE TO AIM · TAP THE VIEW' : 'CLICK OR SPACE TO FIRE';
    this.byId('pulse-caption').textContent = recharging ? 'RECHARGING…' : charge === 0 ? rechargeHint : fireHint;
  }

  setCustody(stage, remaining) {
    const custody = stage === 'arrest' || stage === 'jail';
    this.byId('game-root').classList.toggle('in-custody', custody);
    this.byId('custody-card').classList.toggle('hidden', !custody);
    this.byId('pause-button').disabled = custody;
    if (!custody) return;
    const title = stage === 'arrest' ? 'In custody' : 'Holding cell';
    const status = stage === 'arrest' ? 'Being taken into custody' : `Release in ${Math.ceil(remaining)}s`;
    const titleNode = this.byId('custody-title');
    const statusNode = this.byId('custody-status');
    if (titleNode.textContent !== title) titleNode.textContent = title;
    if (statusNode.textContent !== status) statusNode.textContent = status;
  }

  dialogue(speaker, line, duration) {
    const node = this.byId('dialogue');
    this.byId('dialogue-speaker').textContent = speaker;
    this.byId('dialogue-line').textContent = line;
    clearTimeout(this.dialogueHandle);
    node.classList.remove('hidden');
    this.dialogueHandle = setTimeout(() => this.clearDialogue(), duration);
  }

  clearDialogue() {
    clearTimeout(this.dialogueHandle);
    this.byId('dialogue').classList.add('hidden');
  }
  setFps(visible, value) {
    const node = this.byId('fps-label');
    node.classList.toggle('hidden', !visible);
    if (visible) node.textContent = `${Math.round(value)} FPS`;
  }

  update({ speed, gear, reverse, rpm, rpmMax, nitro, mode, heat, copDistance, wanted, district, timer, timerVisible, onFoot, x, z, yaw, route, gate, cops, roads, buildings, mapBounds, mapScale, offroad, fps, showFps, story }) {
    this.byId('speed-value').textContent = Math.round(Math.abs(speed) * 3.6).toString().padStart(3, '0');
    this.byId('gear-value').textContent = reverse || speed < -0.5 ? 'R' : String(gear);
    this.setReverse(reverse);
    this.byId('rpm-value').textContent = (rpm / 1000).toFixed(1);
    this.byId('rpm-fill').style.width = `${Math.max(4, Math.min(100, rpm / rpmMax * 100))}%`;
    this.byId('nitro-fill').style.width = `${Math.max(0, nitro)}%`;
    this.byId('nitro-label').textContent = `${Math.round(nitro)}%`;
    this.byId('district-name').textContent = district.toUpperCase();
    this.setTimer(timer, timerVisible);
    this.byId('heat-card').classList.toggle('hidden', !wanted);
    if (wanted) {
      this.byId('heat-fill').style.width = `${Math.max(0, Math.min(100, heat))}%`;
      this.byId('heat-label').textContent = `${Math.round(heat)}%`;
      this.byId('police-distance').textContent = Number.isFinite(copDistance) ? `PATROL ${Math.round(copDistance)} M` : 'INTERCEPTOR: 1';
    }
    if (story) {
      this.byId('objective-title').textContent = story.title;
      this.byId('story-brief').textContent = story.brief;
    }
    this.byId('objective-copy').textContent = story?.instruction
      ?? (offroad && !onFoot ? 'Off road. Head back to the street.' : this.modeCopy(mode));
    this.setFps(showFps, fps);
    this.drawMap({ x, z, yaw, route, gate, cops, roads, buildings, mapBounds, mapScale });
  }

  modeCopy(mode) {
    if (mode === 'sprint') return 'Follow the route and hit every glowing checkpoint.';
    if (mode === 'pursuit') return 'Keep moving. Use nitro to open a gap on the patrol.';
    if (mode === 'delivery') return 'Follow the marker and reach each of the five drop points.';
    return 'Explore central Pune by car or on foot.';
  }

  drawMap({ x, z, yaw, route, gate, cops, roads, buildings, mapBounds, mapScale }) {
    const c = this.ctx; const w = this.map.width;
    if (!this.mapBaseReady) this.buildMapBase(roads, route, buildings, mapBounds, mapScale);
    c.clearRect(0, 0, w, w);
    c.drawImage(this.mapBase, 0, 0);
    const convert = (px, pz) => this.mapConvert(px, pz);
    if (gate?.visible) {
      const [gx, gy] = convert(gate.position.x, gate.position.z);
      c.beginPath(); c.arc(gx, gy, 5, 0, Math.PI * 2); c.fillStyle = '#ffd27d'; c.fill();
    }
    if (cops?.visible) {
      const [cx, cy] = convert(cops.position.x, cops.position.z);
      c.beginPath(); c.arc(cx, cy, 4.2, 0, Math.PI * 2); c.fillStyle = '#ff625e'; c.fill();
    }
    const [px, py] = convert(x, z);
    c.save(); c.translate(px, py); c.rotate(-yaw);
    c.beginPath(); c.moveTo(0, 7); c.lineTo(5, -5); c.lineTo(0, -3); c.lineTo(-5, -5); c.closePath();
    c.fillStyle = '#eff4dd'; c.shadowColor = '#eff4dd'; c.shadowBlur = 8; c.fill(); c.restore();
  }

  mapConvert(px, pz) {
    const { mapCenterX, mapCenterZ, mapFitScale } = this;
    const w = this.map.width;
    return [w / 2 + (px - mapCenterX) * mapFitScale, w / 2 + (pz - mapCenterZ) * mapFitScale];
  }

  buildMapBase(roads, route, buildings, bounds, mapScale) {
    const c = this.mapBaseCtx; const w = this.mapBase.width;
    const safeBounds = bounds || { minX: -2500, minZ: -2500, maxX: 2500, maxZ: 2500 };
    this.mapCenterX = (safeBounds.minX + safeBounds.maxX) / 2;
    this.mapCenterZ = (safeBounds.minZ + safeBounds.maxZ) / 2;
    const spanX = Math.max(1, safeBounds.maxX - safeBounds.minX);
    const spanZ = Math.max(1, safeBounds.maxZ - safeBounds.minZ);
    this.mapFitScale = Math.min((w - 20) / spanX, (w - 20) / spanZ);
    if (!Number.isFinite(this.mapFitScale)) this.mapFitScale = mapScale || 0.039;
    const convert = (px, pz) => this.mapConvert(px, pz);
    c.fillStyle = '#182521'; c.fillRect(0, 0, w, w);
    c.fillStyle = 'rgba(178, 176, 145, 0.18)';
    for (const building of buildings || []) {
      if (!building.points || building.points.length < 3) continue;
      c.beginPath();
      for (let i = 0; i < building.points.length; i++) {
        const [mx, my] = convert(building.points[i][0], building.points[i][1]);
        if (!i) c.moveTo(mx, my); else c.lineTo(mx, my);
      }
      c.closePath(); c.fill();
    }
    for (const road of roads || []) {
      if (!road.points || road.points.length < 2) continue;
      c.beginPath();
      for (let i = 0; i < road.points.length; i++) {
        const [mx, my] = convert(road.points[i][0], road.points[i][1]);
        if (!i) c.moveTo(mx, my); else c.lineTo(mx, my);
      }
      const major = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(road.class);
      c.strokeStyle = major ? '#758474' : '#46564c';
      c.lineWidth = Math.min(2.5, Math.max(0.35, (road.width || 5) * this.mapFitScale));
      c.stroke();
    }
    c.beginPath();
    for (let i = 0; i <= 260; i++) {
      const p = route.getPointAt(i / 260); const [mx, my] = convert(p.x, p.z);
      if (!i) c.moveTo(mx, my); else c.lineTo(mx, my);
    }
    c.closePath(); c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = '#879077'; c.lineWidth = 3.4; c.stroke();
    c.strokeStyle = '#e0c778'; c.lineWidth = 1.25; c.stroke();
    this.mapBaseReady = true;
  }
}
