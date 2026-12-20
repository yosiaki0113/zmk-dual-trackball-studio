/**
 * Typing test + key tester for the "テスト" tab.
 *
 * The app re-renders its whole tree with innerHTML, which would reset a typing session on
 * every keystroke, so this tab owns its DOM: the app renders an empty host element and
 * calls mount() after each render; keystrokes only touch the nodes created here.
 */

import { KEY_LAYOUT } from '../keymap/layout.js';
import { L } from '../i18n.js';
import { eventToZmkKeycode, getBindingDisplay } from '../keymap/keycodes.js';
import { keycodeToHidUsage } from '../keymap/hidUsage.js';

const TT_WORDS = {
  en: [
    'the', 'be', 'of', 'and', 'a', 'to', 'in', 'he', 'have', 'it', 'that', 'for', 'they', 'with', 'as',
    'not', 'on', 'she', 'at', 'by', 'this', 'we', 'you', 'do', 'but', 'from', 'or', 'which', 'one', 'would',
    'all', 'will', 'there', 'say', 'who', 'make', 'when', 'can', 'more', 'if', 'no', 'man', 'out', 'other',
    'so', 'what', 'time', 'up', 'go', 'about', 'than', 'into', 'could', 'state', 'only', 'new', 'year',
    'some', 'take', 'come', 'these', 'know', 'see', 'use', 'get', 'like', 'then', 'first', 'any', 'work',
    'now', 'may', 'such', 'give', 'over', 'think', 'most', 'even', 'find', 'day', 'also', 'after', 'way',
    'many', 'must', 'look', 'before', 'great', 'back', 'through', 'long', 'where', 'much', 'should', 'well',
    'people', 'down', 'own', 'just', 'because', 'good', 'each', 'those', 'feel', 'seem', 'how', 'high', 'too',
    'place', 'little', 'world', 'very', 'still', 'nation', 'hand', 'old', 'life', 'tell', 'write', 'become',
    'here', 'show', 'house', 'both', 'between', 'need', 'mean', 'call', 'develop', 'under', 'last', 'right',
    'move', 'thing', 'general', 'school', 'never', 'same', 'another', 'begin', 'while', 'number', 'part',
    'turn', 'real', 'leave', 'might', 'want', 'point', 'form', 'off', 'child', 'few', 'small', 'since',
    'against', 'ask', 'late', 'home', 'interest', 'large', 'person', 'end', 'open', 'public', 'follow',
    'during', 'present', 'without', 'again', 'hold', 'govern', 'around', 'possible', 'head', 'consider',
    'word', 'program', 'problem', 'however', 'lead', 'system', 'set', 'order', 'eye', 'plan', 'run', 'keep',
    'face', 'fact', 'group', 'play', 'stand', 'increase', 'early', 'course', 'change', 'help', 'line'
  ],
  romaji: [
    'arigatou', 'konnichiha', 'ohayou', 'konbanha', 'sayounara', 'onegaishimasu', 'sumimasen', 'daijoubu',
    'kiibo-do', 'torakkubo-ru', 'sakura', 'fujisan', 'toukyou', 'oosaka', 'kyouto', 'hokkaidou', 'okinawa',
    'shinkansen', 'densha', 'jitensha', 'gakkou', 'sensei', 'gakusei', 'tomodachi', 'kazoku', 'shigoto',
    'kaisha', 'kaigi', 'shiryou', 'meeru', 'denwa', 'jikan', 'ashita', 'kinou', 'kyou', 'mainichi',
    'shuumatsu', 'yasumi', 'ryokou', 'tabemono', 'nomimono', 'gohan', 'raamen', 'sushi', 'tenpura',
    'ocha', 'koohii', 'mizu', 'tenki', 'hare', 'ame', 'yuki', 'kaze', 'atsui', 'samui', 'tanoshii',
    'ureshii', 'kanashii', 'muzukashii', 'yasashii', 'hayai', 'osoi', 'ookii', 'chiisai', 'atarashii',
    'furui', 'kirei', 'shizuka', 'nigiyaka', 'benri', 'fuben', 'genki', 'shinsetsu', 'yuumei', 'taisetsu',
    'renshuu', 'benkyou', 'junbi', 'kakunin', 'settei', 'henkou', 'hozon', 'sakujo', 'tsuika', 'kensaku',
    'nyuuryoku', 'shutsuryoku', 'henkan', 'kanji', 'hiragana', 'katakana', 'nihongo', 'eigo', 'bunshou'
  ],
  code: [
    'const x = 1;', 'let y = [];', 'if (a > b) {', '} else {', 'return a + b;', 'for (i = 0; i < n; i++)',
    'x = y * 2;', 'arr[0] = "a";', 'obj.key = val;', 'a && b || c', '!(a == b)', 'fn(x, y);',
    'a !== b', 'x += 10;', 'y -= 5;', 'n % 2 === 0', '"hello"', "'world'", '`${name}`', '#include',
    'a < b > c', 'path/to/file', 'C:\\Users', 'user@mail.com', '50% off', '$100', '^_^', '~/.config',
    '(1 + 2) * 3', '{ a: 1 }', 'a | b & c', 'q?.r', 'def f():', 'print(x)', 'x => x + 1;', '#!/bin/sh'
  ],
  numbers: [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '12', '24', '31', '42', '64', '99', '100', '128',
    '256', '365', '404', '512', '777', '1024', '2026', '3.14', '0.5', '1,000', '9:30', '12/25', '080-1234',
    '1+1=2', '10-3', '5*6', '81/9'
  ]
};

const TT_MODES = [
  { id: 'en', ja: '英単語', en: 'English words' },
  { id: 'romaji', ja: 'ローマ字', en: 'Romaji' },
  { id: 'code', ja: '記号・コード', en: 'Symbols & code' },
  { id: 'numbers', ja: '数字', en: 'Numbers' }
];

const TT_LENGTHS = [10, 25, 50];

// Bit layout of the modifier byte that keycodeToHidUsage puts in the top 8 bits.
const MOD_BITS = { ctrl: 0x01, shift: 0x02, alt: 0x04, meta: 0x08 };

function ttEscape(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ttVisibleChar(ch) {
  return ch === ' ' ? '␣' : ch;
}

export class TypingTest {
  constructor(app) {
    this.app = app;
    this.mode = 'en';
    this.length = 25;
    this.host = null;
    this.covered = new Set();
    this.pressed = new Set();
    this.lastHit = null;
    this.onKeyDown = (e) => this.handleKeyDown(e);
    this.onKeyUp = (e) => this.handleKeyUp(e);
    this.onBlur = () => this.clearPressed();
    this.reset();
  }

  reset() {
    const pool = TT_WORDS[this.mode] || TT_WORDS.en;
    const words = [];
    for (let i = 0; i < this.length; i++) {
      let w;
      do { w = pool[Math.floor(Math.random() * pool.length)]; } while (words.length && w === words[words.length - 1] && pool.length > 1);
      words.push(w);
    }
    this.target = words.join(' ');
    this.typed = [];
    this.keystrokes = 0;
    this.correctStrokes = 0;
    this.missByChar = new Map();
    this.startedAt = null;
    this.finishedAt = null;
    this.imeWarning = false;
    clearInterval(this.timer);
    this.timer = null;
  }

  // ---------- lifecycle ----------
  mount(host) {
    this.unmount();
    this.host = host;
    host.innerHTML = this.shellHtml();
    this.cache();
    this.bindControls();
    this.renderText();
    this.renderStats();
    this.renderKeyboard();
    document.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  unmount() {
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    clearInterval(this.timer);
    this.timer = null;
    this.host = null;
  }

  // ---------- markup ----------
  shellHtml() {
    const half = (side) => `
      <div class="tt-half" aria-label="${side === 'left' ? 'Left half' : 'Right half'}">
        ${KEY_LAYOUT.filter((k) => k.half === side).map((k) => `
          <div class="tt-key" data-tt-key="${k.id}" style="grid-column:${k.col + 1}; grid-row:${k.row + 1};">
            <span class="tt-key-idx">${k.id}</span>
            <span class="tt-key-label"></span>
          </div>
        `).join('')}
      </div>
    `;
    return `
      <section class="panel tt-panel">
        <div class="tt-toolbar">
          <div class="rip-mode-seg">
            ${TT_MODES.map((m) => `<button type="button" class="rip-mode-btn ${this.mode === m.id ? 'active' : ''}" data-tt-mode="${m.id}">${L(m.ja, m.en)}</button>`).join('')}
          </div>
          <div class="rip-mode-seg">
            ${TT_LENGTHS.map((n) => `<button type="button" class="rip-mode-btn ${this.length === n ? 'active' : ''}" data-tt-length="${n}">${L(`${n}語`, `${n} words`)}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-sm" data-tt-restart>${L('↻ やり直す (Esc)', '↻ Restart (Esc)')}</button>
        </div>

        <div class="tt-stats">
          <div class="tt-stat"><span class="tt-stat-val" data-tt-wpm>0</span><span class="tt-stat-label">WPM</span></div>
          <div class="tt-stat"><span class="tt-stat-val" data-tt-acc>100%</span><span class="tt-stat-label">${L('正確さ', 'Accuracy')}</span></div>
          <div class="tt-stat"><span class="tt-stat-val" data-tt-time>0.0s</span><span class="tt-stat-label">${L('経過時間', 'Time')}</span></div>
          <div class="tt-stat"><span class="tt-stat-val" data-tt-progress>0%</span><span class="tt-stat-label">${L('進み具合', 'Progress')}</span></div>
        </div>

        <div class="tt-text-wrap">
          <div class="tt-text" data-tt-text></div>
          <div class="tt-hint" data-tt-hint></div>
          <div class="tt-result" data-tt-result hidden></div>
        </div>
      </section>

      <section class="panel tt-panel">
        <div class="panel-title">
          <span>${L('キーテスター', 'Key tester')}</span>
          <div class="row-gap">
            <span class="muted" data-tt-coverage></span>
            <button type="button" class="btn btn-sm" data-tt-clear-coverage>${L('チェックをリセット', 'Reset checks')}</button>
          </div>
        </div>
        <p class="muted tt-tester-note">${L(
          '押したキーがキー配置図で光ります。一度でも押せたキーは緑になるので、全キーの動作確認に使えます。表示はキーマップのレイヤー0（なければ他のレイヤー）から探しています。&mo などレイヤー切替だけのキーはPCに信号が届かないため光りません。',
          'Keys light up as you press them, and turn green once they have worked, so you can check every key. Keys are looked up in layer 0 of the keymap (then the other layers). Keys that only switch layers, such as &mo, send nothing to the PC and will not light.'
        )}</p>
        <div class="tt-board">
          ${half('left')}
          ${half('right')}
        </div>
        <div class="tt-last" data-tt-last></div>
      </section>
    `;
  }

  cache() {
    const q = (sel) => this.host.querySelector(sel);
    this.el = {
      text: q('[data-tt-text]'),
      hint: q('[data-tt-hint]'),
      result: q('[data-tt-result]'),
      wpm: q('[data-tt-wpm]'),
      acc: q('[data-tt-acc]'),
      time: q('[data-tt-time]'),
      progress: q('[data-tt-progress]'),
      coverage: q('[data-tt-coverage]'),
      last: q('[data-tt-last]'),
      keys: new Map([...this.host.querySelectorAll('[data-tt-key]')].map((n) => [Number(n.dataset.ttKey), n]))
    };
  }

  bindControls() {
    this.host.querySelectorAll('[data-tt-mode]').forEach((btn) => btn.addEventListener('click', () => {
      this.mode = btn.dataset.ttMode;
      this.reset();
      this.mount(this.host);
    }));
    this.host.querySelectorAll('[data-tt-length]').forEach((btn) => btn.addEventListener('click', () => {
      this.length = Number(btn.dataset.ttLength);
      this.reset();
      this.mount(this.host);
    }));
    this.host.querySelector('[data-tt-restart]')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.restart();
    });
    this.host.querySelector('[data-tt-clear-coverage]')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.covered.clear();
      this.lastHit = null;
      this.renderKeyboard();
    });
  }

  restart() {
    this.reset();
    this.renderText();
    this.renderStats();
  }

  // ---------- typing ----------
  handleKeyDown(e) {
    if (!this.host || !this.host.isConnected) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    this.lightKey(e, true);

    if (e.isComposing || e.key === 'Process') {
      this.imeWarning = true;
      this.renderHint();
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.restart();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave shortcuts (and modifier tests) alone

    if (e.key === 'Backspace') {
      e.preventDefault();
      if (this.finishedAt || this.typed.length === 0) return;
      this.typed.pop();
      this.renderText();
      this.renderStats();
      return;
    }

    if (e.key.length !== 1) return;
    e.preventDefault(); // keep Space from scrolling and "/" or "'" from opening find bars
    if (this.finishedAt) return;
    this.imeWarning = false;

    if (!this.startedAt) {
      this.startedAt = performance.now();
      this.timer = setInterval(() => this.renderStats(), 100);
    }
    const expected = this.target[this.typed.length];
    const ok = e.key === expected;
    this.keystrokes += 1;
    if (ok) this.correctStrokes += 1;
    else this.missByChar.set(expected, (this.missByChar.get(expected) || 0) + 1);
    this.typed.push(e.key);

    if (this.typed.length >= this.target.length) {
      this.finishedAt = performance.now();
      clearInterval(this.timer);
      this.timer = null;
    }
    this.renderText();
    this.renderStats();
  }

  handleKeyUp(e) {
    if (!this.host || !this.host.isConnected) return;
    this.lightKey(e, false);
  }

  clearPressed() {
    this.pressed.clear();
    if (this.host) this.renderKeyboard();
  }

  // ---------- key tester ----------
  // Finds the key position whose binding sends what this event reports: exact match with
  // modifiers first (LS(N1) for "!"), then the bare key, layer 0 before the other layers.
  findKeyForEvent(e) {
    const code = eventToZmkKeycode(e);
    if (!code) return null;
    const base = keycodeToHidUsage(code) & 0x00ffffff;
    if (!base) return null;
    let mods = 0;
    if (e.ctrlKey && !/^Control/.test(e.code)) mods |= MOD_BITS.ctrl;
    if (e.shiftKey && !/^Shift/.test(e.code)) mods |= MOD_BITS.shift;
    if (e.altKey && !/^Alt/.test(e.code)) mods |= MOD_BITS.alt;
    if (e.metaKey && !/^Meta|^OS/.test(e.code)) mods |= MOD_BITS.meta;

    const layers = this.app.config.layers || [];
    let fallback = null;
    for (let li = 0; li < layers.length; li++) {
      const bindings = layers[li]?.bindings || [];
      for (let pos = 0; pos < bindings.length; pos++) {
        const b = bindings[pos];
        if (!b) continue;
        const keys = [];
        if ((b.type === 'kp' || b.type === 'lt' || b.type === 'mt') && b.key) keys.push(b.key);
        if (b.type === 'mt' && b.mod) keys.push(b.mod);
        for (const k of keys) {
          const usage = keycodeToHidUsage(k) >>> 0;
          if ((usage & 0x00ffffff) !== base) continue;
          const bMods = (usage >>> 24) & 0xff;
          const leftMods = (bMods | (bMods >> 4)) & 0x0f; // treat right-hand modifiers like left
          if (leftMods === mods) return { pos, layer: li, code };
          if (!fallback) fallback = { pos, layer: li, code };
        }
      }
    }
    return fallback || { pos: null, layer: null, code };
  }

  lightKey(e, down) {
    const hit = this.findKeyForEvent(e);
    if (down) {
      this.lastHit = hit || { pos: null, layer: null, code: e.code || e.key };
      if (hit && hit.pos !== null) {
        this.pressed.add(hit.pos);
        this.covered.add(hit.pos);
      }
    } else if (hit && hit.pos !== null) {
      this.pressed.delete(hit.pos);
    } else if (!e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      this.pressed.clear();
    }
    this.renderKeyboard();
  }

  // ---------- rendering ----------
  renderText() {
    if (!this.el?.text) return;
    const parts = [];
    for (let i = 0; i < this.target.length; i++) {
      const ch = this.target[i];
      let cls = 'tt-char';
      if (i < this.typed.length) cls += this.typed[i] === ch ? ' ok' : ' bad';
      if (i === this.typed.length && !this.finishedAt) cls += ' current';
      if (ch === ' ') cls += ' space';
      const shown = i < this.typed.length && this.typed[i] !== ch && ch === ' ' ? '·' : ch;
      parts.push(`<span class="${cls}">${ttEscape(shown)}</span>`);
    }
    this.el.text.innerHTML = parts.join('');
    this.renderHint();
    this.renderResult();
  }

  renderHint() {
    if (!this.el?.hint) return;
    if (this.imeWarning) {
      this.el.hint.textContent = L('日本語入力（IME）がオンになっています。半角英数に切り替えてください。', 'Japanese input (IME) is on. Switch to direct (half-width) input.');
      this.el.hint.className = 'tt-hint warn';
    } else if (!this.startedAt) {
      this.el.hint.textContent = L('キーを打つと始まります。Backspaceで1文字戻り、Escでやり直します。', 'Start typing to begin. Backspace goes back one character, Esc restarts.');
      this.el.hint.className = 'tt-hint';
    } else {
      this.el.hint.textContent = '';
      this.el.hint.className = 'tt-hint';
    }
  }

  computeStats() {
    const now = this.finishedAt || performance.now();
    const elapsedMs = this.startedAt ? now - this.startedAt : 0;
    const minutes = elapsedMs / 60000;
    let correctChars = 0;
    for (let i = 0; i < this.typed.length; i++) if (this.typed[i] === this.target[i]) correctChars += 1;
    const wpm = minutes > 0 ? Math.round((correctChars / 5) / minutes) : 0;
    const acc = this.keystrokes > 0 ? Math.round((this.correctStrokes / this.keystrokes) * 1000) / 10 : 100;
    const progress = Math.round((this.typed.length / this.target.length) * 100);
    return { elapsedMs, wpm, acc, progress, errors: this.keystrokes - this.correctStrokes };
  }

  renderStats() {
    if (!this.el?.wpm) return;
    const s = this.computeStats();
    this.el.wpm.textContent = String(s.wpm);
    this.el.acc.textContent = `${s.acc}%`;
    this.el.time.textContent = `${(s.elapsedMs / 1000).toFixed(1)}s`;
    this.el.progress.textContent = `${s.progress}%`;
  }

  renderResult() {
    if (!this.el?.result) return;
    if (!this.finishedAt) {
      this.el.result.hidden = true;
      return;
    }
    const s = this.computeStats();
    const missed = [...this.missByChar.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    this.el.result.hidden = false;
    this.el.result.innerHTML = `
      <div class="tt-result-title">${L('完了！', 'Done!')}</div>
      <div class="tt-result-grid">
        <div><strong>${s.wpm}</strong><span>WPM</span></div>
        <div><strong>${s.acc}%</strong><span>${L('正確さ', 'Accuracy')}</span></div>
        <div><strong>${s.errors}</strong><span>${L('ミス', 'Mistakes')}</span></div>
        <div><strong>${(s.elapsedMs / 1000).toFixed(1)}s</strong><span>${L('時間', 'Time')}</span></div>
      </div>
      ${missed.length ? `
        <div class="tt-missed">
          <span class="muted">${L('ミスが多かった文字', 'Most missed')}:</span>
          ${missed.map(([ch, n]) => `<span class="tt-missed-chip">${ttEscape(ttVisibleChar(ch))}<small>×${n}</small></span>`).join('')}
        </div>
      ` : `<div class="muted">${L('ノーミスでした 🎉', 'No mistakes 🎉')}</div>`}
      <button type="button" class="btn btn-primary" data-tt-again>${L('もう一度 (Esc)', 'Again (Esc)')}</button>
    `;
    this.el.result.querySelector('[data-tt-again]')?.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.restart();
    });
  }

  renderKeyboard() {
    if (!this.el?.keys) return;
    const layers = this.app.config.layers || [];
    const osLayout = this.app.config.meta?.osLayout || 'jis';
    for (const [pos, node] of this.el.keys) {
      const disp = getBindingDisplay(layers[0]?.bindings?.[pos] || { type: 'trans' }, layers, osLayout);
      const label = node.querySelector('.tt-key-label');
      const text = disp.tap || '';
      if (label.textContent !== text) label.textContent = text;
      node.classList.toggle('pressed', this.pressed.has(pos));
      node.classList.toggle('covered', this.covered.has(pos));
    }
    if (this.el.coverage) {
      this.el.coverage.textContent = L(`確認済み ${this.covered.size} / ${KEY_LAYOUT.length} キー`, `${this.covered.size} / ${KEY_LAYOUT.length} keys checked`);
    }
    if (this.el.last) {
      const h = this.lastHit;
      if (!h) {
        this.el.last.textContent = L('キーを押すと、ここに結果が表示されます。', 'Press a key to see what the keyboard sent.');
      } else if (h.pos === null) {
        this.el.last.textContent = L(`最後のキー: ${h.code}（キーマップに見つかりません）`, `Last key: ${h.code} (not found in the keymap)`);
      } else {
        this.el.last.textContent = L(`最後のキー: ${h.code}  →  #${h.pos}（レイヤー ${h.layer}）`, `Last key: ${h.code}  →  #${h.pos} (layer ${h.layer})`);
      }
    }
  }
}
