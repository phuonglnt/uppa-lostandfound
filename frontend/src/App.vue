<script setup lang="ts">
import { RouterLink, RouterView, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

function signOut() {
  auth.logout()
  void router.push({ name: 'login' })
}
</script>

<template>
  <header class="site-header">
    <RouterLink to="/" class="site-title">UPPA Lost &amp; Found</RouterLink>

    <nav class="site-nav">
      <RouterLink to="/">Items</RouterLink>
      <!-- Hidden rather than disabled while signed out: a link that cannot
           lead anywhere is noise, and the router guard would bounce it. -->
      <RouterLink v-if="auth.isAuthenticated" to="/my-claims">My claims</RouterLink>
      <RouterLink v-if="auth.isAdmin" to="/admin">Review</RouterLink>
    </nav>

    <div v-if="auth.isAuthenticated" class="site-user">
      <span>{{ auth.user?.email }}</span>
      <button type="button" class="secondary" @click="signOut">Sign out</button>
    </div>
    <div v-else class="site-nav">
      <RouterLink to="/login">Sign in</RouterLink>
      <RouterLink to="/register">Create an account</RouterLink>
    </div>
  </header>

  <main>
    <!-- restore() is still in flight on the very first paint. Without this
         the guarded screens would flash their signed-out state for a moment
         before the session comes back. -->
    <p v-if="auth.restoring" class="loading" role="status">Restoring your session…</p>
    <RouterView v-else />
  </main>
</template>
