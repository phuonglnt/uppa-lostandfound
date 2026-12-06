<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { errorMessage } from '@/api/client'
import { fetchUsers, warnUser, type AdminUser } from '@/api/admin'

const users = ref<AdminUser[]>([])
const loading = ref(true)
const error = ref('')

// Per account, so two open warnings never share a draft or a message.
const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const sent = ref<Record<number, boolean>>({})
const userErrors = ref<Record<number, string>>({})
const openFor = ref<number | null>(null)

const MINIMUM = 20

onMounted(async () => {
  try {
    users.value = await fetchUsers()
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load the accounts.')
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
    openFor.value = null
    delete reasons.value[user.id]
  } catch (caught) {
    userErrors.value[user.id] = errorMessage(caught)
  } finally {
    busy.value[user.id] = false
  }
}

const formatDate = (v: string) =>
  new Date(v).toLocaleDateString(undefined, {
    day: 'numeric', month: 'long', year: 'numeric',
  })
</script>

<template>
  <section>
    <p><RouterLink to="/admin">← Back to the queue</RouterLink></p>
    <h1>Accounts</h1>
    <p class="page-intro">
      Sorted by rejected claims. A high rejection rate is a hint worth looking
      at, not a verdict: read the claims before writing to anyone.
    </p>

    <p v-if="flagged > 0" class="notice notice-error">
      {{ flagged }} account{{ flagged === 1 ? '' : 's' }} with at least three
      claims and half of them rejected.
    </p>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>

    <article v-for="user in users" :key="user.id" class="card">
      <div class="card-header">
        <h2>{{ user.email }}</h2>
        <span v-if="user.role === 'ADMIN'" class="badge badge-neutral">Admin</span>
        <span v-if="!user.isVerified" class="badge badge-pending">Not activated</span>
        <span v-if="looksSuspicious(user)" class="badge badge-rejected">
          Worth a look
        </span>
      </div>

      <p class="card-meta">
        Joined {{ formatDate(user.createdAt) }} ·
        {{ user.itemsTotal }} declaration{{ user.itemsTotal === 1 ? '' : 's' }} ·
        {{ user.claimsTotal }} claim{{ user.claimsTotal === 1 ? '' : 's' }}
        <template v-if="user.claimsTotal > 0">
          · <strong>{{ user.claimsRejected }} rejected ({{ rejectionRate(user) }}%)</strong>
        </template>
      </p>

      <p v-if="sent[user.id]" class="notice notice-success">
        A warning has been emailed to this account.
      </p>
      <p v-if="userErrors[user.id]" class="notice notice-error">
        {{ userErrors[user.id] }}
      </p>

      <!-- Warning an administrator is refused by the backend, so it is not
           offered here either. -->
      <template v-if="user.role !== 'ADMIN'">
        <button
          v-if="openFor !== user.id"
          type="button"
          class="secondary"
          @click="openFor = user.id"
        >
          Send a warning
        </button>

        <template v-else>
          <label class="field">
            <span>What is the problem?</span>
            <textarea
              v-model="reasons[user.id]"
              :minlength="MINIMUM"
              maxlength="1000"
              placeholder="Several of your claims did not match the objects found."
            ></textarea>
            <span class="hint">
              This text is the whole message they receive, so it has to say
              what to stop doing. At least {{ MINIMUM }} characters.
            </span>
          </label>
          <div class="button-row">
            <button
              type="button"
              class="danger"
              :disabled="busy[user.id] || (reasons[user.id] ?? '').trim().length < MINIMUM"
              @click="send(user)"
            >
              {{ busy[user.id] ? 'Sending…' : 'Send the warning' }}
            </button>
            <button type="button" class="secondary" @click="openFor = null">
              Cancel
            </button>
          </div>
        </template>
      </template>
    </article>
  </section>
</template>
