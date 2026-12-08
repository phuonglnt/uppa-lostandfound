<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { errorMessage } from '@/api/client'
import { deleteItem, fetchMyItems, replaceItemPhotos } from '@/api/items'
import type { MyItem } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

const items = ref<MyItem[]>([])
const loading = ref(true)
const error = ref('')

const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const itemErrors = ref<Record<number, string>>({})
const photoMessages = ref<Record<number, string>>({})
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

async function replacePhotos(item: MyItem, event: SubmitEvent) {
  const form = event.currentTarget as HTMLFormElement
  const selected = new FormData(form).getAll('photos')
    .filter((entry): entry is File => entry instanceof File && entry.name !== '')
  const minimum = item.type === 'FOUND' ? 2 : 1
  itemErrors.value[item.id] = ''
  photoMessages.value[item.id] = ''
  if (selected.length < minimum || selected.length > 6) {
    itemErrors.value[item.id] = `Choose between ${minimum} and 6 photos.`
    return
  }
  if (selected.some((file) => file.size > 5 * 1024 * 1024)) {
    itemErrors.value[item.id] = 'Each photo must be 5 MB or less.'
    return
  }

  busy.value[item.id] = true
  try {
    const updated = await replaceItemPhotos(item.id, selected)
    items.value = items.value.map((entry) => entry.id === item.id
      ? { ...entry, ...updated, adminFeedback: null }
      : entry)
    form.reset()
    photoMessages.value[item.id] = 'Photos replaced. Your declaration is awaiting review.'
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

      <p v-if="item.reminderSent" class="notice notice-info">
        Your found item is still listed ten days after you declared it. If you have returned it,
        you can withdraw the declaration below.
      </p>

      <p v-if="itemErrors[item.id]" class="notice notice-error">{{ itemErrors[item.id] }}</p>
      <p v-if="photoMessages[item.id]" role="status">{{ photoMessages[item.id] }}</p>

      <form v-if="item.status === 'PENDING' || item.status === 'TO_CORRECT'"
            @submit.prevent="replacePhotos(item, $event)">
        <label class="field">
          <span>Replace all photos</span>
          <input name="photos" type="file" accept="image/jpeg,image/png,image/webp"
                 multiple required :disabled="busy[item.id]" />
          <span class="hint">
            {{ item.type === 'FOUND' ? 'Choose front and back photos.' : 'Choose at least one photo.' }}
            Up to six photos, 5 MB each.
          </span>
        </label>
        <button type="submit" :disabled="busy[item.id]">Replace photos</button>
      </form>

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
