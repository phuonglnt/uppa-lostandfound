<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { t } = useI18n()

const email = ref('')
const password = ref('')
const message = ref('')
const error = ref('')
const submitting = ref(false)

async function submit() {
  error.value = ''
  message.value = ''
  submitting.value = true
  try {
    await auth.register(email.value, password.value)
    message.value = t('register.success')
    // Deliberately not signed in: the account exists but is inactive until
    // the emailed link is opened, and login would be refused anyway.
    email.value = ''
    password.value = ''
  } catch (caught) {
    error.value = errorMessage(caught, t('register.error'))
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="card card-narrow">
    <h1>{{ t('register.title') }}</h1>
    <p class="page-intro">{{ t('register.intro') }}</p>

    <p v-if="error" class="notice notice-error">{{ error }}</p>
    <p v-if="message" class="notice notice-success">{{ message }}</p>

    <form @submit.prevent="submit">
      <label class="field">
        <span>{{ t('register.email') }}</span>
        <!-- type="email" gets the right keyboard on a phone and a first pass
             from the browser. It is a convenience, not a check: the real rule
             lives in RegisterDto, where it cannot be bypassed. -->
        <input
          v-model.trim="email"
          type="email"
          required
          autocomplete="email"
          placeholder="prenom.nom@univ-pau.fr"
        />
        <span class="hint">{{ t('register.emailHint') }}</span>
      </label>

      <label class="field">
        <span>{{ t('register.password') }}</span>
        <input
          v-model="password"
          type="password"
          required
          minlength="10"
          autocomplete="new-password"
        />
        <span class="hint">{{ t('register.passwordHint') }}</span>
      </label>

      <div class="button-row">
        <button type="submit" :disabled="submitting">
          {{ submitting ? t('register.submitting') : t('register.submit') }}
        </button>
        <RouterLink to="/login">{{ t('register.existingAccount') }}</RouterLink>
      </div>
    </form>
  </div>
</template>
