const profiles = [
  { maxRatio: 0.9, maxPixels: 1_500_000, shadowSize: 1024 },
  { maxRatio: 1.05, maxPixels: 2_400_000, shadowSize: 1024 },
  { maxRatio: 1.5, maxPixels: Infinity, shadowSize: 2048 },
];
const modes = ['AUTO', 'HIGH', 'PERFORMANCE'];
const high = profiles.length - 1;

export class RenderQuality {
  constructor(renderer, shadow, { compact = false } = {}) {
    this.renderer = renderer;
    this.shadow = shadow;
    this.mode = 'AUTO';
    this.autoMax = compact ? 1 : high;
    this.autoProfile = this.autoMax;
    this.resetSamples();
  }

  resize(width, height, devicePixelRatio) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.devicePixelRatio = devicePixelRatio;
    this.apply();
  }

  cycleMode() {
    this.mode = modes[(modes.indexOf(this.mode) + 1) % modes.length];
    this.resetSamples();
    this.apply();
  }

  resetSamples() {
    this.sampleTime = 0;
    this.sampleFrames = 0;
    this.slowWindows = 0;
    this.fastWindows = 0;
  }

  observeFrame(elapsedMs) {
    if (this.mode !== 'AUTO') return;
    if (elapsedMs <= 0 || elapsedMs > 1000) {
      this.resetSamples();
      return;
    }
    this.sampleTime += elapsedMs;
    this.sampleFrames++;
    if (this.sampleTime < 1500) return;

    const averageMs = this.sampleTime / this.sampleFrames;
    this.sampleTime = 0;
    this.sampleFrames = 0;
    this.slowWindows = averageMs > 36 ? this.slowWindows + 1 : 0;
    this.fastWindows = averageMs < 21 ? this.fastWindows + 1 : 0;
    if (this.slowWindows >= 2 && this.autoProfile > 0) {
      this.autoProfile--;
      this.slowWindows = 0;
      this.apply();
    } else if (this.fastWindows >= 3 && this.autoProfile < this.autoMax) {
      this.autoProfile++;
      this.fastWindows = 0;
      this.apply();
    }
  }

  apply() {
    const profile = profiles[this.mode === 'AUTO' ? this.autoProfile : this.mode === 'HIGH' ? high : 0];
    const maxRatioForArea = Math.sqrt(profile.maxPixels / (this.width * this.height));
    const ratio = Math.min(this.devicePixelRatio, profile.maxRatio, maxRatioForArea);
    if (this.bufferWidth !== this.width || this.bufferHeight !== this.height || this.bufferRatio !== ratio) {
      this.renderer.setDrawingBufferSize(this.width, this.height, ratio);
      this.bufferWidth = this.width;
      this.bufferHeight = this.height;
      this.bufferRatio = ratio;
    }

    if (this.shadow.mapSize.x !== profile.shadowSize) {
      this.shadow.map?.dispose();
      this.shadow.map = null;
      this.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
      this.shadow.needsUpdate = true;
    }
  }
}
