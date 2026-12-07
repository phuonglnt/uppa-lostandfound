<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { errorMessage } from '@/api/client'
import { createClaim } from '@/api/claims'
import { fetchItem } from '@/api/items'
import type { Item } from '@/api/types'

const route = useRoute()
const router = useRouter()

const itemId = Number(route.params.id)

const item = ref<Item | null>(null)
const loading = ref(true)
const proof = ref('')
const error = ref('')
const submitting = ref(false)

const MINIMUM = 20
const remaining = computed(() => Math.max(0, MINIMUM - proof.value.trim().length))

onMounted(async () => {
  try {
    item.value = await fetchItem(itemId)
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load that item.')
  } finally {
    loading.value = false
  }
})

async function submit() {
  error.value = ''
  submitting.value = true
  try {
    await createClaim(itemId, proof.value)
    // Straight to the list of claims, which is where the answer will appear.
    await router.push({ name: 'my-claims' })
  } catch (caught) {
    // Covers every rule the backend enforces: already claimed by you (409),
    // your own declaration, an item no longer open, a proof that is too short.
    error.value = errorMessage(caught)
    submitting.value = false
  }
}
</script>

<template>
  <section>
    <p><RouterLink to="/">← All found items</RouterLink></p>

    <p v-if="loading" class="loading" role="status">Loading…</p>

    <template v-else-if="item">
      <h1>Claim “{{ item.title }}”</h1>
      <p class="page-intro">
        {{ item.category }}<template v-if="item.location"> · {{ item.location }}</template>
      </p>

      <div class="card card-narrow">
        <p v-if="error" class="notice notice-error">{{ error }}</p>

        <form @submit.prevent="submit">
          <label class="field">
            <span>What proves this is yours?</span>
            <textarea
              v-model="proof"
              required
              :minlength="MINIMUM"
              maxlength="2000"
              placeholder="A serial number, a scratch, what was inside, anything only the owner would know."
            ></textarea>
            <!-- The counter exists because the minimum is a real rule the
                 server enforces, and being told after submitting is worse
                 than being told while typing. -->
            <span class="hint">
              <template v-if="remaining > 0">
                {{ remaining }} more character{{ remaining === 1 ? '' : 's' }} needed
              </template>
              <template v-else>
                Several people may claim the same object. Detail is what
                decides between them.
              </template>
            </span>
          </label>

          <button type="submit" :disabled="submitting || remaining > 0">
            {{ submitting ? 'Sending…' : 'Send my claim' }}
          </button>
        </form>
      </div>
    </template>

    <p v-else class="notice notice-error">{{ error }}</p>
  </section>
</template>
