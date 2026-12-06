<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { errorMessage } from '@/api/client'
import {
  fetchModerationQueue,
  requestCorrection,
  validateItem,
  type ModerationItem,
} from '@/api/admin'
import type { ItemStatus } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

// The queue a moderator actually works through, in the order they work it.
// The other statuses exist in the database but are not moderation work.
const TABS: { status: ItemStatus; label: string }[] = [
  { status: 'PENDING', label: 'Awaiting review' },
  { status: 'TO_CORRECT', label: 'Sent back' },
  { status: 'VALIDATED', label: 'Published' },
  { status: 'CLAIMED', label: 'Handed over' },
]

const current = ref<ItemStatus>('PENDING')
const items = ref<ModerationItem[]>([])
const loading = ref(true)
const error = ref('')

// Per item, so two cards never share a draft or an error.
const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const itemErrors = ref<Record<number, string>>({})

const MINIMUM_REASON = 15

async function load() {
  loading.value = true
  error.value = ''
  try {
    items.value = await fetchModerationQueue(current.value)
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load the queue.')
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(current, load)

// Both actions move the item out of the current tab, so the row is removed
// rather than patched: leaving a validated declaration in the "awaiting
// review" list would invite reviewing it twice.
function removeRow(id: number) {
  items.value = items.value.filter((item) => item.id !== id)
  delete reasons.value[id]
}

async function publish(item: ModerationItem) {
  itemErrors.value[item.id] = ''
  busy.value[item.id] = true
  try {
    await validateItem(item.id)
    removeRow(item.id)
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught)
  } finally {
    busy.value[item.id] = false
  }
}

async function sendBack(item: ModerationItem) {
  const reason = (reasons.value[item.id] ?? '').trim()
  itemErrors.value[item.id] = ''
  busy.value[item.id] = true
  try {
    await requestCorrection(item.id, reason)
    removeRow(item.id)
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught)
  } finally {
    busy.value[item.id] = false
  }
}

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
</script>

<template>
  <section>
    <div class="card-header">
      <h1>Review declarations</h1>
      <RouterLink to="/admin/users">Accounts</RouterLink>
    </div>
    <p class="page-intro">
      Oldest first: the declaration that has been waiting longest comes up
      before the newest one.
    </p>

    <div class="button-row" style="margin-bottom: 1.25rem">
      <button
        v-for="tab in TABS"
        :key="tab.status"
        type="button"
        :class="current === tab.status ? '' : 'secondary'"
        @click="current = tab.status"
      >
        {{ tab.label }}
      </button>
    </div>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">Nothing in this list.</p>

    <article v-for="item in items" :key="item.id" class="card">
      <div class="card-header">
        <h2>{{ item.title }}</h2>
        <StatusBadge :status="item.status" />
      </div>
      <p class="card-meta">
        {{ item.type }} · {{ item.category }} · {{ formatDate(item.itemDate) }}
        <template v-if="item.location"> · {{ item.location }}</template>
        · declared by {{ item.authorEmail }}
      </p>

      <p v-if="item.description">{{ item.description }}</p>

      <!-- Visible here and on the claim comparison screen, nowhere else: it is
           the detail claimants must not know, because it is what their proofs
           are checked against. -->
      <p v-if="item.privateNote" class="notice notice-info">
        <strong>Private note from the finder:</strong> {{ item.privateNote }}
      </p>

      <p v-if="item.adminFeedback" class="notice notice-error">
        <strong>Correction asked for:</strong> {{ item.adminFeedback }}
      </p>

      <p v-if="itemErrors[item.id]" class="notice notice-error">
        {{ itemErrors[item.id] }}
      </p>

      <!-- Only PENDING and TO_CORRECT can still be moderated; the backend
           answers 409 for anything else, so the controls are not offered. -->
      <template v-if="item.status === 'PENDING' || item.status === 'TO_CORRECT'">
        <label class="field">
          <span>Ask for a correction instead</span>
          <textarea
            v-model="reasons[item.id]"
            :minlength="MINIMUM_REASON"
            maxlength="1000"
            placeholder="Say what has to change: unreadable photos, missing location…"
          ></textarea>
          <span class="hint">
            The student sees this text, so it has to tell them what to do.
          </span>
        </label>

        <div class="button-row">
          <button type="button" :disabled="busy[item.id]" @click="publish(item)">
            Publish
          </button>
          <button
            type="button"
            class="secondary"
            :disabled="
              busy[item.id] ||
              (reasons[item.id] ?? '').trim().length < MINIMUM_REASON
            "
            @click="sendBack(item)"
          >
            Send back for correction
          </button>
        </div>
      </template>

      <RouterLink v-else :to="`/admin/items/${item.id}/claims`">
        <button type="button">Review the claims</button>
      </RouterLink>
    </article>
  </section>
</template>
