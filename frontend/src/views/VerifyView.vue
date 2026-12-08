<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const { t } = useI18n()

type State = 'working' | 'done' | 'failed'

const state = ref<State>('working')
const message = ref('')

// This screen is the destination of the link in the activation email:
// PUBLIC_URL/verify?token=... , which is built in MailService.
onMounted(async () => {
  const token = route.query.token

  if (typeof token !== 'string' || token.length === 0) {
    state.value = 'failed'
    message.value = t('verify.missingToken')
    return
  }

  try {
    await auth.verify(token)
    message.value = t('verify.success')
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
    <h1>{{ t('verify.title') }}</h1>

    <p v-if="state === 'working'" class="notice notice-info">
      {{ t('verify.checking') }}
    </p>

    <template v-else-if="state === 'done'">
      <p class="notice notice-success">{{ message }}</p>
      <RouterLink to="/login">
        <button type="button">{{ t('verify.signIn') }}</button>
      </RouterLink>
    </template>

    <template v-else>
      <p class="notice notice-error">{{ message }}</p>
      <p class="page-intro">
        {{ t('verify.usedLink') }}
      </p>
      <div class="button-row">
        <RouterLink to="/login">
          <button type="button">{{ t('verify.signIn') }}</button>
        </RouterLink>
        <RouterLink to="/register">
          <button type="button" class="secondary">{{ t('verify.registerAgain') }}</button>
        </RouterLink>
      </div>
    </template>
  </div>
</template>
