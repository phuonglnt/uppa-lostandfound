<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { theme, toggleTheme } from '@/stores/theme'
import { LOCALES, setLocale, type Locale } from '@/i18n'

const auth = useAuthStore()
const { t, locale } = useI18n()
const router = useRouter()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

// Two letters from the address: a readable stand-in for a photo nobody
// uploaded, and it never fails to render the way a missing image would.
const initials = computed(() =>
  (auth.user?.email ?? '?').slice(0, 2).toUpperCase(),
)

function chooseLocale(value: Locale) {
  setLocale(value)
}

function close() {
  open.value = false
}

function signOut() {
  close()
  auth.logout()
  void router.push({ name: 'login' })
}

// A menu that only closes by clicking its own button is a trap: people click
// elsewhere and expect it to go away. Escape does the same, which is what a
// keyboard user reaches for.
function onDocumentClick(event: MouseEvent) {
  if (root.value && !root.value.contains(event.target as Node)) {
    close()
  }
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="root" class="user-menu">
    <button
      type="button"
      class="avatar"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-label="t('menu.account', { email: auth.user?.email })"
      @click="open = !open"
    >
      {{ initials }}
    </button>

    <div v-if="open" class="menu" role="menu">
      <p class="menu-email">{{ auth.user?.email }}</p>

      <RouterLink to="/declare" role="menuitem" @click="close">
        {{ t('menu.declare') }}
      </RouterLink>
      <RouterLink to="/my-items" role="menuitem" @click="close">
        {{ t('menu.myItems') }}
      </RouterLink>
      <RouterLink to="/my-claims" role="menuitem" @click="close">
        {{ t('menu.myClaims') }}
      </RouterLink>

      <hr />

      <!-- The language switch lives here rather than in the bar: it is a
           personal preference, like the theme, not a destination. -->
      <button
        v-for="(label, code) in LOCALES"
        :key="code"
        type="button"
        role="menuitem"
        :class="locale === code ? 'menu-current' : ''"
        @click="chooseLocale(code as Locale)"
      >
        {{ label }}
      </button>

      <hr />

      <button type="button" role="menuitem" @click="toggleTheme">
        {{ theme === 'dark' ? t('menu.lightTheme') : t('menu.darkTheme') }}
      </button>
      <button type="button" role="menuitem" class="menu-danger" @click="signOut">
        {{ t('menu.signOut') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.user-menu {
  position: relative;
}

.avatar {
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 20;
  min-width: 13rem;
  padding: 0.4rem;
  background: var(--color-background);
  border: 1px solid var(--color-border-hover);
  border-radius: var(--radius);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.menu-email {
  margin: 0.2rem 0.6rem 0.5rem;
  font-size: 0.78rem;
  opacity: 0.65;
  word-break: break-all;
}

/* Links and buttons are styled together so a keyboard user cannot tell which
   row is which: they all behave like menu items. */
.menu :is(a, button) {
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.45rem 0.6rem;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}

.menu :is(a, button):hover,
.menu :is(a, button):focus-visible {
  background: var(--color-background-mute);
}

.menu a.router-link-active {
  color: var(--brand);
  font-weight: 600;
}

.menu-current {
  font-weight: 600;
  color: var(--brand) !important;
}

.menu-danger {
  color: var(--danger) !important;
}

.menu hr {
  margin: 0.35rem 0.3rem;
  border: 0;
  border-top: 1px solid var(--color-border);
}
</style>
