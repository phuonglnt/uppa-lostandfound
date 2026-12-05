<script setup lang="ts">
import { ref } from 'vue'
import { errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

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
    message.value = await auth.register(email.value, password.value)
    // Deliberately not signed in: the account exists but is inactive until
    // the emailed link is opened, and login would be refused anyway.
    email.value = ''
    password.value = ''
  } catch (caught) {
    error.value = errorMessage(caught)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="card card-narrow">
    <h1>Create an account</h1>
    <p class="page-intro">Only university addresses can register.</p>

    <p v-if="error" class="notice notice-error">{{ error }}</p>
    <p v-if="message" class="notice notice-success">{{ message }}</p>

    <form @submit.prevent="submit">
      <label class="field">
        <span>University email</span>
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
        <span class="hint">Must end in @univ-pau.fr</span>
      </label>

      <label class="field">
        <span>Password</span>
        <input
          v-model="password"
          type="password"
          required
          minlength="10"
          autocomplete="new-password"
        />
        <span class="hint">At least 10 characters</span>
      </label>

      <div class="button-row">
        <button type="submit" :disabled="submitting">
          {{ submitting ? 'Creating…' : 'Create account' }}
        </button>
        <RouterLink to="/login">I already have an account</RouterLink>
      </div>
    </form>
  </div>
</template>
