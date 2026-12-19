<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import {
  deleteAdminItem,
  fetchModerationQueue,
  requestCorrection,
  updateAdminItem,
  validateItem,
  type AdminItemUpdate,
  type ModerationItem,
} from '@/api/admin'
import type { ItemStatus } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

const { t, locale } = useI18n()

// The queue a moderator actually works through, in the order they work it.
// The other statuses exist in the database but are not moderation work.
const TABS: { status: ItemStatus; key: string }[] = [
  { status: 'PENDING', key: 'admin.tabPending' },
  { status: 'TO_CORRECT', key: 'admin.tabSentBack' },
  { status: 'VALIDATED', key: 'admin.tabPublished' },
  { status: 'CLAIMED', key: 'admin.tabClaimed' },
]

const current = ref<ItemStatus>('PENDING')
const items = ref<ModerationItem[]>([])
const loading = ref(true)
const error = ref('')

// One row open at a time. A queue is read by scanning it, so the details of
// twelve declarations expanded at once would defeat the point of the table.
const openId = ref<number | null>(null)

const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const itemErrors = ref<Record<number, string>>({})
const successMessage = ref('')
const editingId = ref<number | null>(null)
const editDraft = ref<AdminItemUpdate | null>(null)
const deleteReasons = ref<Record<number, string>>({})

const MINIMUM_REASON = 15
const MINIMUM_DELETE_REASON = 10

async function load() {
  loading.value = true
  error.value = ''
  openId.value = null
  editingId.value = null
  editDraft.value = null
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
  delete deleteReasons.value[id]
  delete itemErrors.value[id]
  if (openId.value === id) openId.value = null
}

function startEditing(item: ModerationItem) {
  editingId.value = item.id
  editDraft.value = {
    title: item.title,
    category: item.category,
    description: item.description ?? '',
    location: item.location ?? '',
    itemDate: item.itemDate.slice(0, 10),
    privateNote: item.privateNote ?? '',
  }
}

async function saveChanges(item: ModerationItem) {
  if (!editDraft.value) return
  itemErrors.value[item.id] = ''
  successMessage.value = ''
  busy.value[item.id] = true
  try {
    await updateAdminItem(item.id, editDraft.value)
    editingId.value = null
    editDraft.value = null
    successMessage.value = t('admin.editSaved')
    await load()
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught)
  } finally {
    busy.value[item.id] = false
  }
}

async function removeItem(item: ModerationItem) {
  const reason = (deleteReasons.value[item.id] ?? '').trim()
  itemErrors.value[item.id] = ''
  successMessage.value = ''
  busy.value[item.id] = true
  try {
    await deleteAdminItem(item.id, reason)
    removeRow(item.id)
    successMessage.value = t('admin.itemDeleted')
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught)
  } finally {
    busy.value[item.id] = false
  }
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

const moderatable = (item: ModerationItem) =>
  item.status === 'PENDING' || item.status === 'TO_CORRECT'

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(locale.value, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
</script>

<template>
  <section>
    <div class="card-header">
      <h1>{{ t('admin.title') }}</h1>
      <RouterLink to="/admin/users">{{ t('admin.accounts') }}</RouterLink>
    </div>
    <p class="page-intro">{{ t('admin.intro') }}</p>
    <p v-if="successMessage" class="notice notice-success" role="status">
      {{ successMessage }}
    </p>

    <div class="button-row" style="margin-bottom: 1.25rem">
      <button
        v-for="tab in TABS"
        :key="tab.status"
        type="button"
        :class="current === tab.status ? '' : 'secondary'"
        @click="current = tab.status"
      >
        {{ t(tab.key) }}
      </button>
    </div>

    <p v-if="loading" class="loading" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">{{ t('admin.empty') }}</p>

    <div v-else class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th>{{ t('admin.colItem') }}</th>
            <th>{{ t('admin.colKind') }}</th>
            <th>{{ t('admin.colDate') }}</th>
            <th>{{ t('admin.colAuthor') }}</th>
            <th>{{ t('admin.colStatus') }}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="item in items" :key="item.id">
            <tr class="row-main">
              <td class="cell-title">{{ item.title }}</td>
              <td class="cell-muted">{{ item.type }} · {{ item.category }}</td>
              <td class="cell-muted">{{ formatDate(item.itemDate) }}</td>
              <td class="cell-muted">{{ item.authorEmail }}</td>
              <td><StatusBadge :status="item.status" /></td>
              <td class="cell-actions">
                <button
                  type="button"
                  class="secondary"
                  :aria-expanded="openId === item.id"
                  @click="openId = openId === item.id ? null : item.id"
                >
                  {{ openId === item.id ? t('admin.close') : t('admin.open') }}
                </button>
              </td>
            </tr>

            <!-- The panel belongs to the row above it, so it is a row of the
                 same table: no dialog, no focus trap, and the object it acts
                 on stays visible. -->
            <tr v-if="openId === item.id" class="row-detail">
              <td colspan="6">
                <p v-if="item.description">{{ item.description }}</p>

                <!-- Visible here and on the claim comparison screen, nowhere
                     else: it is the detail claimants must not know, because
                     it is what their proofs are checked against. -->
                <p v-if="item.privateNote" class="notice notice-info">
                  <strong>{{ t('admin.privateNote') }}:</strong> {{ item.privateNote }}
                </p>

                <p v-if="item.adminFeedback" class="notice notice-error">
                  <strong>{{ t('admin.correctionAsked') }}:</strong> {{ item.adminFeedback }}
                </p>

                <p v-if="itemErrors[item.id]" class="notice notice-error">
                  {{ itemErrors[item.id] }}
                </p>

                <template v-if="editingId === item.id && editDraft">
                  <form @submit.prevent="saveChanges(item)">
                    <label class="field">
                      <span>{{ t('declareForm.titleLabel') }}</span>
                      <input v-model="editDraft.title" required minlength="3" maxlength="255" />
                    </label>
                    <label class="field">
                      <span>{{ t('declareForm.category') }}</span>
                      <input v-model="editDraft.category" required minlength="2" maxlength="100" />
                    </label>
                    <label class="field">
                      <span>
                        {{ t(item.type === 'FOUND' ? 'declareForm.whenFound' : 'declareForm.whenLost') }}
                      </span>
                      <input v-model="editDraft.itemDate" type="date" required />
                    </label>
                    <label class="field">
                      <span>{{ t('declareForm.description') }}</span>
                      <textarea v-model="editDraft.description" maxlength="2000"></textarea>
                    </label>
                    <label class="field">
                      <span>{{ t(item.type === 'FOUND' ? 'declareForm.whereFound' : 'declareForm.whereLost') }}</span>
                      <input v-model="editDraft.location" maxlength="255" />
                    </label>
                    <label v-if="item.type === 'FOUND'" class="field">
                      <span>{{ t('declareForm.privateNote') }}</span>
                      <textarea v-model="editDraft.privateNote" maxlength="2000"></textarea>
                      <span class="hint">{{ t('declareForm.privateNoteHint') }}</span>
                    </label>
                    <div class="button-row">
                      <button type="submit" :disabled="busy[item.id]">
                        {{ t('admin.saveChanges') }}
                      </button>
                      <button
                        type="button"
                        class="secondary"
                        :disabled="busy[item.id]"
                        @click="editingId = null; editDraft = null"
                      >
                        {{ t('admin.cancelEdit') }}
                      </button>
                    </div>
                  </form>
                </template>
                <template v-else>
                  <!-- Only PENDING and TO_CORRECT can still be moderated; the
                       backend answers 409 for anything else, so the controls
                       are not offered. -->
                  <template v-if="moderatable(item)">
                    <label class="field">
                      <span>{{ t('admin.correctionLabel') }}</span>
                      <textarea
                        v-model="reasons[item.id]"
                        :minlength="MINIMUM_REASON"
                        maxlength="1000"
                        :placeholder="t('admin.correctionPlaceholder')"
                      ></textarea>
                      <span class="hint">{{ t('admin.correctionHint') }}</span>
                    </label>

                    <div class="button-row">
                      <button type="button" :disabled="busy[item.id]" @click="publish(item)">
                        {{ t('admin.publish') }}
                      </button>
                      <button
                        type="button"
                        class="secondary"
                        :disabled="
                          busy[item.id] || (reasons[item.id] ?? '').trim().length < MINIMUM_REASON
                        "
                        @click="sendBack(item)"
                      >
                        {{ t('admin.sendBack') }}
                      </button>
                    </div>
                  </template>

                  <RouterLink v-else :to="`/admin/items/${item.id}/claims`">
                    <button type="button">
                      {{
                        t(item.type === 'LOST' ? 'admin.reviewFoundReports' : 'admin.reviewClaims')
                      }}
                    </button>
                  </RouterLink>

                  <template v-if="item.status !== 'CLAIMED'">
                    <div class="button-row">
                      <button
                        type="button"
                        class="secondary"
                        :disabled="busy[item.id]"
                        @click="startEditing(item)"
                      >
                        {{ t('admin.editItem') }}
                      </button>
                    </div>
                    <label class="field">
                      <span>{{ t('admin.deleteReason') }}</span>
                      <input
                        v-model="deleteReasons[item.id]"
                        maxlength="1000"
                        :placeholder="t('admin.deleteReasonPlaceholder')"
                      />
                      <span class="hint">{{ t('admin.deleteReasonHint') }}</span>
                    </label>
                    <button
                      type="button"
                      class="danger"
                      :disabled="
                        busy[item.id] ||
                        (deleteReasons[item.id] ?? '').trim().length < MINIMUM_DELETE_REASON
                      "
                      @click="removeItem(item)"
                    >
                      {{ t('admin.deleteItem') }}
                    </button>
                  </template>
                </template>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>
</template>
