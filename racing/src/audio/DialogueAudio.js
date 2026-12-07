import { assetUrl } from '../assets.js';
import { dialogueLines } from './dialogue.js';

export class DialogueAudio {
  constructor(context, output, effectsGain) {
    this.context = context;
    this.output = output;
    this.effectsGain = effectsGain;
    this.buffers = new Map();
    this.source = null;
    this.pending = null;
  }

  preload() {
    for (const id of dialogueLines.keys()) this.load(id);
  }

  load(id) {
    const cached = this.buffers.get(id);
    if (cached) return cached;

    const buffer = fetch(assetUrl(`assets/audio/dialogue/${id}.wav`))
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then(bytes => this.context.decodeAudioData(bytes))
      .catch(error => {
        this.buffers.delete(id);
        console.warn(`Dialogue clip ${id} could not load:`, error);
        return null;
      });
    this.buffers.set(id, buffer);
    return buffer;
  }

  async play(id) {
    this.stop();
    const request = Symbol();
    this.pending = request;
    const buffer = await this.load(id);
    if (this.pending !== request || !buffer || this.context.state === 'closed') return;

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.output);
    source.onended = () => this.release(source);
    this.source = source;
    this.effectsGain.setTargetAtTime(0.3, this.context.currentTime, 0.025);
    source.start();
  }

  stop() {
    this.pending = null;
    const source = this.source;
    if (!source) return;
    source.onended = null;
    source.stop();
    this.release(source);
  }

  release(source) {
    if (source !== this.source) return;
    this.source = null;
    source.disconnect();
    this.effectsGain.setTargetAtTime(1, this.context.currentTime, 0.1);
  }
}
