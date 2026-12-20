/**
 * Built-in 40-Key Dual Trackball Presets
 */

import { createDefaultTrackballs } from '../trackball/trackballConfig.js';

const b = {
  kp: (key) => ({ type: 'kp', key }),
  lt: (layer, key) => ({ type: 'lt', layer, key }),
  mt: (mod, key) => ({ type: 'mt', mod, key }),
  mo: (layer) => ({ type: 'mo', layer }),
  to: (layer) => ({ type: 'to', layer }),
  tog: (layer) => ({ type: 'tog', layer }),
  mkp: (button) => ({ type: 'mkp', button }),
  msc: (direction) => ({ type: 'msc', direction }),
  bt: (action) => ({ type: 'bt', action }),
  out: (action) => ({ type: 'out', action }),
  trans: () => ({ type: 'trans' }),
  none: () => ({ type: 'none' }),
  boot: () => ({ type: 'bootloader' })
};

export function createStandardPreset() {
  const trackballs = createDefaultTrackballs();
  return {
    meta: {
      keyboardName: 'dual_trackball_40',
      osLayout: 'jis',
      osLayoutExplicit: false
    },
    behaviorSettings: {
      tappingTermMs: 200,
      quickTapMs: 150,
      flavor: 'balanced',
      requirePriorIdleMs: 120
    },
    layers: [
      {
        name: 'BASE',
        short: 'BASE',
        color: '#7c6eff',
        bindings: [
          // Row 0 (0..9)
          b.kp('Q'), b.kp('W'), b.kp('E'), b.kp('R'), b.kp('T'),
          b.kp('Y'), b.kp('U'), b.kp('I'), b.kp('O'), b.kp('P'),
          // Row 1 (10..19)
          b.kp('A'), b.kp('S'), b.kp('D'), b.kp('F'), b.kp('G'),
          b.kp('H'), b.kp('J'), b.kp('K'), b.kp('L'), b.kp('SQT'),
          // Row 2 (20..31)
          b.mt('LSHFT', 'Z'), b.kp('X'), b.kp('C'), b.kp('V'), b.kp('B'), b.kp('TAB'),
          b.kp('BSLH'), b.kp('N'), b.kp('M'), b.kp('COMMA'), b.kp('DOT'), b.mt('RSHFT', 'FSLH'),
          // Row 3 (32..39)
          b.kp('LCTRL'), b.kp('LGUI'), b.lt(1, 'SPACE'), b.lt(2, 'INT5'),
          b.kp('BSPC'), b.lt(1, 'RET'), b.kp('RCTRL'), b.kp('DEL')
        ]
      },
      {
        name: 'NUM_SYM',
        short: 'NUM',
        color: '#38bdf8',
        bindings: [
          // Row 0: 1 2 3 4 5 | 6 7 8 9 0
          b.kp('N1'), b.kp('N2'), b.kp('N3'), b.kp('N4'), b.kp('N5'),
          b.kp('N6'), b.kp('N7'), b.kp('N8'), b.kp('N9'), b.kp('N0'),
          // Row 1 (JIS記号): ! " # $ % | - ^ @ [ ;
          b.kp('EXCL'), b.kp('AT'), b.kp('HASH'), b.kp('DLLR'), b.kp('PRCNT'),
          b.kp('MINUS'), b.kp('EQUAL'), b.kp('LBKT'), b.kp('RBKT'), b.kp('SEMI'),
          // Row 2 (JIS記号): 半/全 ~ & ' ( ESC | ¥ = + { } _
          b.kp('GRAVE'), b.kp('PLUS'), b.kp('CARET'), b.kp('AMPS'), b.kp('ASTRK'), b.kp('ESC'),
          b.kp('INT3'), b.kp('UNDER'), b.kp('COLON'), b.kp('RBRC'), b.kp('PIPE'), b.kp('LS(INT1)'),
          // Row 3
          b.trans(), b.trans(), b.trans(), b.mo(4),
          b.trans(), b.trans(), b.trans(), b.trans()
        ]
      },
      {
        name: 'NAV_FN',
        short: 'NAV',
        color: '#34d399',
        bindings: [
          // Row 0
          b.kp('F1'), b.kp('F2'), b.kp('F3'), b.kp('F4'), b.kp('F5'),
          b.kp('HOME'), b.kp('PG_DN'), b.kp('PG_UP'), b.kp('END'), b.kp('ESC'),
          // Row 1
          b.kp('F6'), b.kp('F7'), b.kp('F8'), b.kp('F9'), b.kp('F10'),
          b.kp('LEFT'), b.kp('DOWN'), b.kp('UP'), b.kp('RIGHT'), b.kp('TAB'),
          // Row 2
          b.kp('F11'), b.kp('F12'), b.kp('C_PREV'), b.kp('C_PP'), b.kp('C_NEXT'), b.kp('LANG1'),
          b.trans(), b.kp('C_MUTE'), b.kp('C_VOL_DN'), b.kp('C_VOL_UP'), b.trans(), b.trans(),
          // Row 3
          b.trans(), b.trans(), b.mo(4), b.trans(),
          b.kp('BSPC'), b.kp('DEL'), b.trans(), b.trans()
        ]
      },
      {
        name: 'MOUSE',
        short: 'MOUSE',
        color: '#fbbf24',
        bindings: [
          // Row 0
          b.trans(), b.trans(), b.trans(), b.trans(), b.trans(),
          b.trans(), b.trans(), b.trans(), b.trans(), b.trans(),
          // Row 1
          b.trans(), b.trans(), b.trans(), b.trans(), b.trans(),
          b.trans(), b.mkp('MB1'), b.mkp('MB3'), b.mkp('MB2'), b.trans(),
          // Row 2
          b.trans(), b.trans(), b.trans(), b.trans(), b.trans(), b.trans(),
          b.trans(), b.mkp('MB4'), b.mkp('MB5'), b.trans(), b.trans(), b.trans(),
          // Row 3
          b.trans(), b.trans(), b.trans(), b.trans(),
          b.trans(), b.trans(), b.trans(), b.trans()
        ]
      },
      {
        name: 'SYSTEM',
        short: 'SYS',
        color: '#f472b6',
        bindings: [
          // Row 0
          b.bt('BT_SEL 0'), b.bt('BT_SEL 1'), b.bt('BT_SEL 2'), b.bt('BT_SEL 3'), b.bt('BT_SEL 4'),
          b.out('OUT_TOG'), b.trans(), b.trans(), b.trans(), b.boot(),
          // Row 1
          b.bt('BT_CLR'), b.trans(), b.trans(), b.trans(), b.trans(),
          b.trans(), b.trans(), b.trans(), b.trans(), b.trans(),
          // Row 2
          b.none(), b.none(), b.none(), b.none(), b.none(), b.trans(),
          b.trans(), b.none(), b.none(), b.none(), b.none(), b.none(),
          // Row 3
          b.trans(), b.trans(), b.trans(), b.trans(),
          b.trans(), b.trans(), b.trans(), b.boot()
        ]
      }
    ],
    combos: [
      {
        id: 'combo_esc',
        name: 'combo_esc',
        positions: [12, 13], // D + F
        binding: b.kp('ESC'),
        timeoutMs: 50,
        layers: [0]
      },
      {
        id: 'combo_mb1',
        name: 'combo_lclk',
        positions: [16, 17], // J + K
        binding: b.mkp('MB1'),
        timeoutMs: 45,
        layers: [0, 3]
      },
      {
        id: 'combo_mb2',
        name: 'combo_rclk',
        positions: [17, 18], // K + L
        binding: b.mkp('MB2'),
        timeoutMs: 45,
        layers: [0, 3]
      }
    ],
    macros: [
      {
        id: 'macro_copy',
        name: 'm_copy',
        steps: [
          { action: 'tap', key: 'LC(C)' }
        ]
      },
      {
        id: 'macro_paste',
        name: 'm_paste',
        steps: [
          { action: 'tap', key: 'LC(V)' }
        ]
      }
    ],
    trackballs
  };
}

export function createScreenshotBasePreset() {
  const preset = createStandardPreset();
  preset.layers = [
    {
      name: 'DEFAULT',
      short: 'DEF',
      color: '#7c6eff',
      bindings: [
        // Row 0
        b.kp('Q'), b.kp('W'), b.kp('E'), b.kp('R'), b.kp('T'),
        b.kp('Y'), b.kp('U'), b.kp('I'), b.kp('O'), b.kp('P'),
        // Row 1
        b.kp('A'), b.kp('S'), b.kp('D'), b.kp('F'), b.kp('G'),
        b.kp('H'), b.kp('J'), b.kp('K'), b.kp('L'), b.kp('SQT'),
        // Row 2
        b.kp('Z'), b.kp('X'), b.kp('C'), b.kp('V'), b.kp('B'), b.trans(),
        b.kp('BSLH'), b.kp('N'), b.kp('M'), b.kp('COMMA'), b.kp('DOT'), b.kp('FSLH'),
        // Row 3
        b.kp('LCTRL'), b.kp('LGUI'), b.trans(), b.trans(),
        b.kp('BSPC'), b.trans(), b.kp('LCTRL'), b.kp('DEL')
      ]
    },
    ...preset.layers.slice(1)
  ];
  return preset;
}

export function createHomeRowModsPreset() {
  const preset = createStandardPreset();
  preset.layers[0].bindings[10] = b.mt('LGUI', 'A');
  preset.layers[0].bindings[11] = b.mt('LALT', 'S');
  preset.layers[0].bindings[12] = b.mt('LCTRL', 'D');
  preset.layers[0].bindings[13] = b.mt('LSHFT', 'F');
  preset.layers[0].bindings[16] = b.mt('RSHFT', 'J');
  preset.layers[0].bindings[17] = b.mt('RCTRL', 'K');
  preset.layers[0].bindings[18] = b.mt('RALT', 'L');
  preset.layers[0].bindings[19] = b.mt('RGUI', 'SQT');
  return preset;
}
