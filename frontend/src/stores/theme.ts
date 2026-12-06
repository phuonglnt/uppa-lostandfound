import { ref, watchEffect } from 'vue'

type Theme = 'light' | 'dark'
const KEY = 'uppa_lf_theme'

// Starts from whatever the visitor chose last; falls back to the setting
// their operating system already expresses. Guessing against that preference
// is how a site ends up blinding someone at night.
function initial(): Theme {
  const stored = localStorage.getItem(KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

export const theme = ref<Theme>(initial())

// data-theme on <html> is what base.css keys off. Setting it explicitly also
// overrides the prefers-color-scheme media query, which is the whole point of
// offering a switch.
watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
  localStorage.setItem(KEY, theme.value)
})

export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
}
