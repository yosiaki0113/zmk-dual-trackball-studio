/**
 * ZMK Runtime Config Custom Studio RPC Protobuf Codecs
 * Matches qtrnmr/zmk-module-runtime-config:
 *  - zmk__combos  (proto/zmk/combos/combos.proto)
 *  - zmk__macros  (proto/zmk/macros/macros.proto)
 *  - zmk__holdtap (proto/zmk/holdtap/holdtap.proto)
 */

import { ProtoReader, ProtoWriter } from './zmkProto.js';

export const RT_COMBOS_SUBSYSTEM_ID = 'zmk__combos';
export const RT_MACROS_SUBSYSTEM_ID = 'zmk__macros';
export const RT_HOLDTAP_SUBSYSTEM_ID = 'zmk__holdtap';

// Layer 31 bitmask disables a runtime combo slot on all active layers (0..30)
export const RT_COMBO_DISABLED_LAYER_MASK = 0x80000000;

export const RT_MACRO_STEP_TYPE = {
  TAP: 0,
  PRESS: 1,
  RELEASE: 2
};

export const RT_HOLDTAP_FLAVOR_NAMES = [
  'hold-preferred',
  'balanced',
  'tap-preferred',
  'tap-unless-interrupted'
];

export function flavorNameToIndex(name) {
  const idx = RT_HOLDTAP_FLAVOR_NAMES.indexOf(String(name || '').trim());
  return idx >= 0 ? idx : 1;
}

export function flavorIndexToName(idx) {
  return RT_HOLDTAP_FLAVOR_NAMES[idx] || 'balanced';
}

// ============================================================================
// 1. zmk__combos Codec
// ============================================================================

function decodeComboBinding(r) {
  const b = { behaviorId: 0, param1: 0, param2: 0 };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) b.behaviorId = r.varint();
    else if (fn === 2 && wt === 0) b.param1 = r.varint();
    else if (fn === 3 && wt === 0) b.param2 = r.varint();
    else r.skip(wt);
  }
  return b;
}

function decodeComboInfo(r) {
  const info = {
    index: 0,
    keyPositions: [],
    binding: { behaviorId: 0, param1: 0, param2: 0 },
    timeoutMs: 50,
    requirePriorIdleMs: -1,
    layerMask: 0,
    slowRelease: false,
    found: false,
    dtBinding: { behaviorId: 0, param1: 0, param2: 0 }
  };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) {
      info.index = r.varint();
    } else if (fn === 2 && wt === 2) {
      const pr = r.subReader();
      while (pr.pos < pr.end) info.keyPositions.push(pr.varint());
    } else if (fn === 2 && wt === 0) {
      info.keyPositions.push(r.varint());
    } else if (fn === 3 && wt === 2) {
      info.binding = decodeComboBinding(r.subReader());
    } else if (fn === 4 && wt === 0) {
      info.timeoutMs = r.int32();
    } else if (fn === 5 && wt === 0) {
      info.requirePriorIdleMs = r.int32();
    } else if (fn === 6 && wt === 0) {
      info.layerMask = r.varint() >>> 0;
    } else if (fn === 7 && wt === 0) {
      info.slowRelease = r.bool();
    } else if (fn === 8 && wt === 0) {
      info.found = r.bool();
    } else if (fn === 9 && wt === 2) {
      info.dtBinding = decodeComboBinding(r.subReader());
    } else {
      r.skip(wt);
    }
  }
  return info;
}

export function encodeRtCombosRequest(req) {
  const w = new ProtoWriter();
  if (req.count !== undefined) {
    w.subMessage(1, () => {});
  } else if (req.get) {
    w.subMessage(2, (sw) => {
      sw.uint32Field(1, req.get.index || 0);
    });
  } else if (req.set) {
    w.subMessage(3, (sw) => {
      sw.uint32Field(1, req.set.index || 0);
      // SetRequest has a oneof field — always write the selected field even if 0/false
      if (req.set.binding) {
        sw.subMessage(2, (bw) => {
          bw.uint32Field(1, req.set.binding.behaviorId || 0, true);
          bw.uint32Field(2, req.set.binding.param1 || 0);
          bw.uint32Field(3, req.set.binding.param2 || 0);
        });
      } else if (req.set.timeoutMs !== undefined) {
        sw.int32Field(3, req.set.timeoutMs, true);
      } else if (req.set.requirePriorIdleMs !== undefined) {
        sw.int32Field(4, req.set.requirePriorIdleMs, true);
      } else if (req.set.layerMask !== undefined) {
        sw.uint32Field(5, req.set.layerMask >>> 0, true);
      } else if (req.set.slowRelease !== undefined) {
        sw.boolField(6, Boolean(req.set.slowRelease));
      }
    });
  } else if (req.reset) {
    w.subMessage(4, (sw) => {
      sw.uint32Field(1, req.reset.index || 0);
    });
  }
  return w.finish();
}

export function decodeRtCombosResponse(bytes) {
  const r = new ProtoReader(bytes);
  const res = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const sr = r.subReader();
      let count = 0;
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 0) count = sr.varint();
        else sr.skip(st & 7);
      }
      res.count = { count };
    } else if (fn === 2 && wt === 2) {
      const sr = r.subReader();
      let info = null;
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 2) info = decodeComboInfo(sr.subReader());
        else sr.skip(st & 7);
      }
      res.get = { info };
    } else if ((fn === 3 || fn === 4) && wt === 2) {
      const sr = r.subReader();
      let ok = false;
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 0) ok = sr.bool();
        else sr.skip(st & 7);
      }
      if (fn === 3) res.set = { ok };
      else res.reset = { ok };
    } else {
      r.skip(wt);
    }
  }
  return res;
}

// ============================================================================
// 2. zmk__macros Codec
// ============================================================================

function decodeMacroStep(r) {
  const step = { type: 0, keycode: 0, waitMs: 0, tapMs: 0 };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) step.type = r.varint();
    else if (fn === 2 && wt === 0) step.keycode = r.varint() >>> 0;
    else if (fn === 3 && wt === 0) step.waitMs = r.varint();
    else if (fn === 4 && wt === 0) step.tapMs = r.varint();
    else r.skip(wt);
  }
  return step;
}

export function encodeRtMacrosRequest(req) {
  const w = new ProtoWriter();
  if (req.getMacro) {
    w.subMessage(1, (sw) => {
      sw.uint32Field(1, req.getMacro.slot || 0);
    });
  } else if (req.setMacro) {
    w.subMessage(2, (sw) => {
      sw.uint32Field(1, req.setMacro.slot || 0);
      const steps = Array.isArray(req.setMacro.steps) ? req.setMacro.steps : [];
      for (const s of steps) {
        sw.subMessage(2, (mw) => {
          mw.uint32Field(1, s.type || 0);
          mw.uint32Field(2, (s.keycode ?? 0) >>> 0);
          mw.uint32Field(3, s.waitMs || 0);
          mw.uint32Field(4, s.tapMs || 0);
        });
      }
    });
  }
  return w.finish();
}

export function decodeRtMacrosResponse(bytes) {
  const r = new ProtoReader(bytes);
  const res = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const sr = r.subReader();
      const steps = [];
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 2) steps.push(decodeMacroStep(sr.subReader()));
        else sr.skip(st & 7);
      }
      res.getMacro = { steps };
    } else if (fn === 2 && wt === 2) {
      const sr = r.subReader();
      let ok = false;
      let error = 0;
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 0) ok = sr.bool();
        else if ((st >>> 3) === 2 && (st & 7) === 0) error = sr.varint();
        else sr.skip(st & 7);
      }
      res.setMacro = { ok, error };
    } else {
      r.skip(wt);
    }
  }
  return res;
}

// ============================================================================
// 3. zmk__holdtap Codec
// ============================================================================

function decodeHoldTapInfo(r) {
  const info = {
    slot: 0,
    tappingTermMs: 200,
    quickTapMs: 0,
    requirePriorIdleMs: -1,
    flavor: 1,
    found: false,
    behaviorId: 0
  };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) info.slot = r.varint();
    else if (fn === 2 && wt === 0) info.tappingTermMs = r.int32();
    else if (fn === 3 && wt === 0) info.quickTapMs = r.int32();
    else if (fn === 4 && wt === 0) info.requirePriorIdleMs = r.int32();
    else if (fn === 5 && wt === 0) info.flavor = r.varint();
    else if (fn === 6 && wt === 0) info.found = r.bool();
    else if (fn === 7 && wt === 0) info.behaviorId = r.varint();
    else r.skip(wt);
  }
  return info;
}

export function encodeRtHoldTapRequest(req) {
  const w = new ProtoWriter();
  if (req.count !== undefined) {
    w.subMessage(1, () => {});
  } else if (req.get) {
    w.subMessage(2, (sw) => {
      sw.uint32Field(1, req.get.slot || 0);
    });
  } else if (req.set) {
    w.subMessage(3, (sw) => {
      sw.uint32Field(1, req.set.slot || 0);
      sw.int32Field(2, req.set.tappingTermMs ?? 200);
      sw.int32Field(3, req.set.quickTapMs ?? 0);
      sw.int32Field(4, req.set.requirePriorIdleMs ?? -1);
      sw.uint32Field(5, req.set.flavor ?? 1);
    });
  } else if (req.reset) {
    w.subMessage(4, (sw) => {
      sw.uint32Field(1, req.reset.slot || 0);
    });
  }
  return w.finish();
}

export function decodeRtHoldTapResponse(bytes) {
  const r = new ProtoReader(bytes);
  const res = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const sr = r.subReader();
      let count = 0;
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 0) count = sr.varint();
        else sr.skip(st & 7);
      }
      res.count = { count };
    } else if (fn === 2 && wt === 2) {
      res.get = decodeHoldTapInfo(r.subReader());
    } else if ((fn === 3 || fn === 4) && wt === 2) {
      const sr = r.subReader();
      let ok = false;
      let error = 0;
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 0) ok = sr.bool();
        else if ((st >>> 3) === 2 && (st & 7) === 0) error = sr.varint();
        else sr.skip(st & 7);
      }
      if (fn === 3) res.set = { ok, error };
      else res.reset = { ok, error };
    } else {
      r.skip(wt);
    }
  }
  return res;
}
