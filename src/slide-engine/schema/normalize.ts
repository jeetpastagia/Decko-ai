import type { PresentationDocument, Slide, SlideElement } from "./index";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Keep an element fully inside the canvas: clamp size first, then position so
 * that x + width <= 100 and y + height <= 100. Minimum size is 1%.
 */
export function normalizeElement<T extends SlideElement>(element: T): T {
  const width = round(clamp(element.width, 1, 100));
  const height = round(clamp(element.height, 1, 100));
  const x = round(clamp(element.x, 0, 100 - width));
  const y = round(clamp(element.y, 0, 100 - height));
  return { ...element, x, y, width, height };
}

export function normalizeSlide(slide: Slide): Slide {
  return { ...slide, elements: slide.elements.map(normalizeElement) };
}

export function normalizePresentation(doc: PresentationDocument): PresentationDocument {
  return { ...doc, slides: doc.slides.map(normalizeSlide) };
}
