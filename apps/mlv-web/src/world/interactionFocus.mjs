/** One polite announcement when a new destination becomes available. */
export function announcementForDestination(previousId, destinationId, label) {
  const nextId = String(destinationId || '');
  const prior = String(previousId || '');
  if (!nextId || nextId === prior) return { id: prior, text: '' };
  const name = String(label || '').replace(/\s+/g, ' ').trim();
  if (!name) return { id: prior, text: '' };
  return { id: nextId, text: `${name} available` };
}

/** Accessible name uses the real destination label, never a generic "interact". */
export function accessibleInteractionName(verb, label) {
  return [verb, label]
    .map((part) => String(part || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

/** Controller wording is visible only while a gamepad is the known input. */
export function controllerPromptGlyph(gamepadConnected) {
  return gamepadConnected ? 'A' : '';
}

/** Same destination cannot transition twice from one press or a restarted poll. */
export function shouldAcceptActivation(previous, itemId, now, windowMs = 350) {
  const id = String(itemId || '');
  if (!id) return { accept: true, stamp: previous || null };
  if (previous && previous.id === id && Number(now) - Number(previous.at) < windowMs) {
    return { accept: false, stamp: previous };
  }
  return { accept: true, stamp: { id, at: Number(now) } };
}

/**
 * Closing a panel returns to the prompt when it is still in range,
 * otherwise the control that opened the panel, otherwise the world heading.
 */
export function focusReturnTarget({ promptAvailable, openerAvailable, headingAvailable }) {
  if (promptAvailable) return 'prompt';
  if (openerAvailable) return 'opener';
  if (headingAvailable) return 'heading';
  return 'none';
}
