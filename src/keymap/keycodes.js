/**
 * ZMK Keycodes, Modifiers, Behaviors, and JIS-First Display Formatting
 *
 * Defaults to Japanese JIS (OADG 109A) OS layout so every assignment button
 * and keycap label matches the actual character output on a Japanese OS,
 * while sending standard ZMK HID keycodes compatible with ZMK Studio RPC.
 */

import { L } from '../i18n.js';

export const KEY_CATEGORIES = [
  { id: 'alpha',    ja: '英字',         en: 'Letters' },
  { id: 'number',   ja: '数字',         en: 'Numbers' },
  { id: 'symbol',   ja: '記号',         en: 'Symbols' },
  { id: 'ime',      ja: '日本語・IME',  en: 'JP / IME' },
  { id: 'modifier', ja: '修飾・制御',   en: 'Mods & Control' },
  { id: 'nav',      ja: '移動・編集',   en: 'Navigation' },
  { id: 'function', ja: 'ファンクション', en: 'Function' },
  { id: 'mouse',    ja: 'マウス',       en: 'Mouse' },
  { id: 'layer',    ja: 'レイヤー',     en: 'Layers' },
  { id: 'media',    ja: 'メディア',     en: 'Media' },
  { id: 'system',   ja: 'BT・システム', en: 'BT & System' },
  { id: 'special',  ja: '特殊',         en: 'Special' }
];

export const MODIFIER_OPTIONS = [
  { code: 'LCTRL',  short: 'Ctrl',  wrap: 'LC',  label: '左 Ctrl', labelEn: 'Left Ctrl' },
  { code: 'LSHFT',  short: 'Shift', wrap: 'LS',  label: '左 Shift', labelEn: 'Left Shift' },
  { code: 'LALT',   short: 'Alt',   wrap: 'LA',  label: '左 Alt / Opt', labelEn: 'Left Alt / Opt' },
  { code: 'LGUI',   short: 'Win',   wrap: 'LG',  label: '左 Win / Cmd (GUI)', labelEn: 'Left Win / Cmd (GUI)' },
  { code: 'RCTRL',  short: 'RCtrl', wrap: 'RC',  label: '右 Ctrl', labelEn: 'Right Ctrl' },
  { code: 'RSHFT',  short: 'RShft', wrap: 'RS',  label: '右 Shift', labelEn: 'Right Shift' },
  { code: 'RALT',   short: 'RAlt',  wrap: 'RA',  label: '右 Alt / Opt', labelEn: 'Right Alt / Opt' },
  { code: 'RGUI',   short: 'RWin',  wrap: 'RG',  label: '右 Win / Cmd (GUI)', labelEn: 'Right Win / Cmd (GUI)' }
];

/**
 * JIS (109A) Symbol Button Definitions (ordered intuitively for Japanese keyboards)
 * Each entry maps the JIS character the user wants to output to the exact ZMK keycode.
 */
export const JIS_SYMBOLS = [
  // Unshifted JIS symbols (単打記号)
  { code: 'MINUS',    label: '-',   hint: 'ハイフン',          sub: 'MINUS',    search: '- hyphen minus ハイフン マイナス ー' },
  { code: 'EQUAL',    label: '^',   hint: 'ハット (JIS)',      sub: 'EQUAL',    search: '^ caret hat ハット べき乗' },
  { code: 'INT3',     label: '¥',   hint: '円マーク / ¥',      sub: 'INT3',     search: '¥ yen 円 バックスラッシュ int3' },
  { code: 'LBKT',     label: '@',   hint: 'アットマーク (JIS)', sub: 'LBKT',     search: '@ at アットマーク' },
  { code: 'RBKT',     label: '[',   hint: '左角括弧 (JIS)',    sub: 'RBKT',     search: '[ bracket 括弧 かっこ' },
  { code: 'BSLH',     label: ']',   hint: '右角括弧 (JIS)',    sub: 'BSLH',     search: '] bracket 括弧 かっこ' },
  { code: 'SEMI',     label: ';',   hint: 'セミコロン',        sub: 'SEMI',     search: '; semicolon セミコロン' },
  { code: 'SQT',      label: ':',   hint: 'コロン (JIS)',      sub: 'SQT',      search: ': colon コロン' },
  { code: 'COMMA',    label: ',',   hint: 'カンマ / 、',       sub: 'COMMA',    search: ', comma カンマ 読点' },
  { code: 'DOT',      label: '.',   hint: 'ピリオド / 。',     sub: 'DOT',      search: '. dot period ピリオド 句点' },
  { code: 'FSLH',     label: '/',   hint: 'スラッシュ / ・',   sub: 'FSLH',     search: '/ slash スラッシュ' },
  { code: 'INT1',     label: '\\',  hint: 'ろ / バックスラッシュ', sub: 'INT1', search: '\\ backslash ろ バックスラッシュ int1' },

  // Shifted JIS symbols (Shift記号 — 1打鍵で直接出力)
  { code: 'EXCL',     label: '!',   hint: '感嘆符 (Shift+1)',  sub: 'EXCL',     search: '! excl exclamation びっくり 感嘆符' },
  { code: 'AT',       label: '"',   hint: '二重引用符 (Shift+2)', sub: 'AT',    search: '" dqt quote ダブルクォート 引用' },
  { code: 'HASH',     label: '#',   hint: 'シャープ (Shift+3)', sub: 'HASH',    search: '# hash sharp シャープ' },
  { code: 'DLLR',     label: '$',   hint: 'ドル (Shift+4)',    sub: 'DLLR',     search: '$ dollar ドル' },
  { code: 'PRCNT',    label: '%',   hint: 'パーセント (Shift+5)', sub: 'PRCNT', search: '% percent パーセント' },
  { code: 'CARET',    label: '&',   hint: 'アンド (Shift+6)',  sub: 'CARET',    search: '& amp and アンド アンパサンド' },
  { code: 'AMPS',     label: "'",   hint: '引用符 (Shift+7)',  sub: 'AMPS',     search: "' sqt quote シングルクォート 引用" },
  { code: 'ASTRK',    label: '(',   hint: '左丸括弧 (Shift+8)', sub: 'ASTRK',   search: '( lpar paren 括弧 かっこ' },
  { code: 'LPAR',     label: ')',   hint: '右丸括弧 (Shift+9)', sub: 'LPAR',    search: ') rpar paren 括弧 かっこ' },
  { code: 'UNDER',    label: '=',   hint: 'イコール (Shift+-)', sub: 'UNDER',   search: '= equal イコール 等号' },
  { code: 'PLUS',     label: '~',   hint: 'チルダ (Shift+^)',  sub: 'PLUS',     search: '~ tilde チルダ 波線' },
  { code: 'LS(INT3)', label: '|',   hint: 'パイプ (Shift+¥)',  sub: 'LS(INT3)', search: '| pipe パイプ 縦棒' },
  { code: 'LBRC',     label: '`',   hint: 'バッククォート (Shift+@)', sub: 'LBRC', search: '` grave backtick バッククォート' },
  { code: 'RBRC',     label: '{',   hint: '左波括弧 (Shift+[)', sub: 'RBRC',    search: '{ lbrc brace 波括弧 かっこ' },
  { code: 'PIPE',     label: '}',   hint: '右波括弧 (Shift+])', sub: 'PIPE',    search: '} rbrc brace 波括弧 かっこ' },
  { code: 'COLON',    label: '+',   hint: 'プラス (Shift+;)',  sub: 'COLON',    search: '+ plus プラス 足す' },
  { code: 'DQT',      label: '*',   hint: 'アスタリスク (Shift+:)', sub: 'DQT', search: '* astrk star アスタリスク かける' },
  { code: 'LT',       label: '<',   hint: '小なり (Shift+,)',  sub: 'LT',       search: '< lt less 小なり' },
  { code: 'GT',       label: '>',   hint: '大なり (Shift+.)',  sub: 'GT',       search: '> gt greater 大なり' },
  { code: 'QMARK',    label: '?',   hint: '疑問符 (Shift+/)',  sub: 'QMARK',    search: '? qmark question はてな 疑問符' },
  { code: 'LS(INT1)', label: '_',   hint: 'アンダースコア (Shift+ろ)', sub: 'LS(INT1)', search: '_ under underscore アンダースコア 下線' }
];

// English names for Japanese IME keys (tooltips when the UI language is English)
const IME_HINT_EN = {
  GRAVE: 'Hankaku/Zenkaku',
  INT5: 'Muhenkan (no conversion)',
  INT4: 'Henkan (conversion)',
  INT2: 'Katakana/Hiragana',
  LANG2: 'Eisu (alphanumeric)',
  LANG1: 'Kana',
  CAPS: 'Eisu / Caps Lock'
};

// English tooltips for the JIS symbol list (shown when the UI language is English)
const JIS_HINT_EN = {
  'MINUS': 'Hyphen',
  'EQUAL': 'Caret (JIS)',
  'INT3': 'Yen sign / ¥',
  'LBKT': 'At sign (JIS)',
  'RBKT': 'Left bracket (JIS)',
  'BSLH': 'Right bracket (JIS)',
  'SEMI': 'Semicolon',
  'SQT': 'Colon (JIS)',
  'COMMA': 'Comma / 、',
  'DOT': 'Period / 。',
  'FSLH': 'Slash / ・',
  'INT1': 'Ro / Backslash',
  'EXCL': 'Exclamation (Shift+1)',
  'AT': 'Double quote (Shift+2)',
  'HASH': 'Hash (Shift+3)',
  'DLLR': 'Dollar (Shift+4)',
  'PRCNT': 'Percent (Shift+5)',
  'CARET': 'Ampersand (Shift+6)',
  'AMPS': 'Single quote (Shift+7)',
  'ASTRK': 'Left paren (Shift+8)',
  'LPAR': 'Right paren (Shift+9)',
  'UNDER': 'Equal (Shift+-)',
  'PLUS': 'Tilde (Shift+^)',
  'LS(INT3)': 'Pipe (Shift+¥)',
  'LBRC': 'Backtick (Shift+@)',
  'RBRC': 'Left brace (Shift+[)',
  'PIPE': 'Right brace (Shift+])',
  'COLON': 'Plus (Shift+;)',
  'DQT': 'Asterisk (Shift+:)',
  'LT': 'Less than (Shift+,)',
  'GT': 'Greater than (Shift+.)',
  'QMARK': 'Question mark (Shift+/)',
  'LS(INT1)': 'Underscore (Shift+Ro)'
};

export const US_SYMBOLS = [
  { code: 'MINUS', label: '-',  hint: 'Hyphen',        sub: 'MINUS', search: '- minus' },
  { code: 'EQUAL', label: '=',  hint: 'Equal',         sub: 'EQUAL', search: '= equal' },
  { code: 'LBKT',  label: '[',  hint: 'Left Bracket',  sub: 'LBKT',  search: '[ lbkt' },
  { code: 'RBKT',  label: ']',  hint: 'Right Bracket', sub: 'RBKT',  search: '] rbkt' },
  { code: 'BSLH',  label: '\\', hint: 'Backslash',     sub: 'BSLH',  search: '\\ bslh' },
  { code: 'SEMI',  label: ';',  hint: 'Semicolon',     sub: 'SEMI',  search: '; semi' },
  { code: 'SQT',   label: "'",  hint: 'Single Quote',  sub: 'SQT',   search: "' sqt" },
  { code: 'GRAVE', label: '`',  hint: 'Grave',         sub: 'GRAVE', search: '` grave' },
  { code: 'COMMA', label: ',',  hint: 'Comma',         sub: 'COMMA', search: ', comma' },
  { code: 'DOT',   label: '.',  hint: 'Period',        sub: 'DOT',   search: '. dot' },
  { code: 'FSLH',  label: '/',  hint: 'Slash',         sub: 'FSLH',  search: '/ fslh' },
  { code: 'EXCL',  label: '!',  hint: 'Exclamation',   sub: 'EXCL',  search: '! excl' },
  { code: 'AT',    label: '@',  hint: 'At',            sub: 'AT',    search: '@ at' },
  { code: 'HASH',  label: '#',  hint: 'Hash',          sub: 'HASH',  search: '# hash' },
  { code: 'DLLR',  label: '$',  hint: 'Dollar',        sub: 'DLLR',  search: '$ dllr' },
  { code: 'PRCNT', label: '%',  hint: 'Percent',       sub: 'PRCNT', search: '% prcnt' },
  { code: 'CARET', label: '^',  hint: 'Caret',         sub: 'CARET', search: '^ caret' },
  { code: 'AMPS',  label: '&',  hint: 'Ampersand',     sub: 'AMPS',  search: '& amps' },
  { code: 'ASTRK', label: '*',  hint: 'Asterisk',      sub: 'ASTRK', search: '* astrk' },
  { code: 'LPAR',  label: '(',  hint: 'Left Paren',    sub: 'LPAR',  search: '( lpar' },
  { code: 'RPAR',  label: ')',  hint: 'Right Paren',   sub: 'RPAR',  search: ') rpar' },
  { code: 'UNDER', label: '_',  hint: 'Underscore',    sub: 'UNDER', search: '_ under' },
  { code: 'PLUS',  label: '+',  hint: 'Plus',          sub: 'PLUS',  search: '+ plus' },
  { code: 'LBRC',  label: '{',  hint: 'Left Brace',    sub: 'LBRC',  search: '{ lbrc' },
  { code: 'RBRC',  label: '}',  hint: 'Right Brace',   sub: 'RBRC',  search: '} rbrc' },
  { code: 'PIPE',  label: '|',  hint: 'Pipe',          sub: 'PIPE',  search: '| pipe' },
  { code: 'COLON', label: ':',  hint: 'Colon',         sub: 'COLON', search: ': colon' },
  { code: 'DQT',   label: '"',  hint: 'Double Quote',  sub: 'DQT',   search: '" dqt' },
  { code: 'TILDE', label: '~',  hint: 'Tilde',         sub: 'TILDE', search: '~ tilde' },
  { code: 'LT',    label: '<',  hint: 'Less Than',     sub: 'LT',    search: '< lt' },
  { code: 'GT',    label: '>',  hint: 'Greater Than',  sub: 'GT',    search: '> gt' },
  { code: 'QMARK', label: '?',  hint: 'Question',      sub: 'QMARK', search: '? qmark' }
];

export const KEYCODES = [
  // Alpha (A-Z)
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => ({
    code: ch,
    label: ch,
    category: 'alpha',
    browserKey: ch.toLowerCase()
  })),

  // Numbers (1-0) with JIS & US Shift labels
  { code: 'N1', label: '1', shiftLabel: '!', jisShiftLabel: '!', category: 'number', browserKey: '1' },
  { code: 'N2', label: '2', shiftLabel: '@', jisShiftLabel: '"', category: 'number', browserKey: '2' },
  { code: 'N3', label: '3', shiftLabel: '#', jisShiftLabel: '#', category: 'number', browserKey: '3' },
  { code: 'N4', label: '4', shiftLabel: '$', jisShiftLabel: '$', category: 'number', browserKey: '4' },
  { code: 'N5', label: '5', shiftLabel: '%', jisShiftLabel: '%', category: 'number', browserKey: '5' },
  { code: 'N6', label: '6', shiftLabel: '^', jisShiftLabel: '&', category: 'number', browserKey: '6' },
  { code: 'N7', label: '7', shiftLabel: '&', jisShiftLabel: "'", category: 'number', browserKey: '7' },
  { code: 'N8', label: '8', shiftLabel: '*', jisShiftLabel: '(', category: 'number', browserKey: '8' },
  { code: 'N9', label: '9', shiftLabel: '(', jisShiftLabel: ')', category: 'number', browserKey: '9' },
  { code: 'N0', label: '0', shiftLabel: ')', jisShiftLabel: '',  category: 'number', browserKey: '0' },

  // Symbols (base + shifted ZMK aliases with exact JIS labels)
  { code: 'MINUS',     label: '-',    jisLabel: '-',     category: 'symbol' },
  { code: 'EQUAL',     label: '=',    jisLabel: '^',     category: 'symbol' },
  { code: 'LBKT',      label: '[',    jisLabel: '@',     category: 'symbol' },
  { code: 'RBKT',      label: ']',    jisLabel: '[',     category: 'symbol' },
  { code: 'BSLH',      label: '\\',   jisLabel: ']',     category: 'symbol' },
  { code: 'NUHS',      label: '#',    jisLabel: ']',     category: 'symbol' },
  { code: 'SEMI',      label: ';',    jisLabel: ';',     category: 'symbol' },
  { code: 'SQT',       label: "'",    jisLabel: ':',     category: 'symbol' },
  { code: 'GRAVE',     label: '`',    jisLabel: '半/全', category: 'ime', search: '半角 全角 hankaku zenkaku grave' },
  { code: 'COMMA',     label: ',',    jisLabel: ',',     category: 'symbol' },
  { code: 'DOT',       label: '.',    jisLabel: '.',     category: 'symbol' },
  { code: 'FSLH',      label: '/',    jisLabel: '/',     category: 'symbol' },
  { code: 'EXCL',      label: '!',    jisLabel: '!',     category: 'symbol' },
  { code: 'AT',        label: '@',    jisLabel: '"',     category: 'symbol' },
  { code: 'HASH',      label: '#',    jisLabel: '#',     category: 'symbol' },
  { code: 'DLLR',      label: '$',    jisLabel: '$',     category: 'symbol' },
  { code: 'PRCNT',     label: '%',    jisLabel: '%',     category: 'symbol' },
  { code: 'CARET',     label: '^',    jisLabel: '&',     category: 'symbol' },
  { code: 'AMPS',      label: '&',    jisLabel: "'",     category: 'symbol' },
  { code: 'ASTRK',     label: '*',    jisLabel: '(',     category: 'symbol' },
  { code: 'LPAR',      label: '(',    jisLabel: ')',     category: 'symbol' },
  { code: 'RPAR',      label: ')',    jisLabel: 'S+0',   category: 'symbol' },
  { code: 'UNDER',     label: '_',    jisLabel: '=',     category: 'symbol' },
  { code: 'PLUS',      label: '+',    jisLabel: '~',     category: 'symbol' },
  { code: 'LBRC',      label: '{',    jisLabel: '`',     category: 'symbol' },
  { code: 'RBRC',      label: '}',    jisLabel: '{',     category: 'symbol' },
  { code: 'PIPE',      label: '|',    jisLabel: '}',     category: 'symbol' },
  { code: 'COLON',     label: ':',    jisLabel: '+',     category: 'symbol' },
  { code: 'DQT',       label: '"',    jisLabel: '*',     category: 'symbol' },
  { code: 'TILDE',     label: '~',    jisLabel: 'S+半全', category: 'symbol' },
  { code: 'LT',        label: '<',    jisLabel: '<',     category: 'symbol' },
  { code: 'GT',        label: '>',    jisLabel: '>',     category: 'symbol' },
  { code: 'QMARK',     label: '?',    jisLabel: '?',     category: 'symbol' },
  { code: 'INT1',      label: 'ろ/\\', jisLabel: '\\',   category: 'symbol', search: 'ろ バックスラッシュ int1' },
  { code: 'INT3',      label: '¥/|',  jisLabel: '¥',     category: 'symbol', search: '¥ 円 yen int3' },
  { code: 'LS(INT1)',  label: 'S+INT1', jisLabel: '_',   category: 'symbol', search: '_ アンダースコア underscore' },
  { code: 'LS(INT3)',  label: 'S+INT3', jisLabel: '|',   category: 'symbol', search: '| パイプ pipe' },

  // Japanese / IME Dedicated Category
  { code: 'INT5',  label: '無変換',    jisLabel: '無変換',    category: 'ime', browserCode: 'NonConvert', search: '無変換 muhenkan ime off int5' },
  { code: 'INT4',  label: '変換',      jisLabel: '変換',      category: 'ime', browserCode: 'Convert',    search: '変換 henkan ime on int4' },
  { code: 'INT2',  label: 'かな/ひら', jisLabel: 'かな/ひら', category: 'ime', browserCode: 'KanaMode',   search: 'カタカナ ひらがな かな kana int2' },
  { code: 'LANG2', label: '英数',      jisLabel: '英数',      category: 'ime', browserCode: 'Lang2',      search: '英数 eisu ime off mac lang2' },
  { code: 'LANG1', label: 'かな',      jisLabel: 'かな',      category: 'ime', browserCode: 'Lang1',      search: 'かな kana ime on mac lang1' },
  { code: 'CAPS',  label: 'Caps',      jisLabel: '英数/Caps', category: 'ime', browserCode: 'CapsLock',   search: 'caps 英数 capslock' },

  // Modifiers & Control
  { code: 'LCTRL',  label: 'Ctrl',  jisLabel: 'Ctrl',  category: 'modifier', browserCode: 'ControlLeft' },
  { code: 'LSHFT',  label: 'Shift', jisLabel: 'Shift', category: 'modifier', browserCode: 'ShiftLeft' },
  { code: 'LALT',   label: 'Alt',   jisLabel: 'Alt',   category: 'modifier', browserCode: 'AltLeft' },
  { code: 'LGUI',   label: 'GUI',   jisLabel: 'Win',   category: 'modifier', browserCode: 'MetaLeft', search: 'win cmd gui super' },
  { code: 'RCTRL',  label: 'RCtrl', jisLabel: 'RCtrl', category: 'modifier', browserCode: 'ControlRight' },
  { code: 'RSHFT',  label: 'RShft', jisLabel: 'RShft', category: 'modifier', browserCode: 'ShiftRight' },
  { code: 'RALT',   label: 'RAlt',  jisLabel: 'RAlt',  category: 'modifier', browserCode: 'AltRight' },
  { code: 'RGUI',   label: 'RGUI',  jisLabel: 'RWin',  category: 'modifier', browserCode: 'MetaRight', search: 'win cmd rgui' },
  { code: 'SPACE',  label: 'Space', jisLabel: 'Space', category: 'modifier', browserCode: 'Space', search: 'space スペース 空白' },
  { code: 'RET',    label: 'Enter', jisLabel: 'Enter', category: 'modifier', browserCode: 'Enter', search: 'enter return 改行' },
  { code: 'TAB',    label: 'Tab',   jisLabel: 'Tab',   category: 'modifier', browserCode: 'Tab' },
  { code: 'ESC',    label: 'Esc',   jisLabel: 'Esc',   category: 'modifier', browserCode: 'Escape' },
  { code: 'BSPC',   label: 'BkSp',  jisLabel: 'BkSp',  category: 'modifier', browserCode: 'Backspace', search: 'backspace バックスペース 削除' },
  { code: 'DEL',    label: 'Del',   jisLabel: 'Del',   category: 'modifier', browserCode: 'Delete', search: 'delete デリート 削除' },
  { code: 'K_APP',  label: 'Menu',  jisLabel: 'Menu',  category: 'modifier', browserCode: 'ContextMenu', search: 'menu app アプリケーション 右クリック' },

  // Navigation
  { code: 'LEFT',   label: '←',     category: 'nav', browserCode: 'ArrowLeft', search: 'left 左 矢印' },
  { code: 'DOWN',   label: '↓',     category: 'nav', browserCode: 'ArrowDown', search: 'down 下 矢印' },
  { code: 'UP',     label: '↑',     category: 'nav', browserCode: 'ArrowUp',   search: 'up 上 矢印' },
  { code: 'RIGHT',  label: '→',     category: 'nav', browserCode: 'ArrowRight', search: 'right 右 矢印' },
  { code: 'HOME',   label: 'Home',  category: 'nav', browserCode: 'Home' },
  { code: 'END',    label: 'End',   category: 'nav', browserCode: 'End' },
  { code: 'PG_UP',  label: 'PgUp',  category: 'nav', browserCode: 'PageUp' },
  { code: 'PG_DN',  label: 'PgDn',  category: 'nav', browserCode: 'PageDown' },
  { code: 'INS',    label: 'Ins',   category: 'nav', browserCode: 'Insert' },
  { code: 'PSCRN',  label: 'PrtSc', category: 'nav', browserCode: 'PrintScreen', search: 'prtsc screenshot スクリーンショット' },

  // Function Keys
  ...Array.from({ length: 12 }, (_, idx) => ({
    code: `F${idx + 1}`,
    label: `F${idx + 1}`,
    category: 'function',
    browserCode: `F${idx + 1}`
  })),

  // Media
  { code: 'C_VOL_UP', label: 'Vol+',   category: 'media', search: '音量 大 volume up' },
  { code: 'C_VOL_DN', label: 'Vol-',   category: 'media', search: '音量 小 volume down' },
  { code: 'C_MUTE',   label: 'Mute',   category: 'media', search: 'ミュート 消音 mute' },
  { code: 'C_PP',     label: 'Play',   category: 'media', search: '再生 一時停止 play pause' },
  { code: 'C_NEXT',   label: 'Next',   category: 'media', search: '次へ next' },
  { code: 'C_PREV',   label: 'Prev',   category: 'media', search: '前へ prev' },
  { code: 'C_BRI_UP', label: 'Bri+',   category: 'media', search: '明るさ 輝度 brightness up' },
  { code: 'C_BRI_DN', label: 'Bri-',   category: 'media', search: '明るさ 輝度 brightness down' },

  // Numpad (テンキー)
  ...'1234567890'.split('').map((d) => ({
    code: `KP_N${d}`,
    label: `KP${d}`,
    category: 'number',
    search: `テンキー numpad kp ${d}`
  })),
  { code: 'KP_DOT',      label: 'KP.', category: 'number', search: 'テンキー ピリオド kp dot' },
  { code: 'KP_PLUS',     label: 'KP+', category: 'number', search: 'テンキー プラス kp plus' },
  { code: 'KP_MINUS',    label: 'KP-', category: 'number', search: 'テンキー マイナス kp minus' },
  { code: 'KP_ASTERISK', label: 'KP*', category: 'number', search: 'テンキー アスタリスク kp multiply' },
  { code: 'KP_SLASH',    label: 'KP/', category: 'number', search: 'テンキー スラッシュ kp divide' },
  { code: 'KP_ENTER',    label: 'KPEnt', category: 'number', search: 'テンキー エンター kp enter' }
];

export const ZMK_ALIASES = {
  ENTER: 'RET',
  RETURN: 'RET',
  ESCAPE: 'ESC',
  BACKSPACE: 'BSPC',
  DELETE: 'DEL',
  LEFT_CONTROL: 'LCTRL',
  LCTL: 'LCTRL',
  RIGHT_CONTROL: 'RCTRL',
  RCTL: 'RCTRL',
  LEFT_SHIFT: 'LSHFT',
  LSFT: 'LSHFT',
  RIGHT_SHIFT: 'RSHFT',
  RSFT: 'RSHFT',
  LEFT_ALT: 'LALT',
  RIGHT_ALT: 'RALT',
  LEFT_GUI: 'LGUI',
  LEFT_WIN: 'LGUI',
  LWIN: 'LGUI',
  LCMD: 'LGUI',
  RIGHT_GUI: 'RGUI',
  RIGHT_WIN: 'RGUI',
  RWIN: 'RGUI',
  RCMD: 'RGUI',
  SLASH: 'FSLH',
  BACKSLASH: 'BSLH',
  NON_US_HASH: 'NUHS',
  SEMICOLON: 'SEMI',
  SINGLE_QUOTE: 'SQT',
  APOSTROPHE: 'SQT',
  LEFT_BRACKET: 'LBKT',
  RIGHT_BRACKET: 'RBKT',
  PERIOD: 'DOT',
  PAGE_UP: 'PG_UP',
  PAGE_DOWN: 'PG_DN',
  UP_ARROW: 'UP',
  DOWN_ARROW: 'DOWN',
  LEFT_ARROW: 'LEFT',
  RIGHT_ARROW: 'RIGHT',
  NUMBER_1: 'N1',
  NUMBER_2: 'N2',
  NUMBER_3: 'N3',
  NUMBER_4: 'N4',
  NUMBER_5: 'N5',
  NUMBER_6: 'N6',
  NUMBER_7: 'N7',
  NUMBER_8: 'N8',
  NUMBER_9: 'N9',
  NUMBER_0: 'N0',
  KP_NUMBER_1: 'KP_N1',
  KP_NUMBER_2: 'KP_N2',
  KP_NUMBER_3: 'KP_N3',
  KP_NUMBER_4: 'KP_N4',
  KP_NUMBER_5: 'KP_N5',
  KP_NUMBER_6: 'KP_N6',
  KP_NUMBER_7: 'KP_N7',
  KP_NUMBER_8: 'KP_N8',
  KP_NUMBER_9: 'KP_N9',
  KP_NUMBER_0: 'KP_N0',
  ASTERISK: 'ASTRK',
  EXCLAMATION: 'EXCL',
  AT_SIGN: 'AT',
  DOLLAR: 'DLLR',
  PERCENT: 'PRCNT',
  AMPERSAND: 'AMPS',
  LEFT_PARENTHESIS: 'LPAR',
  RIGHT_PARENTHESIS: 'RPAR',
  LEFT_BRACE: 'LBRC',
  RIGHT_BRACE: 'RBRC',
  INTERNATIONAL_1: 'INT1',
  INTERNATIONAL_2: 'INT2',
  INTERNATIONAL_3: 'INT3',
  INTERNATIONAL_4: 'INT4',
  INTERNATIONAL_5: 'INT5',
  LANGUAGE_1: 'LANG1',
  LANGUAGE_2: 'LANG2',
  K_APPLICATION: 'K_APP',
  LCLK: 'MB1',
  RCLK: 'MB2',
  MCLK: 'MB3'
};

export const MOUSE_BUTTONS = [
  { code: 'MB1', label: '左クリック', short: 'LClk' },
  { code: 'MB2', label: '右クリック', short: 'RClk' },
  { code: 'MB3', label: '中クリック', short: 'MClk' },
  { code: 'MB4', label: '戻る (MB4)', short: 'Back' },
  { code: 'MB5', label: '進む (MB5)', short: 'Fwd' }
];

export const MOUSE_SCROLLS = [
  { code: 'SCRL_UP',    label: 'スクロール上', short: 'Scr↑' },
  { code: 'SCRL_DOWN',  label: 'スクロール下', short: 'Scr↓' },
  { code: 'SCRL_LEFT',  label: 'スクロール左', short: 'Scr←' },
  { code: 'SCRL_RIGHT', label: 'スクロール右', short: 'Scr→' }
];

export const BT_ACTIONS = [
  { code: 'BT_SEL 0', label: 'BT 0', short: 'BT0' },
  { code: 'BT_SEL 1', label: 'BT 1', short: 'BT1' },
  { code: 'BT_SEL 2', label: 'BT 2', short: 'BT2' },
  { code: 'BT_SEL 3', label: 'BT 3', short: 'BT3' },
  { code: 'BT_SEL 4', label: 'BT 4', short: 'BT4' },
  { code: 'BT_CLR',   label: 'BT Clear', short: 'BTClr' },
  { code: 'BT_NXT',   label: 'BT Next',  short: 'BTNxt' },
  { code: 'BT_PRV',   label: 'BT Prev',  short: 'BTPrv' }
];

export const OUT_ACTIONS = [
  { code: 'OUT_TOG', label: 'USB/BLE切替', short: 'OutTog' },
  { code: 'OUT_USB', label: 'USB優先',     short: 'USB' },
  { code: 'OUT_BLE', label: 'BLE優先',     short: 'BLE' }
];

const KEYCODE_MAP = new Map(KEYCODES.map((k) => [k.code, k]));

// Direct JIS Shift+Key shorthand lookup (e.g. LS(MINUS) -> '=', LS(N2) -> '"')
const JIS_SHIFTED_KEY_LABELS = {
  N1: '!', N2: '"', N3: '#', N4: '$', N5: '%',
  N6: '&', N7: "'", N8: '(', N9: ')',
  MINUS: '=', EQUAL: '~', INT3: '|', LBKT: '`', RBKT: '{',
  BSLH: '}', NUHS: '}', SEMI: '+', SQT: '*',
  COMMA: '<', DOT: '>', FSLH: '?', INT1: '_'
};

export function normalizeKeycode(code) {
  if (!code) return '';
  const trimmed = code.trim();
  return ZMK_ALIASES[trimmed] || trimmed;
}

// "LC(LS(R))" -> { mods: ['LC', 'LS'], base: 'R' }
export function splitModWrappers(key) {
  const mods = [];
  let base = String(key || '').trim();
  let m;
  while ((m = /^([LR][CSAG])\((.+)\)$/.exec(base))) {
    if (!mods.includes(m[1])) mods.push(m[1]);
    base = m[2].trim();
  }
  return { mods, base };
}

/**
 * Checks whether a picker button matches the active binding keycode.
 * Unwraps any combination of LC/LS/LA/LG/RC/RS/RA/RG so the base key stays
 * highlighted when toggling Ctrl/Shift/Alt/Win, while preferring explicit
 * shifted items (e.g. JIS `LS(INT3)` "|" over `INT3` "¥") when present.
 */
export function isPickerKeycodeActive(bindingKey, itemCode, items = []) {
  const curKey = String(bindingKey || '').trim();
  if (!curKey || !itemCode) return false;
  if (curKey === itemCode) return true;

  const { mods, base } = splitModWrappers(curKey);
  const normBase = normalizeKeycode(base);
  const hasShift = mods.includes('LS') || mods.includes('RS');

  if (hasShift) {
    const shiftedCode = `LS(${normBase})`;
    if (items.some((it) => it.code === shiftedCode)) {
      return itemCode === shiftedCode;
    }
  }

  return normalizeKeycode(itemCode) === normBase;
}

export function getKeyLabel(rawCode, osLayout = 'jis') {
  if (!rawCode) return '';
  const trimmed = rawCode.trim();

  // Check exact entry first (handles LS(INT1) -> '_' and LS(INT3) -> '|' cleanly!)
  const directNormalized = normalizeKeycode(trimmed);
  const directEntry = KEYCODE_MAP.get(directNormalized);
  if (directEntry) {
    if (osLayout === 'jis' && directEntry.jisLabel) return directEntry.jisLabel;
    return directEntry.label;
  }

  const modMatch = /^(LC|LS|LA|LG|RC|RS|RA|RG)\((.+)\)$/.exec(trimmed);
  if (modMatch) {
    const innerNorm = normalizeKeycode(modMatch[2]);
    if (osLayout === 'jis' && (modMatch[1] === 'LS' || modMatch[1] === 'RS') && JIS_SHIFTED_KEY_LABELS[innerNorm]) {
      return JIS_SHIFTED_KEY_LABELS[innerNorm];
    }
    const prefixMap = { LC: 'C+', LS: 'S+', LA: 'A+', LG: 'W+', RC: 'RC+', RS: 'RS+', RA: 'RA+', RG: 'RW+' };
    return `${prefixMap[modMatch[1]]}${getKeyLabel(modMatch[2], osLayout)}`;
  }

  const mb = MOUSE_BUTTONS.find((m) => m.code === directNormalized);
  if (mb) return mb.short;
  const sc = MOUSE_SCROLLS.find((m) => m.code === directNormalized);
  if (sc) return sc.short;
  return directNormalized;
}

/**
 * Returns layout-aware picker items for symbol/number/ime/etc. categories.
 */
export function getPickerKeycodes(category, osLayout = 'jis') {
  if (category === 'symbol') {
    const list = osLayout === 'jis' ? JIS_SYMBOLS : US_SYMBOLS;
    return list.map((item) => ({
      code: item.code,
      main: item.label,
      sub: item.sub || item.code,
      hint: (osLayout === 'jis' ? L(item.hint, JIS_HINT_EN[item.code] || item.hint) : item.hint) || item.code,
      search: `${item.code} ${item.label} ${item.search || ''}`
    }));
  }

  if (category === 'number') {
    return KEYCODES.filter((k) => k.category === 'number').map((kc) => {
      const sh = osLayout === 'jis' ? kc.jisShiftLabel : kc.shiftLabel;
      return {
        code: kc.code,
        main: kc.label,
        sub: sh ? `Shift: ${sh}` : kc.code,
        hint: sh ? `${kc.label} (Shift: ${sh}) / ${kc.code}` : `${kc.label} / ${kc.code}`,
        search: `${kc.code} ${kc.label} ${sh || ''}`
      };
    });
  }

  return KEYCODES.filter((k) => k.category === category).map((kc) => {
    const disp = getKeyLabel(kc.code, osLayout);
    return {
      code: kc.code,
      main: disp,
      sub: kc.code,
      hint: IME_HINT_EN[kc.code] ? L(`${disp} (${kc.code})`, `${IME_HINT_EN[kc.code]}: ${disp} (${kc.code})`) : `${disp} (${kc.code})`,
      search: `${kc.code} ${disp} ${kc.search || ''}`
    };
  });
}

export function searchPickerKeycodes(query, osLayout = 'jis') {
  const q = (query || '').trim().toLowerCase();
  if (!q) return [];
  const seen = new Set();
  const results = [];
  const cats = ['alpha', 'number', 'symbol', 'ime', 'modifier', 'nav', 'function', 'media'];
  for (const c of cats) {
    for (const item of getPickerKeycodes(c, osLayout)) {
      if (seen.has(item.code)) continue;
      if (item.search.toLowerCase().includes(q)) {
        seen.add(item.code);
        results.push(item);
      }
    }
  }
  return results;
}

/**
 * Binding object shapes:
 *   { type: 'kp', key: 'Q' }
 *   { type: 'lt', layer: 1, key: 'SPACE' }
 *   { type: 'mt', mod: 'LGUI', key: 'A' }
 *   { type: 'mo', layer: 1 }
 *   { type: 'to', layer: 0 }
 *   { type: 'tog', layer: 2 }
 *   { type: 'sl', layer: 1 }
 *   { type: 'mkp', button: 'MB1' }
 *   { type: 'msc', direction: 'SCRL_UP' }
 *   { type: 'bt', action: 'BT_SEL 0' }
 *   { type: 'out', action: 'OUT_TOG' }
 *   { type: 'macro', name: 'my_macro' }
 *   { type: 'trans' }
 *   { type: 'none' }
 *   { type: 'bootloader' }
 *   { type: 'sys_reset' }
 *   { type: 'studio_unlock' }
 *   { type: 'device', behaviorId, displayName, param1, param2 }
 *   { type: 'raw', raw: '&some_custom arg' }
 */
export function formatBindingZmk(binding) {
  if (!binding) return '&trans';
  switch (binding.type) {
    case 'kp': return `&kp ${binding.key || 'NONE'}`;
    case 'lt': return `&lt ${binding.layer ?? 1} ${binding.key || 'SPACE'}`;
    case 'mt': return `&mt ${binding.mod || 'LCTRL'} ${binding.key || 'A'}`;
    case 'mo': return `&mo ${binding.layer ?? 1}`;
    case 'to': return `&to ${binding.layer ?? 0}`;
    case 'tog': return `&tog ${binding.layer ?? 1}`;
    case 'sl': return `&sl ${binding.layer ?? 1}`;
    case 'mkp': return `&mkp ${binding.button || 'MB1'}`;
    case 'msc': return `&msc ${binding.direction || 'SCRL_UP'}`;
    case 'bt': return `&bt ${binding.action || 'BT_SEL 0'}`;
    case 'out': return `&out ${binding.action || 'OUT_TOG'}`;
    case 'macro': {
      if (binding.slot !== undefined && binding.slot !== null) {
        return `&rt_macro ${Number(binding.slot) || 0}`;
      }
      const rtMatch = /^rt_macro[_\s]+(\d+)$/i.exec(binding.name || '');
      if (rtMatch) return `&rt_macro ${rtMatch[1]}`;
      return `&${binding.name || 'macro_0'}`;
    }
    case 'trans': return '&trans';
    case 'none': return '&none';
    case 'bootloader': return '&bootloader';
    case 'sys_reset': return '&sys_reset';
    case 'studio_unlock': return '&studio_unlock';
    case 'ball_mode_l': return '&ball_mode_L';
    case 'ball_mode_r': return '&ball_mode_R';
    case 'ball_gest_l': return '&ball_gest_L';
    case 'ball_gest_r': return '&ball_gest_R';
    case 'ht_gest': return `&ht_gest ${binding.ball === 1 ? 1 : 0} ${binding.key || 'SPACE'}`;
    case 'ht_bmode': return `&ht_bmode ${binding.ball === 1 ? 1 : 0} ${binding.key || 'SPACE'}`;
    case 'device': {
      const slug = (binding.displayName || `beh_${binding.behaviorId}`).toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const p1 = binding.param1 ? ` ${binding.param1}` : '';
      const p2 = binding.param2 ? ` ${binding.param2}` : '';
      return `&${slug}${p1}${p2}`;
    }
    case 'raw': return binding.raw || '&trans';
    default: return '&trans';
  }
}

export function getBindingDisplay(binding, layers = [], osLayout = 'jis') {
  if (!binding) return { tap: '▽', hold: '', badge: 'trans' };
  const layerName = (idx) => {
    const l = layers[idx];
    return l ? l.short || l.name || `L${idx}` : `L${idx}`;
  };
  switch (binding.type) {
    case 'kp':
      return { tap: getKeyLabel(binding.key, osLayout), hold: '', badge: 'kp' };
    case 'lt':
      return { tap: getKeyLabel(binding.key, osLayout), hold: layerName(binding.layer), badge: 'lt' };
    case 'mt': {
      const mod = MODIFIER_OPTIONS.find((m) => m.code === normalizeKeycode(binding.mod));
      return { tap: getKeyLabel(binding.key, osLayout), hold: mod ? mod.short : binding.mod, badge: 'mt' };
    }
    case 'mo':
      return { tap: layerName(binding.layer), hold: 'MO', badge: 'layer' };
    case 'to':
      return { tap: layerName(binding.layer), hold: 'TO', badge: 'layer' };
    case 'tog':
      return { tap: layerName(binding.layer), hold: 'TOG', badge: 'layer' };
    case 'sl':
      return { tap: layerName(binding.layer), hold: 'SL', badge: 'layer' };
    case 'mkp': {
      const mb = MOUSE_BUTTONS.find((m) => m.code === normalizeKeycode(binding.button));
      return { tap: mb ? mb.short : binding.button, hold: 'MOUSE', badge: 'mouse' };
    }
    case 'msc': {
      const sc = MOUSE_SCROLLS.find((m) => m.code === binding.direction);
      return { tap: sc ? sc.short : binding.direction, hold: 'SCROLL', badge: 'mouse' };
    }
    case 'bt': {
      const bt = BT_ACTIONS.find((b) => b.code === binding.action);
      return { tap: bt ? bt.short : binding.action, hold: 'BT', badge: 'system' };
    }
    case 'out': {
      const out = OUT_ACTIONS.find((o) => o.code === binding.action);
      return { tap: out ? out.short : binding.action, hold: 'OUT', badge: 'system' };
    }
    case 'macro': {
      if (binding.slot !== undefined && binding.slot !== null) {
        return { tap: binding.label || binding.name || `M#${binding.slot}`, hold: `SLOT ${binding.slot}`, badge: 'macro' };
      }
      const rtMatch = /^rt_macro[_\s]+(\d+)$/i.exec(binding.name || '');
      if (rtMatch) {
        return { tap: `Macro ${rtMatch[1]}`, hold: `SLOT ${rtMatch[1]}`, badge: 'macro' };
      }
      return { tap: binding.name || 'Macro', hold: 'MACRO', badge: 'macro' };
    }
    case 'trans':
      return { tap: '', hold: '', badge: 'trans' };
    case 'none':
      return { tap: '✕', hold: '', badge: 'none' };
    case 'bootloader':
      return { tap: 'BOOT', hold: 'SYS', badge: 'system' };
    case 'sys_reset':
      return { tap: 'RESET', hold: 'SYS', badge: 'system' };
    case 'studio_unlock':
      return { tap: 'UNLOCK', hold: 'STUDIO', badge: 'system' };
    case 'ball_mode_l':
      return { tap: L('Lスクロール', 'L Scroll'), hold: 'SCRL', badge: 'mouse' };
    case 'ball_mode_r':
      return { tap: L('Rスクロール', 'R Scroll'), hold: 'SCRL', badge: 'mouse' };
    case 'ball_gest_l':
      return { tap: L('Lジェス', 'L Gest'), hold: 'GEST', badge: 'mouse' };
    case 'ball_gest_r':
      return { tap: L('Rジェス', 'R Gest'), hold: 'GEST', badge: 'mouse' };
    case 'ht_gest':
      return {
        tap: getKeyLabel(binding.key, osLayout),
        hold: binding.ball === 1 ? L('Rジェス', 'R Gest') : L('Lジェス', 'L Gest'),
        badge: 'lt'
      };
    case 'ht_bmode':
      return {
        tap: getKeyLabel(binding.key, osLayout),
        hold: binding.ball === 1 ? L('Rスクロ', 'R Scrl') : L('Lスクロ', 'L Scrl'),
        badge: 'lt'
      };
    case 'device':
      return { tap: binding.displayName || `Beh#${binding.behaviorId}`, hold: 'FW', badge: 'macro' };
    case 'raw':
      return { tap: (binding.raw || '').replace(/^&/, ''), hold: 'RAW', badge: 'raw' };
    default:
      return { tap: '?', hold: '', badge: 'trans' };
  }
}

export function eventToZmkKeycode(e) {
  if (!e) return null;
  if (e.code) {
    const codeMap = {
      Minus: 'MINUS',
      Equal: 'EQUAL',
      BracketLeft: 'LBKT',
      BracketRight: 'RBKT',
      Backslash: 'BSLH',
      Semicolon: 'SEMI',
      Quote: 'SQT',
      Backquote: 'GRAVE',
      Comma: 'COMMA',
      Period: 'DOT',
      Slash: 'FSLH',
      IntlRo: 'INT1',
      IntlYen: 'INT3',
      Convert: 'INT4',
      NonConvert: 'INT5',
      KanaMode: 'INT2',
      Lang1: 'LANG1',
      Lang2: 'LANG2',
      ContextMenu: 'K_APP'
    };
    if (codeMap[e.code]) return codeMap[e.code];
    const byCode = KEYCODES.find((k) => k.browserCode === e.code);
    if (byCode) return byCode.code;
    if (/^Key([A-Z])$/.test(e.code)) return e.code.slice(3);
    if (/^Digit([0-9])$/.test(e.code)) return `N${e.code.slice(5)}`;
  }
  const mapByKey = {
    '-': 'MINUS', '=': 'EQUAL', '[': 'LBKT', ']': 'RBKT', '\\': 'BSLH',
    ';': 'SEMI', "'": 'SQT', '`': 'GRAVE', ',': 'COMMA', '.': 'DOT', '/': 'FSLH',
    '¥': 'INT3'
  };
  if (e.key && mapByKey[e.key]) return mapByKey[e.key];
  return null;
}

const JIS_CHAR_TO_KEYCODE = {
  ' ': 'SPACE', '\t': 'TAB', '\n': 'RET',
  '-': 'MINUS', '^': 'EQUAL', '¥': 'INT3', '\\': 'INT1',
  '@': 'LBKT', '[': 'RBKT', ']': 'BSLH', ';': 'SEMI', ':': 'SQT',
  ',': 'COMMA', '.': 'DOT', '/': 'FSLH',
  '!': 'EXCL', '"': 'AT', '#': 'HASH', '$': 'DLLR', '%': 'PRCNT',
  '&': 'CARET', "'": 'AMPS', '(': 'ASTRK', ')': 'LPAR',
  '=': 'UNDER', '~': 'PLUS', '|': 'LS(INT3)',
  '`': 'LBRC', '{': 'RBRC', '}': 'PIPE', '+': 'COLON', '*': 'DQT',
  '<': 'LT', '>': 'GT', '?': 'QMARK', '_': 'LS(INT1)'
};

const US_CHAR_TO_KEYCODE = {
  ' ': 'SPACE', '\t': 'TAB', '\n': 'RET',
  '-': 'MINUS', '=': 'EQUAL', '[': 'LBKT', ']': 'RBKT', '\\': 'BSLH',
  ';': 'SEMI', "'": 'SQT', '`': 'GRAVE', ',': 'COMMA', '.': 'DOT', '/': 'FSLH',
  '!': 'EXCL', '@': 'AT', '#': 'HASH', '$': 'DLLR', '%': 'PRCNT',
  '^': 'CARET', '&': 'AMPS', '*': 'ASTRK', '(': 'LPAR', ')': 'RPAR',
  '_': 'UNDER', '+': 'PLUS', '{': 'LBRC', '}': 'RBRC', '|': 'PIPE',
  ':': 'COLON', '"': 'DQT', '~': 'TILDE', '<': 'LT', '>': 'GT', '?': 'QMARK'
};

export function textToMacroSteps(text, osLayout = 'jis') {
  const symMap = osLayout === 'us' ? US_CHAR_TO_KEYCODE : JIS_CHAR_TO_KEYCODE;
  const normalized = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const steps = [];
  const skipped = [];
  for (const ch of normalized) {
    if (ch >= 'a' && ch <= 'z') {
      steps.push({ action: 'tap', key: ch.toUpperCase() });
    } else if (ch >= 'A' && ch <= 'Z') {
      steps.push({ action: 'tap', key: `LS(${ch})` });
    } else if (ch >= '0' && ch <= '9') {
      steps.push({ action: 'tap', key: `N${ch}` });
    } else if (symMap[ch]) {
      steps.push({ action: 'tap', key: symMap[ch] });
    } else {
      skipped.push(ch);
    }
  }
  return { steps, skipped };
}
