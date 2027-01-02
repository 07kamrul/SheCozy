import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';

import { TPipe } from '../../core/t.pipe';
import { Hit, Rect, dragRect, hitTest } from './image-math';
import { IMAGE_SEARCH_TEXT } from './image-search.text';

const HANDLE_PX = 18;
const HANDLE_DRAW = 9;
const DIM = 'rgba(0, 0, 0, 0.55)';

/** Draws the (already downscaled) photo with a draggable, resizable crop rectangle. */
@Component({
  selector: 'sc-crop-canvas',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas
    #canvas
    class="mx-auto block max-h-[50vh] w-full max-w-full touch-none select-none rounded bg-gray-100 text-brand-500"
    style="object-fit: contain"
    role="img"
    [attr.aria-label]="text.cropArea | t"
    (pointerdown)="onDown($event)"
    (pointermove)="onMove($event)"
    (pointerup)="onUp($event)"
    (pointercancel)="onUp($event)"
  ></canvas>`,
})
export class CropCanvasComponent {
  readonly source = input.required<HTMLCanvasElement>();
  readonly crop = input.required<Rect>();
  readonly cropChange = output<Rect>();
  protected readonly text = IMAGE_SEARCH_TEXT;

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private drag: { hit: Hit; x: number; y: number; start: Rect } | null = null;

  constructor() {
    effect(() => {
      const src = this.source();
      const crop = this.crop();
      untracked(() => this.draw(src, crop));
    });
  }

  protected onDown(event: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    const { x, y } = this.toCanvas(event);
    const hit = hitTest(this.crop(), x, y, HANDLE_PX * this.scale());
    if (!hit) return;
    canvas.setPointerCapture(event.pointerId);
    this.drag = { hit, x, y, start: this.crop() };
  }

  protected onMove(event: PointerEvent): void {
    const { x, y } = this.toCanvas(event);
    const canvas = this.canvasRef().nativeElement;
    if (!this.drag) {
      const hit = hitTest(this.crop(), x, y, HANDLE_PX * this.scale());
      canvas.style.cursor = hit === 'move' ? 'move' : hit ? `${hit}-resize` : 'default';
      return;
    }
    const size = { w: canvas.width, h: canvas.height };
    this.cropChange.emit(
      dragRect(this.drag.start, this.drag.hit, x - this.drag.x, y - this.drag.y, size),
    );
  }

  protected onUp(event: PointerEvent): void {
    this.drag = null;
    const canvas = this.canvasRef().nativeElement;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }

  /** Canvas pixels per CSS pixel. */
  private scale(): number {
    const canvas = this.canvasRef().nativeElement;
    return canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
  }

  private toCanvas(event: PointerEvent): { x: number; y: number } {
    const canvas = this.canvasRef().nativeElement;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * canvas.width,
      y: ((event.clientY - box.top) / box.height) * canvas.height,
    };
  }

  private draw(src: HTMLCanvasElement, crop: Rect): void {
    const canvas = this.canvasRef().nativeElement;
    if (canvas.width !== src.width) canvas.width = src.width;
    if (canvas.height !== src.height) canvas.height = src.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(src, 0, 0);
    ctx.fillStyle = DIM;
    ctx.fillRect(0, 0, canvas.width, crop.y);
    ctx.fillRect(0, crop.y + crop.h, canvas.width, canvas.height - crop.y - crop.h);
    ctx.fillRect(0, crop.y, crop.x, crop.h);
    ctx.fillRect(crop.x + crop.w, crop.y, canvas.width - crop.x - crop.w, crop.h);
    const unit = this.scale();
    const accent = getComputedStyle(canvas).color;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2 * unit;
    ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
    ctx.fillStyle = accent;
    const size = HANDLE_DRAW * unit;
    for (const [cx, cy] of [
      [crop.x, crop.y],
      [crop.x + crop.w, crop.y],
      [crop.x, crop.y + crop.h],
      [crop.x + crop.w, crop.y + crop.h],
    ]) {
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    }
  }
}
