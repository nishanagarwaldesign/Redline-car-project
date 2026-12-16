import { glossary } from '../content/glossary';

/**
 * The panel naming the part you clicked.
 *
 * Selection is separate from hover: hovering a label lights it, clicking it
 * pins the caption open until you close it, pick something else, or scroll
 * on to another beat.
 */
export class Caption {
  private readonly panel: HTMLElement;
  private readonly name: HTMLElement;
  private readonly line: HTMLElement;

  /** The pinned part, or null. */
  selected: string | null = null;

  constructor(onClose: () => void) {
    this.panel = document.querySelector('#caption')!;
    this.name = document.querySelector('#capName')!;
    this.line = document.querySelector('#capLine')!;

    document.querySelector('#capClose')?.addEventListener('click', onClose);
  }

  show(key: string | null): void {
    const entry = key ? glossary[key] : undefined;
    if (!entry) {
      this.hide();
      return;
    }

    this.selected = key;
    this.name.textContent = entry.name;
    this.line.textContent = entry.line;
    this.panel.hidden = false;
  }

  hide(): void {
    this.selected = null;
    this.panel.hidden = true;
  }
}
