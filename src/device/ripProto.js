/**
 * Runtime Input Processor (cormoran_rip) Protobuf Codec
 * Strictly matches cormoran/zmk-module-runtime-input-processor/proto/cormoran/rip/custom.proto
 * Allows live browser reading, RAM preview, and Flash saving of ZMK trackball settings!
 */

import { ProtoReader, ProtoWriter } from './zmkProto.js';

export const RIP_SUBSYSTEM_ID = 'cormoran_rip';

export const RIP_WRITE_MODE = {
  PERSIST: 0,
  MEMORY: 1,
  TEMPORARY: 2
};

export const RIP_AXIS_SNAP = {
  NONE: 0,
  X: 1,
  Y: 2
};

export function createEmptyInputProcessorInfo() {
  return {
    id: 0,
    name: '',
    scaleMultiplier: 1,
    scaleDivisor: 1,
    rotationDegrees: 0,
    tempLayerEnabled: false,
    tempLayerLayer: 0,
    tempLayerActivationDelayMs: 0,
    tempLayerDeactivationDelayMs: 500,
    activeLayers: 0,
    axisSnapMode: 0,
    axisSnapThreshold: 0,
    axisSnapTimeoutMs: 0,
    xyToScrollEnabled: false,
    xySwapEnabled: false,
    xInvert: false,
    yInvert: false,
    inertiaIntervalMs: 0,
    inertiaThreshold: 0,
    inertiaWindowMs: 0,
    inertiaDecayPercent: 0,
    inertiaNotificationsEnabled: false,
    inertiaActive: false,
    inertiaFastThreshold: 0,
    inertiaFastOutputPercent: 0,
    inertiaEnabled: false,
    inertiaNormalMaxOutput: 0
  };
}

export function decodeRipInputProcessorInfo(r) {
  const m = createEmptyInputProcessorInfo();
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) m.id = r.varint();
    else if (fn === 2 && wt === 2) m.name = r.string();
    else if (fn === 3 && wt === 0) m.scaleMultiplier = r.varint();
    else if (fn === 4 && wt === 0) m.scaleDivisor = r.varint();
    else if (fn === 5 && wt === 0) m.rotationDegrees = r.int32();
    else if (fn === 6 && wt === 0) m.tempLayerEnabled = r.bool();
    else if (fn === 7 && wt === 0) m.tempLayerLayer = r.varint();
    else if (fn === 8 && wt === 0) m.tempLayerActivationDelayMs = r.varint();
    else if (fn === 9 && wt === 0) m.tempLayerDeactivationDelayMs = r.varint();
    else if (fn === 10 && wt === 0) m.activeLayers = r.varint();
    else if (fn === 11 && wt === 0) m.axisSnapMode = r.int32();
    else if (fn === 12 && wt === 0) m.axisSnapThreshold = r.varint();
    else if (fn === 13 && wt === 0) m.axisSnapTimeoutMs = r.varint();
    else if (fn === 14 && wt === 0) m.xyToScrollEnabled = r.bool();
    else if (fn === 15 && wt === 0) m.xySwapEnabled = r.bool();
    else if (fn === 16 && wt === 0) m.xInvert = r.bool();
    else if (fn === 17 && wt === 0) m.yInvert = r.bool();
    else if (fn === 18 && wt === 0) m.inertiaIntervalMs = r.varint();
    else if (fn === 19 && wt === 0) m.inertiaThreshold = r.varint();
    else if (fn === 20 && wt === 0) m.inertiaWindowMs = r.varint();
    else if (fn === 21 && wt === 0) m.inertiaDecayPercent = r.varint();
    else if (fn === 24 && wt === 0) m.inertiaNotificationsEnabled = r.bool();
    else if (fn === 25 && wt === 0) m.inertiaActive = r.bool();
    else if (fn === 26 && wt === 0) m.inertiaFastThreshold = r.varint();
    else if (fn === 27 && wt === 0) m.inertiaFastOutputPercent = r.varint();
    else if (fn === 28 && wt === 0) m.inertiaEnabled = r.bool();
    else if (fn === 29 && wt === 0) m.inertiaNormalMaxOutput = r.varint();
    else r.skip(wt);
  }
  return m;
}

export function encodeRipRequest(req) {
  const w = new ProtoWriter();
  const writeMode = (sw, wm) => {
    if (wm !== undefined && wm !== 0) sw.int32Field(3, wm);
  };

  if (req.listInputProcessors !== undefined) {
    w.subMessage(1, () => {});
  } else if (req.getInputProcessor) {
    w.subMessage(2, (sw) => sw.uint32Field(1, req.getInputProcessor.id || 0));
  } else if (req.setScaleMultiplier) {
    w.subMessage(3, (sw) => {
      sw.uint32Field(1, req.setScaleMultiplier.id || 0);
      sw.uint32Field(2, req.setScaleMultiplier.value || 0);
      writeMode(sw, req.setScaleMultiplier.writeMode);
    });
  } else if (req.setScaleDivisor) {
    w.subMessage(4, (sw) => {
      sw.uint32Field(1, req.setScaleDivisor.id || 0);
      sw.uint32Field(2, req.setScaleDivisor.value || 1);
      writeMode(sw, req.setScaleDivisor.writeMode);
    });
  } else if (req.setRotation) {
    w.subMessage(5, (sw) => {
      sw.uint32Field(1, req.setRotation.id || 0);
      sw.int32Field(2, req.setRotation.value || 0);
      writeMode(sw, req.setRotation.writeMode);
    });
  } else if (req.resetInputProcessor) {
    w.subMessage(6, (sw) => sw.uint32Field(1, req.resetInputProcessor.id || 0));
  } else if (req.setTempLayerEnabled) {
    w.subMessage(7, (sw) => {
      sw.uint32Field(1, req.setTempLayerEnabled.id || 0);
      sw.boolField(2, Boolean(req.setTempLayerEnabled.enabled));
      writeMode(sw, req.setTempLayerEnabled.writeMode);
    });
  } else if (req.setTempLayerLayer) {
    w.subMessage(8, (sw) => {
      sw.uint32Field(1, req.setTempLayerLayer.id || 0);
      sw.uint32Field(2, req.setTempLayerLayer.layer || 0);
      writeMode(sw, req.setTempLayerLayer.writeMode);
    });
  } else if (req.setTempLayerActivationDelay) {
    w.subMessage(9, (sw) => {
      sw.uint32Field(1, req.setTempLayerActivationDelay.id || 0);
      sw.uint32Field(2, req.setTempLayerActivationDelay.activationDelayMs || 0);
      writeMode(sw, req.setTempLayerActivationDelay.writeMode);
    });
  } else if (req.setTempLayerDeactivationDelay) {
    w.subMessage(10, (sw) => {
      sw.uint32Field(1, req.setTempLayerDeactivationDelay.id || 0);
      sw.uint32Field(2, req.setTempLayerDeactivationDelay.deactivationDelayMs || 0);
      writeMode(sw, req.setTempLayerDeactivationDelay.writeMode);
    });
  } else if (req.setActiveLayers) {
    w.subMessage(11, (sw) => {
      sw.uint32Field(1, req.setActiveLayers.id || 0);
      sw.uint32Field(2, req.setActiveLayers.layers || 0);
      writeMode(sw, req.setActiveLayers.writeMode);
    });
  } else if (req.getLayerInfo !== undefined) {
    w.subMessage(12, () => {});
  } else if (req.setAxisSnapMode) {
    w.subMessage(13, (sw) => {
      sw.uint32Field(1, req.setAxisSnapMode.id || 0);
      sw.int32Field(2, req.setAxisSnapMode.mode || 0);
      writeMode(sw, req.setAxisSnapMode.writeMode);
    });
  } else if (req.setAxisSnapThreshold) {
    w.subMessage(14, (sw) => {
      sw.uint32Field(1, req.setAxisSnapThreshold.id || 0);
      sw.uint32Field(2, req.setAxisSnapThreshold.threshold || 0);
      writeMode(sw, req.setAxisSnapThreshold.writeMode);
    });
  } else if (req.setAxisSnapTimeout) {
    w.subMessage(15, (sw) => {
      sw.uint32Field(1, req.setAxisSnapTimeout.id || 0);
      sw.uint32Field(2, req.setAxisSnapTimeout.timeoutMs || 0);
      writeMode(sw, req.setAxisSnapTimeout.writeMode);
    });
  } else if (req.setXyToScrollEnabled) {
    w.subMessage(16, (sw) => {
      sw.uint32Field(1, req.setXyToScrollEnabled.id || 0);
      sw.boolField(2, Boolean(req.setXyToScrollEnabled.enabled));
      writeMode(sw, req.setXyToScrollEnabled.writeMode);
    });
  } else if (req.setXySwapEnabled) {
    w.subMessage(17, (sw) => {
      sw.uint32Field(1, req.setXySwapEnabled.id || 0);
      sw.boolField(2, Boolean(req.setXySwapEnabled.enabled));
      writeMode(sw, req.setXySwapEnabled.writeMode);
    });
  } else if (req.setXInvert) {
    w.subMessage(18, (sw) => {
      sw.uint32Field(1, req.setXInvert.id || 0);
      sw.boolField(2, Boolean(req.setXInvert.invert));
      writeMode(sw, req.setXInvert.writeMode);
    });
  } else if (req.setYInvert) {
    w.subMessage(19, (sw) => {
      sw.uint32Field(1, req.setYInvert.id || 0);
      sw.boolField(2, Boolean(req.setYInvert.invert));
      writeMode(sw, req.setYInvert.writeMode);
    });
  } else if (req.saveAllSettings !== undefined) {
    w.subMessage(20, () => {});
  } else if (req.discardAllSettings !== undefined) {
    w.subMessage(21, () => {});
  } else if (req.resetAllSettings !== undefined) {
    w.subMessage(22, () => {});
  } else if (req.setInertiaInterval) {
    w.subMessage(23, (sw) => {
      sw.uint32Field(1, req.setInertiaInterval.id || 0);
      sw.uint32Field(2, req.setInertiaInterval.intervalMs || 0);
      writeMode(sw, req.setInertiaInterval.writeMode);
    });
  } else if (req.setInertiaThreshold) {
    w.subMessage(24, (sw) => {
      sw.uint32Field(1, req.setInertiaThreshold.id || 0);
      sw.uint32Field(2, req.setInertiaThreshold.threshold || 1);
      writeMode(sw, req.setInertiaThreshold.writeMode);
    });
  } else if (req.setInertiaWindow) {
    w.subMessage(25, (sw) => {
      sw.uint32Field(1, req.setInertiaWindow.id || 0);
      sw.uint32Field(2, req.setInertiaWindow.windowMs || 0);
      writeMode(sw, req.setInertiaWindow.writeMode);
    });
  } else if (req.setInertiaDecay) {
    w.subMessage(26, (sw) => {
      sw.uint32Field(1, req.setInertiaDecay.id || 0);
      sw.uint32Field(2, req.setInertiaDecay.decayPercent || 0);
      writeMode(sw, req.setInertiaDecay.writeMode);
    });
  } else if (req.setInertiaEnabled) {
    w.subMessage(32, (sw) => {
      sw.uint32Field(1, req.setInertiaEnabled.id || 0);
      sw.boolField(2, Boolean(req.setInertiaEnabled.enabled));
      writeMode(sw, req.setInertiaEnabled.writeMode);
    });
  }

  return w.finish();
}

export function decodeRipResponse(bytes) {
  const r = new ProtoReader(bytes);
  const res = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const er = r.subReader();
      let message = '';
      while (er.pos < er.end) {
        const et = er.varint();
        if ((et >>> 3) === 1 && (et & 7) === 2) message = er.string();
        else er.skip(et & 7);
      }
      res.error = { message };
    } else if (fn === 2 && wt === 2) {
      r.subReader();
      res.listInputProcessors = {};
    } else if (fn === 3 && wt === 2) {
      const gr = r.subReader();
      let processor = null;
      while (gr.pos < gr.end) {
        const gt = gr.varint();
        if ((gt >>> 3) === 1 && (gt & 7) === 2) processor = decodeRipInputProcessorInfo(gr.subReader());
        else gr.skip(gt & 7);
      }
      res.getInputProcessor = { processor };
    } else if (fn === 21 && wt === 2) {
      r.subReader();
      res.saveAllSettings = {};
    } else if (fn === 22 && wt === 2) {
      r.subReader();
      res.discardAllSettings = {};
    } else if (fn === 23 && wt === 2) {
      r.subReader();
      res.resetAllSettings = {};
    } else if (wt === 2) {
      r.subReader();
      res.okField = fn;
    } else {
      r.skip(wt);
    }
  }
  return res;
}

export function decodeRipNotification(bytes) {
  const r = new ProtoReader(bytes);
  const notif = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const pr = r.subReader();
      let processor = null;
      while (pr.pos < pr.end) {
        const pt = pr.varint();
        if ((pt >>> 3) === 1 && (pt & 7) === 2) processor = decodeRipInputProcessorInfo(pr.subReader());
        else pr.skip(pt & 7);
      }
      notif.inputProcessorChanged = { processor };
    } else {
      r.skip(wt);
    }
  }
  return notif;
}
