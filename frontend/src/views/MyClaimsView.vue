<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { errorMessage } from '@/api/client'
import { fetchMyClaims, replyToClaim } from '@/api/claims'
import type { MyClaim } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

const claims = ref<MyClaim[]>([])
const loading = ref(true)
const error = ref('')

// Keyed by claim id rather than held in one pair of variables, so two claims
// awaiting an answer do not share a draft or an error message.
const drafts = ref<Record<number, string>>({})
const sending = ref<Record<number, boolean>>({})
const replyErrors = ref<Record<number, string>>({})

const MINIMUM = 10

async function load() {
  try {
    claims.value = await fetchMyClaims()
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load your claims.')
  } finally {
    loading.value = false
  }
}

onMounted(load)

async function sendReply(claim: MyClaim) {
  const reply = (drafts.value[claim.id] ?? '').trim()
  replyErrors.value[claim.id] = ''
  sending.value[claim.id] = true

  try {
    const updated = await replyToClaim(claim.id, reply)
    // Patch the row in place from the server's answer instead of guessing:
    // the status goes back to PENDING, and saying so here would duplicate a
    // decision that belongs to the backend.
    claim.status = updated.status
    claim.claimantReply = updated.claimantReply
    delete drafts.value[claim.id]
  } catch (caught) {
    replyErrors.value[claim.id] = errorMessage(caught)
  } finally {
    sending.value[claim.id] = false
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
    <h1>My claims</h1>
    <p class="page-intro">
      Every object you have claimed, and where each request stands.
    </p>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="claims.length === 0" class="empty">
      You have not claimed anything yet.
      <RouterLink to="/">Browse the found items</RouterLink>.
    </p>

    <article v-for="claim in claims" :key="claim.id" class="card">
      <div class="card-header">
        <h2>{{ claim.itemTitle }}</h2>
        <StatusBadge :status="claim.status" />
      </div>
      <p class="card-meta">
        {{ claim.itemCategory }} · claimed {{ formatDate(claim.createdAt) }}
      </p>

      <p><strong>Your proof:</strong> {{ claim.proofDescription }}</p>

      <!-- Shown whenever a question was asked, even after it was answered, so
           the exchange stays readable rather than vanishing once replied. -->
      <p v-if="claim.adminQuestion" class="notice notice-info">
        <strong>Question from the team:</strong> {{ claim.adminQuestion }}
      </p>
      <p v-if="claim.claimantReply">
        <strong>Your answer:</strong> {{ claim.claimantReply }}
      </p>

      <!-- The form appears only for INFO_REQUESTED: that is exactly the state
           in which the backend accepts a reply, and offering it otherwise
           would produce a 409 the student can do nothing about. -->
      <form
        v-if="claim.status === 'INFO_REQUESTED'"
        @submit.prevent="sendReply(claim)"
      >
        <p v-if="replyErrors[claim.id]" class="notice notice-error">
          {{ replyErrors[claim.id] }}
        </p>
        <label class="field">
          <span>Your answer</span>
          <textarea
            v-model="drafts[claim.id]"
            required
            :minlength="MINIMUM"
            maxlength="2000"
            placeholder="Answer the question as precisely as you can."
          ></textarea>
          <span class="hint">At least {{ MINIMUM }} characters</span>
        </label>
        <button
          type="submit"
          :disabled="
            sending[claim.id] || (drafts[claim.id] ?? '').trim().length < MINIMUM
          "
        >
          {{ sending[claim.id] ? 'Sending…' : 'Send answer' }}
        </button>
      </form>

      <p v-if="claim.status === 'REJECTED' && claim.rejectionReason" class="notice notice-error">
        <strong>Why this was turned down:</strong> {{ claim.rejectionReason }}
      </p>
      <p v-if="claim.status === 'APPROVED'" class="notice notice-success">
        Approved. Check your mailbox: the contact details of the person who
        found it have been emailed to you.
      </p>
    </article>
  </section>
</template>
