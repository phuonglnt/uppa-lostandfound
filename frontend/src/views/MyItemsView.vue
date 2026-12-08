<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { errorMessage } from '@/api/client'
import { deleteItem, fetchMyItems } from '@/api/items'
import type { MyItem } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

const items = ref<MyItem[]>([])
const loading = ref(true)
const error = ref('')

const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const itemErrors = ref<Record<number, string>>({})
const MINIMUM = 10

async function load() {
  try {
    items.value = await fetchMyItems()
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load your declarations.')
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function withdraw(item: MyItem) {
  itemErrors.value[item.id] = ''
  busy.value[item.id] = true
  try {
    await deleteItem(item.id, (reasons.value[item.id] ?? '').trim())
    // The row is marked DELETED server side and disappears from this list.
    items.value = items.value.filter((i) => i.id !== item.id)
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught)
  } finally {
    busy.value[item.id] = false
  }
}

const formatDate = (v: string) =>
  new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <section>
    <h1>My declarations</h1>
    <p class="page-intro">Everything you have declared, and where each one stands.</p>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">
      You have not declared anything yet.
      <RouterLink to="/declare">Declare an object</RouterLink>.
    </p>

    <article v-for="item in items" :key="item.id" class="card">
      <div class="card-header">
        <h2>{{ item.title }}</h2>
        <StatusBadge :status="item.status" />
      </div>
      <p class="card-meta">
        {{ item.type }} · {{ item.category }} · {{ formatDate(item.itemDate) }}
        <template v-if="item.location"> · {{ item.location }}</template>
      </p>

      <div v-if="item.photos.length" class="button-row" style="margin-bottom:0.75rem">
        <img v-for="p in item.photos" :key="p.url" :src="p.url" :alt="p.label ?? item.title"
             style="width:84px;height:84px;object-fit:cover;border-radius:6px;border:1px solid var(--color-border)" />
      </div>

      <p v-if="item.description">{{ item.description }}</p>

      <!-- Shown back to its author so they can check what the admin will be
           comparing claims against. It is never in the public view. -->
      <p v-if="item.privateNote" class="notice notice-info">
        <strong>Your private detail:</strong> {{ item.privateNote }}
      </p>

      <p v-if="item.adminFeedback" class="notice notice-error">
        <strong>A correction was asked for:</strong> {{ item.adminFeedback }}
      </p>

      <p v-if="itemErrors[item.id]" class="notice notice-error">{{ itemErrors[item.id] }}</p>

      <!-- A handed-over object cannot be withdrawn: the backend answers 409,
           so the control is not offered. -->
      <template v-if="item.status !== 'CLAIMED'">
        <label class="field">
          <span>Withdraw this declaration</span>
          <input v-model="reasons[item.id]" maxlength="1000"
                 placeholder="I found the owner myself." />
          <span class="hint">At least {{ MINIMUM }} characters.</span>
        </label>
        <button type="button" class="danger"
                :disabled="busy[item.id] || (reasons[item.id] ?? '').trim().length < MINIMUM"
                @click="withdraw(item)">
          Withdraw
        </button>
      </template>
    </article>
  </section>
</template>
