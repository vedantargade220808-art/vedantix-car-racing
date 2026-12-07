const missions = [
  {
    title: 'First Call',
    brief: 'A garage near Deccan needs a driver. Take the marked route to the handover.',
    steps: [
      { t: 0.040, instruction: 'Drive through the first marker.' },
      { t: 0.061, instruction: 'Follow the next marker through the neighborhood.' },
      { t: 0.087, instruction: 'Bring the car to the garage marker.' },
    ],
  },
  {
    title: 'The Spare Part',
    brief: 'Pick up a replacement part and hand it over to the shop.',
    steps: [
      { t: 0.099, onFoot: true, instruction: 'Stop close to the marker, press E, and walk to the pickup.' },
      { t: 0.128, onFoot: true, instruction: 'Drive to the shop and deliver the part on foot.' },
    ],
  },
  {
    title: 'Last Delivery',
    brief: 'One final delivery needs to reach the depot before closing.',
    duration: 100,
    steps: [
      { t: 0.156, instruction: 'Drive to the marked junction before time runs out.' },
      { t: 0.188, onFoot: true, instruction: 'Park by the depot marker and deliver on foot.' },
    ],
  },
  {
    title: 'Blue Lights',
    brief: 'Take a timed training run against a city patrol.',
    steps: [
      { t: 0.205, instruction: 'Drive to the marker to start the interceptor drill.' },
      { pursuit: true, instruction: 'Stay out of custody until the drill ends or the patrol loses contact.' },
    ],
  },
];

const saveKey = 'vedantix-pune-stories-mission';

export class CityStories {
  constructor(world) {
    this.world = world;
    this.marker = null;
    this.reset();
  }

  get count() { return missions.length; }
  get mission() { return missions[this.index]; }
  get step() { return this.mission.steps[this.stepIndex]; }
  get target() { return this.step.t ?? null; }
  get spawnT() { return missions[this.index - 1]?.steps.at(-1).t ?? 0.02; }

  get current() {
    return {
      title: this.mission.title,
      brief: this.mission.brief,
      instruction: this.step.instruction,
    };
  }

  reset() {
    this.index = 0;
    this.retry();
  }

  start() {
    try {
      const index = Number(localStorage.getItem(saveKey));
      if (Number.isInteger(index) && index >= 0 && index < missions.length) this.index = index;
    } catch {
      // The campaign can still be played in a private or storage-restricted tab.
    }
    this.retry();
  }

  retry() {
    this.stepIndex = 0;
    this.remaining = this.mission.duration ?? 0;
    this.pursuitStarted = false;
    this.updateMarker();
  }

  updateMarker() {
    this.marker = this.target === null ? null : this.world.getPoint(this.target).point;
  }

  advance() {
    if (this.stepIndex + 1 < this.mission.steps.length) {
      this.stepIndex += 1;
      this.updateMarker();
      return null;
    }
    const completed = this.index + 1 === missions.length;
    try { localStorage.setItem(saveKey, completed ? '0' : String(this.index + 1)); } catch {}
    if (completed) return 'complete';
    this.index += 1;
    this.retry();
    return 'next';
  }

  update(dt, position, onFoot, policeStage) {
    if (this.remaining > 0) this.remaining = Math.max(0, this.remaining - dt);
    if (this.step.pursuit) {
      if (!this.pursuitStarted) {
        this.pursuitStarted = true;
        this.remaining = 38;
        if (policeStage === 'idle') return 'dispatch';
      }
      if (this.remaining === 0 || policeStage === 'idle') return this.advance();
      return null;
    }
    if (this.mission.duration && this.remaining === 0) {
      this.retry();
      return 'retry';
    }
    if (Boolean(this.step.onFoot) !== onFoot) return null;
    const distance = Math.hypot(position.x - this.marker.x, position.z - this.marker.z);
    return distance <= (this.step.onFoot ? 3.1 : 7.6) ? this.advance() : null;
  }
}
