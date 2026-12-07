<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()

type State = 'working' | 'done' | 'failed'

const state = ref<State>('working')
const message = ref('')

// This screen is the destination of the link in the activation email:
// PUBLIC_URL/verify?token=... , which is built in MailService.
onMounted(async () => {
  const token = route.query.token

  if (typeof token !== 'string' || token.length === 0) {
    state.value = 'failed'
    message.value = 'This link is missing its activation token.'
    return
  }

  try {
    message.value = await auth.verify(token)
    state.value = 'done'
  } catch (caught) {
    state.value = 'failed'
    // The backend gives one answer for a token that never existed and one
    // already used, so the wording covers both cases.
    message.value = errorMessage(caught)
  }
})
</script>

<template>
  <div class="card card-narrow">
    <h1>Activating your account</h1>

    <p v-if="state === 'working'" class="notice notice-info">
      Checking your activation link…
    </p>

    <template v-else-if="state === 'done'">
      <p class="notice notice-success">{{ message }}</p>
      <RouterLink to="/login">
        <button type="button">Sign in</button>
      </RouterLink>
    </template>

    <template v-else>
      <p class="notice notice-error">{{ message }}</p>
      <p class="page-intro">
        An activation link works only once. If you have already used it, sign
        in; otherwise register again to receive a new one.
      </p>
      <div class="button-row">
        <RouterLink to="/login"><button type="button">Sign in</button></RouterLink>
        <RouterLink to="/register">
          <button type="button" class="secondary">Register again</button>
        </RouterLink>
      </div>
    </template>
  </div>
</template>
