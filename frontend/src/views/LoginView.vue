<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const email = ref('')
const password = ref('')
const error = ref('')
const submitting = ref(false)

async function submit() {
  error.value = ''
  submitting.value = true
  try {
    await auth.login(email.value, password.value)

    // The guard records where the visitor was heading before it sent them
    // here, so signing in lands on that screen rather than always on the
    // home page.
    const target = typeof route.query.redirect === 'string' ? route.query.redirect : null
    await router.push(target ?? (auth.isAdmin ? '/admin' : '/'))
  } catch (caught) {
    // Shows whatever the backend said, which is one message for a wrong
    // password and an unknown address alike, and a different one for an
    // account that was never activated.
    error.value = errorMessage(caught)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="card card-narrow">
    <h1>{{ t('login.title') }}</h1>

    <p v-if="route.query.redirect" class="notice notice-info">
      {{ t('login.continue') }}
    </p>
    <p v-if="error" class="notice notice-error">{{ error }}</p>

    <form @submit.prevent="submit">
      <label class="field">
        <span>{{ t('login.email') }}</span>
        <input v-model.trim="email" type="email" required autocomplete="email" />
      </label>

      <label class="field">
        <span>{{ t('login.password') }}</span>
        <input
          v-model="password"
          type="password"
          required
          autocomplete="current-password"
        />
      </label>

      <div class="button-row">
        <button type="submit" :disabled="submitting">
          {{ submitting ? t('login.submitting') : t('login.submit') }}
        </button>
        <RouterLink to="/register">{{ t('login.noAccount') }}</RouterLink>
      </div>
    </form>
  </div>
</template>
