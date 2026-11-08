export type PadAxes = {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  interact: boolean;
  back: boolean;
  /** Start / Options. Optional so older pad snapshots still describe a frame. */
  menu?: boolean;
};

export type PadButtonEdges = { interactPressed: boolean; backPressed: boolean; menuPressed: boolean };

export type PadFrame = { edges: PadButtonEdges; nextPrevious: PadAxes | null; connected: boolean };

export function applyDeadzone(value: number, deadzone = 0.14): number {
  if (!Number.isFinite(value) || Math.abs(value) < deadzone) return 0;
  const scaled = (Math.abs(value) - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(1, scaled);
}

const QUIET_EDGES: PadButtonEdges = { interactPressed: false, backPressed: false, menuPressed: false };

export function gamepadButtonEdges(previous: PadAxes | null, current: PadAxes | null): PadButtonEdges {
  // A newly connected pad, including one that reconnects while a button is down,
  // is a baseline sample. Edges require a later press after a seen release.
  if (!previous || !current) return QUIET_EDGES;
  return {
    interactPressed: current.interact === true && previous.interact !== true,
    backPressed: current.back === true && previous.back !== true,
    menuPressed: current.menu === true && previous.menu !== true,
  };
}

/** One polled frame. Disconnect yields a null sample and does not invent a press. */
export function nextGamepadFrame(previous: PadAxes | null, current: PadAxes | null): PadFrame {
  return {
    edges: gamepadButtonEdges(previous, current),
    nextPrevious: current,
    connected: current !== null,
  };
}

export function readGamepad(index = 0): PadAxes | null {
  const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
  const pad = pads?.[index];
  if (!pad) return null;
  return {
    moveX: applyDeadzone(pad.axes[0] || 0),
    moveY: applyDeadzone(pad.axes[1] || 0),
    lookX: applyDeadzone(pad.axes[2] || 0),
    lookY: applyDeadzone(pad.axes[3] || 0),
    interact: !!(pad.buttons[0]?.pressed),
    back: !!(pad.buttons[1]?.pressed),
    menu: !!(pad.buttons[9]?.pressed),
  };
}
