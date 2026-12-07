<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink, RouterView } from 'vue-router'
import UserMenu from '@/components/UserMenu.vue'
import { useAuthStore } from '@/stores/auth'
import { theme, toggleTheme } from '@/stores/theme'

const auth = useAuthStore()
// t() looks a key up in the active language's dictionary.
const { t } = useI18n()
</script>

<template>
  <header class="site-header">
    <RouterLink to="/" class="site-title">{{ t('app.title') }}</RouterLink>

    <!-- Only the catalogue stays in the bar. Everything that belongs to one
         person moved into the account menu, which keeps the header on a
         single line on a laptop and on a phone alike. -->
    <nav class="site-nav">
      <RouterLink to="/">{{ t('app.items') }}</RouterLink>
      <!-- Moderation stays in the bar rather than inside the account menu.
           It is a place of work, not a personal setting, and burying it
           behind a dropdown made administrators hunt for it. -->
      <RouterLink v-if="auth.isAdmin" to="/admin">{{ t('menu.review') }}</RouterLink>
    </nav>

    <UserMenu v-if="auth.isAuthenticated" />

    <div v-else class="site-nav">
      <button type="button" class="secondary" @click="toggleTheme">
        {{ theme === 'dark' ? '☀' : '☾' }}
      </button>
      <RouterLink to="/login">{{ t('app.signIn') }}</RouterLink>
      <RouterLink to="/register">{{ t('app.register') }}</RouterLink>
    </div>
  </header>

  <main>
    <!-- restore() is still in flight on the very first paint. Without this
         the guarded screens would flash their signed-out state for a moment
         before the session comes back. -->
    <p v-if="auth.restoring" class="loading" role="status">{{ t('app.restoring') }}</p>
    <RouterView v-else />
  </main>
</template>
