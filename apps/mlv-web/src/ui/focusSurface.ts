import { useEffect, type RefObject } from 'react';
import { focusReturnTarget } from '../world/interactionFocus.mjs';

function surfaceHeading(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  if (root.hasAttribute('data-surface-heading')) return root;
  return root.querySelector<HTMLElement>('[data-surface-heading]');
}

export function moveFocusIntoSurface(root: HTMLElement | null): void {
  const target = surfaceHeading(root);
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

export function restoreWorldInteractionFocus(previous: HTMLElement | null, surfaceRoot: HTMLElement | null): void {
  const insideSurface = (node: Node | null) => Boolean(node && surfaceRoot?.contains(node));
  const prompt = document.querySelector<HTMLElement>('[data-interact-prompt] button');
  const heading = document.querySelector<HTMLElement>('.mlv-world-heading');
  const opener = previous
    && document.contains(previous)
    && previous !== document.body
    && !insideSurface(previous)
    ? previous
    : null;
  const choice = focusReturnTarget({
    promptAvailable: Boolean(prompt && !insideSurface(prompt)),
    openerAvailable: Boolean(opener),
    headingAvailable: Boolean(heading && !insideSurface(heading)),
  });
  const target = choice === 'prompt' ? prompt : choice === 'opener' ? opener : choice === 'heading' ? heading : null;
  if (!target || target === document.activeElement) return;
  target.focus({ preventScroll: true });
}

/** Move focus into an open surface once, and restore the world context when it closes. */
export function useSurfaceFocus(active: boolean, rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!active) return undefined;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    moveFocusIntoSurface(rootRef.current);
    return () => {
      restoreWorldInteractionFocus(previous, rootRef.current);
    };
  }, [active, rootRef]);
}
