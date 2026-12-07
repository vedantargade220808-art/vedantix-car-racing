export class TouchControls {
  constructor(element, canPlay) {
    this.element = element;
    this.pointers = new Map();
    this.keys = new Set();

    element.addEventListener('pointerdown', event => {
      const button = event.target.closest('[data-hold]');
      if (!button || event.button !== 0 || !canPlay()) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, button);
      this.keys.add(button.dataset.hold);
      button.classList.add('is-held');
    });
    const release = event => this.release(event.pointerId);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      element.addEventListener(type, release);
    }
    element.addEventListener('contextmenu', event => event.preventDefault());
  }

  has(key) {
    return this.keys.has(key);
  }

  setActive(active) {
    this.element.classList.toggle('hidden', !active);
  }

  release(pointerId) {
    const button = this.pointers.get(pointerId);
    if (!button) return;
    this.pointers.delete(pointerId);
    for (const heldButton of this.pointers.values()) {
      if (heldButton === button) return;
    }
    this.keys.delete(button.dataset.hold);
    button.classList.remove('is-held');
  }

  clear() {
    for (const [pointerId, button] of this.pointers) {
      this.release(pointerId);
      if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    }
  }
}
