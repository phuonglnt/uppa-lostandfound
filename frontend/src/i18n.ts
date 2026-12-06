import { createI18n } from 'vue-i18n'
import en from './locales/en.json'
import fr from './locales/fr.json'

const KEY = 'uppa_lf_locale'

export const LOCALES = { en: 'English', fr: 'Français' } as const
export type Locale = keyof typeof LOCALES

// Remembered, then guessed from the browser, then English. A French student
// should not have to pick the language on every visit.
function initial(): Locale {
  const stored = localStorage.getItem(KEY)
  if (stored === 'en' || stored === 'fr') return stored
  return navigator.language.startsWith('fr') ? 'fr' : 'en'
}

export const i18n = createI18n({
  // The Composition API mode. legacy: true would inject $t into every
  // component instead, which does not type-check.
  legacy: false,
  locale: initial(),
  // Shown when a key is missing from the active language, instead of
  // printing the raw key at the visitor.
  fallbackLocale: 'en',
  messages: { en, fr },
})

export function setLocale(locale: Locale) {
  i18n.global.locale.value = locale
  localStorage.setItem(KEY, locale)
  // Assistive technology and the browser's own spell checker read this.
  document.documentElement.lang = locale
}

document.documentElement.lang = i18n.global.locale.value
