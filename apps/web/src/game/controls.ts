/** Keyboard state is read from the window so typing in the chat box never moves the character. */
export class Controls {
  keys = new Set<string>();
  touch = { x: 0, y: 0 };
  /** false while another screen (the Kart race) owns the keyboard; walking and chat keys are paused */
  enabled = true;
  private off: (() => void)[] = [];
  onAction: (() => void) | null = null;
  /** T for tea, L to lie down, X to stretch (pressing the same one again puts it away) */
  onActivity: ((id: 'tea' | 'lie' | 'stretch') => void) | null = null;
  /** P joins or leaves the paint yard, F fires the marker */
  onPaint: ((what: 'toggle' | 'fire') => void) | null = null;
  /** Escape closes the vending menu */
  onEscape: (() => void) | null = null;
  constructor() {
    const editing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (!this.enabled || editing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if ((k === 'e' || k === 'enter' || k === ' ') && !this.keys.has(k)) this.onAction?.();
      if (!e.repeat && !this.keys.has(k)) {
        if (k === 't') this.onActivity?.('tea');
        else if (k === 'l') this.onActivity?.('lie');
        else if (k === 'x') this.onActivity?.('stretch');
        else if (k === 'p') this.onPaint?.('toggle');
        else if (k === 'f') this.onPaint?.('fire');
        else if (k === 'escape') this.onEscape?.();
      }
      this.keys.add(k);
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
    const blur = () => this.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    this.off.push(() => window.removeEventListener('keydown', down), () => window.removeEventListener('keyup', up), () => window.removeEventListener('blur', blur));
  }
  vector(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    const k = this.keys;
    let x = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    let y = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
    if (!x && !y) {
      x = this.touch.x;
      y = this.touch.y;
    }
    return { x, y };
  }
  trigger() {
    if (!this.enabled) return;
    this.onAction?.();
  }
  destroy() {
    this.off.forEach((f) => f());
  }
}

