/**
 * Zero-dependency ZMK Studio RPC Framing & Protobuf v3 Codec
 * Wire format strictly matches @zmkfirmware/zmk-studio-ts-client (zmk-studio-messages).
 */

export const FRAMING_SOF = 0xab;
export const FRAMING_ESC = 0xac;
export const FRAMING_EOF = 0xad;

export const LOCK_STATE = {
  LOCKED: 0,
  UNLOCKED: 1
};

export const META_ERROR_NAMES = {
  0: 'GENERIC',
  1: 'UNLOCK_REQUIRED',
  2: 'RPC_NOT_FOUND',
  3: 'MSG_DECODE_FAILED',
  4: 'MSG_ENCODE_FAILED'
};

export function encodeFrame(payloadBytes) {
  const out = [FRAMING_SOF];
  for (let i = 0; i < payloadBytes.length; i++) {
    const b = payloadBytes[i];
    if (b === FRAMING_SOF || b === FRAMING_ESC || b === FRAMING_EOF) {
      out.push(FRAMING_ESC);
    }
    out.push(b);
  }
  out.push(FRAMING_EOF);
  return new Uint8Array(out);
}

export class FrameDecoder {
  constructor() {
    this.state = 0; // 0: IDLE, 1: DATA, 2: ESCAPED
    this.buf = [];
  }

  push(chunk) {
    const frames = [];
    for (let i = 0; i < chunk.length; i++) {
      const b = chunk[i];
      if (this.state === 0) {
        if (b === FRAMING_SOF) {
          this.buf = [];
          this.state = 1;
        }
        // Ignore leading noise bytes while IDLE
      } else if (this.state === 1) {
        if (b === FRAMING_SOF) {
          // Resync on unexpected SoF
          this.buf = [];
        } else if (b === FRAMING_ESC) {
          this.state = 2;
        } else if (b === FRAMING_EOF) {
          frames.push(new Uint8Array(this.buf));
          this.buf = [];
          this.state = 0;
        } else {
          this.buf.push(b);
        }
      } else if (this.state === 2) {
        this.buf.push(b);
        this.state = 1;
      }
    }
    return frames;
  }
}

// --- Minimal Protobuf Binary Writer & Reader ---

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export class ProtoWriter {
  constructor() {
    this.bytes = [];
  }

  varint(val) {
    let v = val >>> 0;
    while (v >= 0x80) {
      this.bytes.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    this.bytes.push(v);
    return this;
  }

  sint32(val) {
    const n = Number(val) | 0;
    return this.varint(((n << 1) ^ (n >> 31)) >>> 0);
  }

  tag(fieldNo, wireType) {
    return this.varint(((fieldNo << 3) | wireType) >>> 0);
  }

  uint32Field(fieldNo, val, includeZero = false) {
    const v = val >>> 0;
    if (v === 0 && !includeZero) return this;
    return this.tag(fieldNo, 0).varint(v);
  }

  int32Field(fieldNo, val, includeZero = false) {
    const v = Number(val) | 0;
    if (v === 0 && !includeZero) return this;
    if (v >= 0) return this.tag(fieldNo, 0).varint(v);
    // Negative int32 in proto3 is 10-byte two's complement
    this.tag(fieldNo, 0);
    const u = v >>> 0;
    this.bytes.push(
      (u & 0x7f) | 0x80,
      ((u >>> 7) & 0x7f) | 0x80,
      ((u >>> 14) & 0x7f) | 0x80,
      ((u >>> 21) & 0x7f) | 0x80,
      ((u >>> 28) & 0x0f) | 0xf0,
      0xff, 0xff, 0xff, 0xff, 0x01
    );
    return this;
  }

  sint32Field(fieldNo, val, includeZero = false) {
    const v = Number(val) | 0;
    if (v === 0 && !includeZero) return this;
    return this.tag(fieldNo, 0).sint32(v);
  }

  boolField(fieldNo, val) {
    if (val === undefined) return this;
    return this.tag(fieldNo, 0).varint(val ? 1 : 0);
  }

  stringField(fieldNo, str) {
    if (!str) return this;
    const enc = textEncoder.encode(str);
    return this.tag(fieldNo, 2).varint(enc.length).appendBytes(enc);
  }

  bytesField(fieldNo, arr) {
    if (!arr || arr.length === 0) return this;
    return this.tag(fieldNo, 2).varint(arr.length).appendBytes(arr);
  }

  subMessage(fieldNo, encodeFn) {
    const sub = new ProtoWriter();
    encodeFn(sub);
    const data = sub.finish();
    return this.tag(fieldNo, 2).varint(data.length).appendBytes(data);
  }

  appendBytes(arr) {
    for (let i = 0; i < arr.length; i++) this.bytes.push(arr[i]);
    return this;
  }

  finish() {
    return new Uint8Array(this.bytes);
  }
}

export class ProtoReader {
  constructor(buf, start = 0, end = buf.length) {
    this.buf = buf;
    this.pos = start;
    this.end = end;
  }

  varint() {
    let res = 0;
    let shift = 0;
    while (this.pos < this.end) {
      const b = this.buf[this.pos++];
      res |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return res >>> 0;
      shift += 7;
      if (shift >= 35) {
        // Consume upper bits for 64-bit negative int32
        while (this.pos < this.end && (this.buf[this.pos++] & 0x80) !== 0);
        return res >>> 0;
      }
    }
    return res >>> 0;
  }

  int32() {
    return this.varint() | 0;
  }

  sint32() {
    const n = this.varint();
    return (n >>> 1) ^ -(n & 1);
  }

  bool() {
    return this.varint() !== 0;
  }

  bytes() {
    const len = this.varint();
    const start = this.pos;
    this.pos = Math.min(this.end, this.pos + len);
    return this.buf.subarray(start, this.pos);
  }

  string() {
    return textDecoder.decode(this.bytes());
  }

  subReader() {
    const len = this.varint();
    const start = this.pos;
    this.pos = Math.min(this.end, this.pos + len);
    return new ProtoReader(this.buf, start, this.pos);
  }

  skip(wireType) {
    if (wireType === 0) this.varint();
    else if (wireType === 1) this.pos += 8;
    else if (wireType === 2) {
      const len = this.varint();
      this.pos += len;
    } else if (wireType === 5) this.pos += 4;
    else this.pos = this.end;
  }
}

// --- Studio RPC Message Encoders & Decoders ---

function encodeBehaviorBinding(w, b) {
  w.sint32Field(1, b.behaviorId || 0);
  w.uint32Field(2, b.param1 || 0);
  w.uint32Field(3, b.param2 || 0);
}

function decodeBehaviorBinding(r) {
  const msg = { behaviorId: 0, param1: 0, param2: 0 };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) msg.behaviorId = r.sint32();
    else if (fn === 2 && wt === 0) msg.param1 = r.varint();
    else if (fn === 3 && wt === 0) msg.param2 = r.varint();
    else r.skip(wt);
  }
  return msg;
}

export function encodeStudioRequest(req) {
  const w = new ProtoWriter();
  w.uint32Field(1, req.requestId || 0);

  if (req.core) {
    w.subMessage(3, (cw) => {
      if (req.core.getDeviceInfo !== undefined) cw.boolField(1, req.core.getDeviceInfo);
      if (req.core.getLockState !== undefined) cw.boolField(2, req.core.getLockState);
      if (req.core.lock !== undefined) cw.boolField(3, req.core.lock);
      if (req.core.resetSettings !== undefined) cw.boolField(4, req.core.resetSettings);
    });
  }

  if (req.behaviors) {
    w.subMessage(4, (bw) => {
      if (req.behaviors.listAllBehaviors !== undefined) bw.boolField(1, req.behaviors.listAllBehaviors);
      if (req.behaviors.getBehaviorDetails) {
        bw.subMessage(2, (dw) => {
          dw.uint32Field(1, req.behaviors.getBehaviorDetails.behaviorId || 0);
        });
      }
    });
  }

  if (req.keymap) {
    w.subMessage(5, (kw) => {
      const k = req.keymap;
      if (k.getKeymap !== undefined) kw.boolField(1, k.getKeymap);
      if (k.setLayerBinding) {
        kw.subMessage(2, (sw) => {
          sw.uint32Field(1, k.setLayerBinding.layerId || 0);
          sw.int32Field(2, k.setLayerBinding.keyPosition || 0);
          if (k.setLayerBinding.binding) {
            sw.subMessage(3, (bbw) => encodeBehaviorBinding(bbw, k.setLayerBinding.binding));
          }
        });
      }
      if (k.checkUnsavedChanges !== undefined) kw.boolField(3, k.checkUnsavedChanges);
      if (k.saveChanges !== undefined) kw.boolField(4, k.saveChanges);
      if (k.discardChanges !== undefined) kw.boolField(5, k.discardChanges);
      if (k.getPhysicalLayouts !== undefined) kw.boolField(6, k.getPhysicalLayouts);
      if (k.setActivePhysicalLayout !== undefined) kw.uint32Field(7, k.setActivePhysicalLayout, true);
      if (k.moveLayer) {
        kw.subMessage(8, (mw) => {
          mw.uint32Field(1, k.moveLayer.startIndex || 0);
          mw.uint32Field(2, k.moveLayer.destIndex || 0);
        });
      }
      if (k.addLayer !== undefined) {
        kw.subMessage(9, () => {});
      }
      if (k.removeLayer) {
        kw.subMessage(10, (rw) => {
          rw.uint32Field(1, k.removeLayer.layerIndex || 0);
        });
      }
      if (k.restoreLayer) {
        kw.subMessage(11, (rw) => {
          rw.uint32Field(1, k.restoreLayer.layerId || 0);
          rw.uint32Field(2, k.restoreLayer.atIndex || 0);
        });
      }
      if (k.setLayerProps) {
        kw.subMessage(12, (pw) => {
          pw.uint32Field(1, k.setLayerProps.layerId || 0);
          pw.stringField(2, k.setLayerProps.name || '');
        });
      }
    });
  }

  if (req.custom) {
    w.subMessage(100, (cw) => {
      if (req.custom.listCustomSubsystems !== undefined) {
        cw.subMessage(1, () => {});
      }
      if (req.custom.call) {
        cw.subMessage(2, (callw) => {
          callw.uint32Field(1, req.custom.call.subsystemIndex || 0);
          callw.bytesField(2, req.custom.call.payload || new Uint8Array(0));
        });
      }
    });
  }

  return w.finish();
}

function decodeLayer(lr) {
  const layer = { id: 0, name: '', bindings: [] };
  while (lr.pos < lr.end) {
    const ltag = lr.varint();
    const lfn = ltag >>> 3;
    const lwt = ltag & 7;
    if (lfn === 1 && lwt === 0) layer.id = lr.varint();
    else if (lfn === 2 && lwt === 2) layer.name = lr.string();
    else if (lfn === 3 && lwt === 2) layer.bindings.push(decodeBehaviorBinding(lr.subReader()));
    else lr.skip(lwt);
  }
  return layer;
}

function decodeKeymap(r) {
  const msg = { layers: [], availableLayers: 0, maxLayerNameLength: 0 };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      msg.layers.push(decodeLayer(r.subReader()));
    } else if (fn === 2 && wt === 0) msg.availableLayers = r.varint();
    else if (fn === 3 && wt === 0) msg.maxLayerNameLength = r.varint();
    else r.skip(wt);
  }
  return msg;
}

function decodePhysicalLayouts(r) {
  const msg = { activeLayoutIndex: 0, layouts: [] };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) msg.activeLayoutIndex = r.varint();
    else if (fn === 2 && wt === 2) {
      const lr = r.subReader();
      const layout = { name: '', keys: [] };
      while (lr.pos < lr.end) {
        const ltag = lr.varint();
        const lfn = ltag >>> 3;
        const lwt = ltag & 7;
        if (lfn === 1 && lwt === 2) layout.name = lr.string();
        else if (lfn === 2 && lwt === 2) {
          const kr = lr.subReader();
          const k = { width: 0, height: 0, x: 0, y: 0, r: 0, rx: 0, ry: 0 };
          while (kr.pos < kr.end) {
            const ktag = kr.varint();
            const kfn = ktag >>> 3;
            const kwt = ktag & 7;
            if (kfn === 1 && kwt === 0) k.width = kr.sint32();
            else if (kfn === 2 && kwt === 0) k.height = kr.sint32();
            else if (kfn === 3 && kwt === 0) k.x = kr.sint32();
            else if (kfn === 4 && kwt === 0) k.y = kr.sint32();
            else if (kfn === 5 && kwt === 0) k.r = kr.sint32();
            else if (kfn === 6 && kwt === 0) k.rx = kr.sint32();
            else if (kfn === 7 && kwt === 0) k.ry = kr.sint32();
            else kr.skip(kwt);
          }
          layout.keys.push(k);
        } else lr.skip(lwt);
      }
      msg.layouts.push(layout);
    } else r.skip(wt);
  }
  return msg;
}

function decodeParamDesc(r) {
  const p = { name: '' };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) p.name = r.string();
    else if (fn === 2 && wt === 2) { r.subReader(); p.nil = {}; }
    else if (fn === 3 && wt === 0) p.constant = r.varint();
    else if (fn === 4 && wt === 2) {
      const rr = r.subReader();
      const range = { min: 0, max: 0 };
      while (rr.pos < rr.end) {
        const rtag = rr.varint();
        const rfn = rtag >>> 3;
        const rwt = rtag & 7;
        if (rfn === 1 && rwt === 0) range.min = rr.int32();
        else if (rfn === 2 && rwt === 0) range.max = rr.int32();
        else rr.skip(rwt);
      }
      p.range = range;
    } else if (fn === 5 && wt === 2) {
      const hr = r.subReader();
      const hid = { keyboardMax: 0, consumerMax: 0 };
      while (hr.pos < hr.end) {
        const htag = hr.varint();
        const hfn = htag >>> 3;
        const hwt = htag & 7;
        if (hfn === 1 && hwt === 0) hid.keyboardMax = hr.varint();
        else if (hfn === 2 && hwt === 0) hid.consumerMax = hr.varint();
        else hr.skip(hwt);
      }
      p.hidUsage = hid;
    } else if (fn === 6 && wt === 2) { r.subReader(); p.layerId = {}; }
    else r.skip(wt);
  }
  return p;
}

function decodeBehaviorDetails(r) {
  const msg = { id: 0, displayName: '', metadata: [] };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) msg.id = r.varint();
    else if (fn === 2 && wt === 2) msg.displayName = r.string();
    else if (fn === 3 && wt === 2) {
      const mr = r.subReader();
      const set = { param1: [], param2: [] };
      while (mr.pos < mr.end) {
        const mtag = mr.varint();
        const mfn = mtag >>> 3;
        const mwt = mtag & 7;
        if (mfn === 1 && mwt === 2) set.param1.push(decodeParamDesc(mr.subReader()));
        else if (mfn === 2 && mwt === 2) set.param2.push(decodeParamDesc(mr.subReader()));
        else mr.skip(mwt);
      }
      msg.metadata.push(set);
    } else r.skip(wt);
  }
  return msg;
}

function decodeOkErr(r, okDecoder) {
  const out = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1) out.ok = okDecoder(r, wt);
    else if (fn === 2 && wt === 0) out.err = r.int32();
    else r.skip(wt);
  }
  return out;
}

export function decodeStudioResponse(bytes) {
  const r = new ProtoReader(bytes);
  const res = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const rr = r.subReader();
      const reqResp = { requestId: 0 };
      while (rr.pos < rr.end) {
        const rtag = rr.varint();
        const rfn = rtag >>> 3;
        const rwt = rtag & 7;
        if (rfn === 1 && rwt === 0) reqResp.requestId = rr.varint();
        else if (rfn === 2 && rwt === 2) {
          const mr = rr.subReader();
          const meta = {};
          while (mr.pos < mr.end) {
            const mtag = mr.varint();
            const mfn = mtag >>> 3;
            const mwt = mtag & 7;
            if (mfn === 1 && mwt === 0) meta.noResponse = mr.bool();
            else if (mfn === 2 && mwt === 0) meta.simpleError = mr.int32();
            else mr.skip(mwt);
          }
          reqResp.meta = meta;
        } else if (rfn === 3 && rwt === 2) {
          const cr = rr.subReader();
          const core = {};
          while (cr.pos < cr.end) {
            const ctag = cr.varint();
            const cfn = ctag >>> 3;
            const cwt = ctag & 7;
            if (cfn === 1 && cwt === 2) {
              const dr = cr.subReader();
              const info = { name: '', serialNumber: new Uint8Array(0) };
              while (dr.pos < dr.end) {
                const dtag = dr.varint();
                const dfn = dtag >>> 3;
                const dwt = dtag & 7;
                if (dfn === 1 && dwt === 2) info.name = dr.string();
                else if (dfn === 2 && dwt === 2) info.serialNumber = dr.bytes();
                else dr.skip(dwt);
              }
              core.getDeviceInfo = info;
            } else if (cfn === 2 && cwt === 0) core.getLockState = cr.int32();
            else if (cfn === 4 && cwt === 0) core.resetSettings = cr.bool();
            else cr.skip(cwt);
          }
          reqResp.core = core;
        } else if (rfn === 4 && rwt === 2) {
          const br = rr.subReader();
          const beh = {};
          while (br.pos < br.end) {
            const btag = br.varint();
            const bfn = btag >>> 3;
            const bwt = btag & 7;
            if (bfn === 1 && bwt === 2) {
              const lr = br.subReader();
              const behaviors = [];
              while (lr.pos < lr.end) {
                const ltag = lr.varint();
                const lfn = ltag >>> 3;
                const lwt = ltag & 7;
                if (lfn === 1 && lwt === 0) behaviors.push(lr.varint());
                else if (lfn === 1 && lwt === 2) {
                  const pr = lr.subReader();
                  while (pr.pos < pr.end) behaviors.push(pr.varint());
                } else lr.skip(lwt);
              }
              beh.listAllBehaviors = { behaviors };
            } else if (bfn === 2 && bwt === 2) {
              beh.getBehaviorDetails = decodeBehaviorDetails(br.subReader());
            } else br.skip(bwt);
          }
          reqResp.behaviors = beh;
        } else if (rfn === 5 && rwt === 2) {
          const kr = rr.subReader();
          const km = {};
          while (kr.pos < kr.end) {
            const ktag = kr.varint();
            const kfn = ktag >>> 3;
            const kwt = ktag & 7;
            if (kfn === 1 && kwt === 2) km.getKeymap = decodeKeymap(kr.subReader());
            else if (kfn === 2 && kwt === 0) km.setLayerBinding = kr.int32();
            else if (kfn === 3 && kwt === 0) km.checkUnsavedChanges = kr.bool();
            else if (kfn === 4 && kwt === 2) km.saveChanges = decodeOkErr(kr.subReader(), (r2) => r2.bool());
            else if (kfn === 5 && kwt === 0) km.discardChanges = kr.bool();
            else if (kfn === 6 && kwt === 2) km.getPhysicalLayouts = decodePhysicalLayouts(kr.subReader());
            else if (kfn === 7 && kwt === 2) km.setActivePhysicalLayout = decodeOkErr(kr.subReader(), (r2) => decodeKeymap(r2.subReader()));
            else if (kfn === 8 && kwt === 2) km.moveLayer = decodeOkErr(kr.subReader(), (r2) => decodeKeymap(r2.subReader()));
            else if (kfn === 9 && kwt === 2) {
              km.addLayer = decodeOkErr(kr.subReader(), (r2) => {
                const ar = r2.subReader();
                const det = { index: 0, layer: undefined };
                while (ar.pos < ar.end) {
                  const atag = ar.varint();
                  const afn = atag >>> 3;
                  const awt = atag & 7;
                  if (afn === 1 && awt === 0) det.index = ar.varint();
                  else if (afn === 2 && awt === 2) det.layer = decodeLayer(ar.subReader());
                  else ar.skip(awt);
                }
                return det;
              });
            } else if (kfn === 10 && kwt === 2) km.removeLayer = decodeOkErr(kr.subReader(), (r2) => { r2.subReader(); return {}; });
            else if (kfn === 12 && kwt === 0) km.setLayerProps = kr.int32();
            else kr.skip(kwt);
          }
          reqResp.keymap = km;
        } else if (rfn === 100 && rwt === 2) {
          const cr = rr.subReader();
          const cust = {};
          while (cr.pos < cr.end) {
            const ctag = cr.varint();
            const cfn = ctag >>> 3;
            const cwt = ctag & 7;
            if (cfn === 1 && cwt === 2) {
              const lr = cr.subReader();
              const subsystems = [];
              while (lr.pos < lr.end) {
                const ltag = lr.varint();
                if ((ltag >>> 3) === 1 && (ltag & 7) === 2) {
                  const ir = lr.subReader();
                  const info = { index: 0, identifier: '', uiUrl: [] };
                  while (ir.pos < ir.end) {
                    const itag = ir.varint();
                    const ifn = itag >>> 3;
                    const iwt = itag & 7;
                    if (ifn === 1 && iwt === 0) info.index = ir.varint();
                    else if (ifn === 2 && iwt === 2) info.identifier = ir.string();
                    else if (ifn === 3 && iwt === 2) info.uiUrl.push(ir.string());
                    else ir.skip(iwt);
                  }
                  subsystems.push(info);
                } else lr.skip(ltag & 7);
              }
              cust.listCustomSubsystems = { subsystems };
            } else if (cfn === 2 && cwt === 2) {
              const callr = cr.subReader();
              const callResp = { subsystemIndex: 0, payload: new Uint8Array(0) };
              while (callr.pos < callr.end) {
                const ct2 = callr.varint();
                const cf2 = ct2 >>> 3;
                const cw2 = ct2 & 7;
                if (cf2 === 1 && cw2 === 0) callResp.subsystemIndex = callr.varint();
                else if (cf2 === 2 && cw2 === 2) callResp.payload = new Uint8Array(callr.bytes());
                else callr.skip(cw2);
              }
              cust.call = callResp;
            } else cr.skip(cwt);
          }
          reqResp.custom = cust;
        } else rr.skip(rwt);
      }
      res.requestResponse = reqResp;
    } else if (fn === 2 && wt === 2) {
      const nr = r.subReader();
      const notif = {};
      while (nr.pos < nr.end) {
        const ntag = nr.varint();
        const nfn = ntag >>> 3;
        const nwt = ntag & 7;
        if (nfn === 2 && nwt === 2) {
          const cr = nr.subReader();
          const core = {};
          while (cr.pos < cr.end) {
            const ctag = cr.varint();
            if ((ctag >>> 3) === 1 && (ctag & 7) === 0) core.lockStateChanged = cr.int32();
            else cr.skip(ctag & 7);
          }
          notif.core = core;
        } else if (nfn === 5 && nwt === 2) {
          const kr = nr.subReader();
          const km = {};
          while (kr.pos < kr.end) {
            const ktag = kr.varint();
            if ((ktag >>> 3) === 1 && (ktag & 7) === 0) km.unsavedChangesStatusChanged = kr.bool();
            else kr.skip(ktag & 7);
          }
          notif.keymap = km;
        } else if (nfn === 100 && nwt === 2) {
          const cr = nr.subReader();
          const cust = {};
          while (cr.pos < cr.end) {
            const ctag = cr.varint();
            if ((ctag >>> 3) === 1 && (ctag & 7) === 2) {
              const cnr = cr.subReader();
              const cn = { subsystemIndex: 0, payload: new Uint8Array(0) };
              while (cnr.pos < cnr.end) {
                const t2 = cnr.varint();
                const f2 = t2 >>> 3;
                const w2 = t2 & 7;
                if (f2 === 1 && w2 === 0) cn.subsystemIndex = cnr.varint();
                else if (f2 === 2 && w2 === 2) cn.payload = new Uint8Array(cnr.bytes());
                else cnr.skip(w2);
              }
              cust.customNotification = cn;
            } else cr.skip(ctag & 7);
          }
          notif.custom = cust;
        } else nr.skip(nwt);
      }
      res.notification = notif;
    } else r.skip(wt);
  }
  return res;
}
