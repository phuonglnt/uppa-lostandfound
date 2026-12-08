<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import {
  fetchUsers,
  fetchUserWarnings,
  warnUser,
  type AdminUser,
  type UserWarning,
} from '@/api/admin'

const { t, locale } = useI18n()

const users = ref<AdminUser[]>([])
const loading = ref(true)
const error = ref('')

// Per account, so two open warnings never share a draft or a message.
const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const sent = ref<Record<number, boolean>>({})
const userErrors = ref<Record<number, string>>({})
const openId = ref<number | null>(null)
const warningHistory = ref<Record<number, UserWarning[]>>({})
const historyLoading = ref<Record<number, boolean>>({})
const historyErrors = ref<Record<number, string>>({})

const MINIMUM = 20

onMounted(async () => {
  try {
    users.value = await fetchUsers()
  } catch (caught) {
    error.value = errorMessage(caught, t('users.loadError'))
  } finally {
    loading.value = false
  }
})

// A rate, not a count: three rejections out of three claims is a very
// different signal from three out of thirty.
function rejectionRate(user: AdminUser): number {
  if (user.claimsTotal === 0) return 0
  return Math.round((user.claimsRejected / user.claimsTotal) * 100)
}

// Deliberately a hint, never an automatic sanction. The decision stays with
// the person reading the screen, who can see things this number cannot.
function looksSuspicious(user: AdminUser): boolean {
  return user.claimsTotal >= 3 && rejectionRate(user) >= 50
}

const flagged = computed(() => users.value.filter(looksSuspicious).length)

async function send(user: AdminUser) {
  const reason = (reasons.value[user.id] ?? '').trim()
  userErrors.value[user.id] = ''
  busy.value[user.id] = true
  try {
    await warnUser(user.id, reason)
    sent.value[user.id] = true
    delete reasons.value[user.id]
    await loadWarningHistory(user.id)
  } catch (caught) {
    userErrors.value[user.id] = errorMessage(caught)
  } finally {
    busy.value[user.id] = false
  }
}

async function loadWarningHistory(userId: number) {
  historyErrors.value[userId] = ''
  historyLoading.value[userId] = true
  try {
    warningHistory.value[userId] = await fetchUserWarnings(userId)
  } catch (caught) {
    historyErrors.value[userId] = errorMessage(caught)
  } finally {
    historyLoading.value[userId] = false
  }
}

async function toggleWarnings(user: AdminUser) {
  if (openId.value === user.id) {
    openId.value = null
    return
  }
  openId.value = user.id
  await loadWarningHistory(user.id)
}

const formatDate = (v: string) =>
  new Date(v).toLocaleDateString(locale.value, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
</script>

<template>
  <section>
    <p>
      <RouterLink to="/admin">← {{ t('users.back') }}</RouterLink>
    </p>
    <h1>{{ t('users.title') }}</h1>
    <p class="page-intro">{{ t('users.intro') }}</p>

    <p v-if="flagged > 0" class="notice notice-error">
      {{ t('users.flagged', { count: flagged }) }}
    </p>

    <p v-if="loading" class="loading" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>

    <div v-else class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th>{{ t('users.colEmail') }}</th>
            <th>{{ t('users.colJoined') }}</th>
            <th style="text-align: right">{{ t('users.colItems') }}</th>
            <th style="text-align: right">{{ t('users.colClaims') }}</th>
            <th style="text-align: right">{{ t('users.colRejected') }}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="user in users" :key="user.id">
            <tr class="row-main">
              <td class="cell-title">
                {{ user.email }}
                <span v-if="user.role === 'ADMIN'" class="badge badge-neutral">
                  {{ t('users.adminRole') }}
                </span>
                <span v-if="!user.isVerified" class="badge badge-pending">
                  {{ t('users.notActivated') }}
                </span>
                <span v-if="looksSuspicious(user)" class="badge badge-rejected">
                  {{ t('users.worthLook') }}
                </span>
              </td>
              <td class="cell-muted">{{ formatDate(user.createdAt) }}</td>
              <td class="cell-number">{{ user.itemsTotal }}</td>
              <td class="cell-number">{{ user.claimsTotal }}</td>
              <!-- The rate sits next to the count: three out of three is a
                   very different signal from three out of thirty. -->
              <td class="cell-number" :class="looksSuspicious(user) ? 'row-flag' : ''">
                {{ user.claimsRejected }}
                <template v-if="user.claimsTotal > 0">({{ rejectionRate(user) }}%)</template>
              </td>
              <td class="cell-actions">
                <!-- Warning an administrator is refused by the backend, so
                     it is not offered here either. -->
                <button
                  v-if="user.role !== 'ADMIN'"
                  type="button"
                  class="secondary"
                  :aria-expanded="openId === user.id"
                  @click="toggleWarnings(user)"
                >
                  {{ openId === user.id ? t('admin.close') : t('users.warn') }}
                </button>
              </td>
            </tr>

            <tr v-if="sent[user.id]" class="row-detail">
              <td colspan="6">
                <p class="notice notice-success" style="margin: 0">
                  {{ t('users.sent') }}
                </p>
              </td>
            </tr>

            <tr v-if="openId === user.id" class="row-detail">
              <td colspan="6">
                <p v-if="userErrors[user.id]" class="notice notice-error">
                  {{ userErrors[user.id] }}
                </p>
                <h2>{{ t('users.warningHistory') }}</h2>
                <p v-if="historyLoading[user.id]" class="loading" role="status">
                  {{ t('users.historyLoading') }}
                </p>
                <p v-else-if="historyErrors[user.id]" class="notice notice-error">
                  {{ historyErrors[user.id] }}
                </p>
                <p v-else-if="warningHistory[user.id]?.length === 0" class="empty">
                  {{ t('users.noWarnings') }}
                </p>
                <ul v-else class="warning-history">
                  <li v-for="warning in warningHistory[user.id]" :key="warning.id">
                    <p>{{ warning.reason }}</p>
                    <p class="card-meta">
                      {{ formatDate(warning.createdAt) }} ·
                      {{ t('users.warnedBy', { email: warning.adminEmail }) }}
                    </p>
                  </li>
                </ul>
                <label class="field">
                  <span>{{ t('users.warnLabel') }}</span>
                  <textarea
                    v-model="reasons[user.id]"
                    :minlength="MINIMUM"
                    maxlength="1000"
                    :placeholder="t('users.warnPlaceholder')"
                  ></textarea>
                  <span class="hint">{{ t('users.warnHint') }}</span>
                </label>
                <div class="button-row">
                  <button
                    type="button"
                    class="danger"
                    :disabled="busy[user.id] || (reasons[user.id] ?? '').trim().length < MINIMUM"
                    @click="send(user)"
                  >
                    {{ busy[user.id] ? t('users.sending') : t('users.send') }}
                  </button>
                  <button type="button" class="secondary" @click="openId = null">
                    {{ t('users.cancel') }}
                  </button>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>
</template>
