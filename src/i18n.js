/**
 * Minimal UI language switch shared by all modules.
 * L('日本語', 'English') returns the string for the current UI language.
 */
let currentLang = 'ja';

export function setLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'ja';
}

export function getLang() {
  return currentLang;
}

export function L(ja, en) {
  return currentLang === 'en' ? en : ja;
}
