/**
 * 40-key Split Keyboard Layout Definition (matching user's ZMK layout)
 *
 * Left Half (6x4 matrix, 20 keys):
 *   Row 0: [Q] [W] [E] [R] [T]  .
 *   Row 1: [A] [S] [D] [F] [G]  .
 *   Row 2: [Z] [X] [C] [V] [B] [L5R2]
 *   Row 3: [Ctrl] [GUI] . . [L4R3] [L5R3]
 *
 * Right Half (6x4 matrix, 20 keys):
 *   Row 0:  .  [Y] [U] [I] [O] [P]
 *   Row 1:  .  [H] [J] [K] [L] [']
 *   Row 2: [\] [N] [M] [,] [.] [/]
 *   Row 3: [BkSp] [R1R3] . . [Ctrl] [Del]
 *
 * Dual Trackballs:
 *   Left Trackball  -> typically placed in inner-upper slot (Left Col 5, Row 0..1) or thumb area
 *   Right Trackball -> typically placed in inner-upper slot (Right Col 0, Row 0..1) or thumb area
 */

const PYURON_KEYS = [
  // Row 0 (10 keys: 0..9)
  { id: 0,  half: 'left',  row: 0, col: 0, label: 'L-R0C0', isThumb: false },
  { id: 1,  half: 'left',  row: 0, col: 1, label: 'L-R0C1', isThumb: false },
  { id: 2,  half: 'left',  row: 0, col: 2, label: 'L-R0C2', isThumb: false },
  { id: 3,  half: 'left',  row: 0, col: 3, label: 'L-R0C3', isThumb: false },
  { id: 4,  half: 'left',  row: 0, col: 4, label: 'L-R0C4', isThumb: false },
  { id: 5,  half: 'right', row: 0, col: 1, label: 'R-R0C1', isThumb: false },
  { id: 6,  half: 'right', row: 0, col: 2, label: 'R-R0C2', isThumb: false },
  { id: 7,  half: 'right', row: 0, col: 3, label: 'R-R0C3', isThumb: false },
  { id: 8,  half: 'right', row: 0, col: 4, label: 'R-R0C4', isThumb: false },
  { id: 9,  half: 'right', row: 0, col: 5, label: 'R-R0C5', isThumb: false },

  // Row 1 (10 keys: 10..19)
  { id: 10, half: 'left',  row: 1, col: 0, label: 'L-R1C0', isThumb: false },
  { id: 11, half: 'left',  row: 1, col: 1, label: 'L-R1C1', isThumb: false },
  { id: 12, half: 'left',  row: 1, col: 2, label: 'L-R1C2', isThumb: false },
  { id: 13, half: 'left',  row: 1, col: 3, label: 'L-R1C3', isThumb: false },
  { id: 14, half: 'left',  row: 1, col: 4, label: 'L-R1C4', isThumb: false },
  { id: 15, half: 'right', row: 1, col: 1, label: 'R-R1C1', isThumb: false },
  { id: 16, half: 'right', row: 1, col: 2, label: 'R-R1C2', isThumb: false },
  { id: 17, half: 'right', row: 1, col: 3, label: 'R-R1C3', isThumb: false },
  { id: 18, half: 'right', row: 1, col: 4, label: 'R-R1C4', isThumb: false },
  { id: 19, half: 'right', row: 1, col: 5, label: 'R-R1C5', isThumb: false },

  // Row 2 (12 keys: 20..31)
  { id: 20, half: 'left',  row: 2, col: 0, label: 'L-R2C0', isThumb: false },
  { id: 21, half: 'left',  row: 2, col: 1, label: 'L-R2C1', isThumb: false },
  { id: 22, half: 'left',  row: 2, col: 2, label: 'L-R2C2', isThumb: false },
  { id: 23, half: 'left',  row: 2, col: 3, label: 'L-R2C3', isThumb: false },
  { id: 24, half: 'left',  row: 2, col: 4, label: 'L-R2C4', isThumb: false },
  { id: 25, half: 'left',  row: 2, col: 5, label: 'L-R2C5', isThumb: false },
  { id: 26, half: 'right', row: 2, col: 0, label: 'R-R2C0', isThumb: false },
  { id: 27, half: 'right', row: 2, col: 1, label: 'R-R2C1', isThumb: false },
  { id: 28, half: 'right', row: 2, col: 2, label: 'R-R2C2', isThumb: false },
  { id: 29, half: 'right', row: 2, col: 3, label: 'R-R2C3', isThumb: false },
  { id: 30, half: 'right', row: 2, col: 4, label: 'R-R2C4', isThumb: false },
  { id: 31, half: 'right', row: 2, col: 5, label: 'R-R2C5', isThumb: false },

  // Row 3 (8 keys: 32..39)
  { id: 32, half: 'left',  row: 3, col: 0, label: 'L-R3C0', isThumb: true },
  { id: 33, half: 'left',  row: 3, col: 1, label: 'L-R3C1', isThumb: true },
  { id: 34, half: 'left',  row: 3, col: 4, label: 'L-R3C4', isThumb: true },
  { id: 35, half: 'left',  row: 3, col: 5, label: 'L-R3C5', isThumb: true },
  { id: 36, half: 'right', row: 3, col: 0, label: 'R-R3C0', isThumb: true },
  { id: 37, half: 'right', row: 3, col: 1, label: 'R-R3C1', isThumb: true },
  { id: 38, half: 'right', row: 3, col: 4, label: 'R-R3C4', isThumb: true },
  { id: 39, half: 'right', row: 3, col: 5, label: 'R-R3C5', isThumb: true }
];

// OrthoBall 40 has the same 40 keys plus the push switches of its two encoders,
// which sit at the inner end of row 1 (positions 15 and 16 in its firmware).
const ORTHOBALL_KEYS = [
  ...PYURON_KEYS.slice(0, 15),
  { half: 'left',  row: 1, col: 5, label: 'L-ENC', isThumb: false, isEncoder: true },
  { half: 'right', row: 1, col: 0, label: 'R-ENC', isThumb: false, isEncoder: true },
  ...PYURON_KEYS.slice(15)
].map((key, id) => ({ ...key, id }));

// centralHalf: the half that is connected to the PC (it reports its own battery level first).
export const KEYBOARD_LAYOUTS = [
  { id: 'pyuron', centralHalf: 'right', keys: PYURON_KEYS },
  { id: 'orthoball40', centralHalf: 'left', keys: ORTHOBALL_KEYS }
];

/** Finds the keyboard layout for a number of key positions (40-key layout when unknown). */
export function layoutForKeyCount(count) {
  return KEYBOARD_LAYOUTS.find((l) => l.keys.length === count) || KEYBOARD_LAYOUTS[0];
}

/** Key ids of each row, left half first. */
export function rowGroupsOf(layout) {
  return [0, 1, 2, 3].map((row) => {
    const ids = (half) => layout.keys.filter((k) => k.row === row && k.half === half).map((k) => k.id);
    return { row, left: ids('left'), right: ids('right') };
  });
}

// Layout of the keymap being edited. Updated with useLayoutForKeyCount().
export let ACTIVE_LAYOUT = KEYBOARD_LAYOUTS[0];
export let KEY_LAYOUT = ACTIVE_LAYOUT.keys;
export let KEY_COUNT = KEY_LAYOUT.length;

export function useLayoutForKeyCount(count) {
  ACTIVE_LAYOUT = layoutForKeyCount(count);
  KEY_LAYOUT = ACTIVE_LAYOUT.keys;
  KEY_COUNT = KEY_LAYOUT.length;
  return ACTIVE_LAYOUT;
}
