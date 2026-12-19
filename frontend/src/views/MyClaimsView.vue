<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import {
  fetchMyClaims,
  HANDOFF_NOT_RETURNED_REASON,
  recordHandoffOutcome,
  replyToClaim,
  type HandoffOutcome,
} from '@/api/claims'
import type { MyClaim } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

const { t, locale } = useI18n()

const claims = ref<MyClaim[]>([])
const loading = ref(true)
const error = ref('')

// Keyed by claim id rather than held in one pair of variables, so two claims
// awaiting an answer do not share a draft or an error message.
const drafts = ref<Record<number, string>>({})
const sending = ref<Record<number, boolean>>({})
const replyErrors = ref<Record<number, string>>({})
const handoffBusy = ref<Record<number, boolean>>({})
const handoffErrors = ref<Record<number, string>>({})

const MINIMUM = 10

async function load() {
  try {
    claims.value = await fetchMyClaims()
  } catch (caught) {
    error.value = errorMessage(caught, t('myClaims.loadError'))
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

async function recordOutcome(claim: MyClaim, outcome: HandoffOutcome) {
  handoffErrors.value[claim.id] = ''
  handoffBusy.value[claim.id] = true

  try {
    const updated = await recordHandoffOutcome(claim.itemId, outcome)
    claim.itemStatus = updated.itemStatus
    claim.status = updated.claimStatus
    claim.rejectionReason = updated.rejectionReason
  } catch (caught) {
    handoffErrors.value[claim.id] = errorMessage(caught, t('handoff.error'))
  } finally {
    handoffBusy.value[claim.id] = false
  }
}

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(locale.value, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
</script>

<template>
  <section>
    <h1>{{ t('myClaims.title') }}</h1>
    <p class="page-intro">{{ t('myClaims.intro') }}</p>

    <p v-if="loading" class="loading" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="claims.length === 0" class="empty">
      {{ t('myClaims.empty') }}
      <RouterLink to="/">{{ t('myClaims.browse') }}</RouterLink
      >.
    </p>

    <article v-for="claim in claims" :key="claim.id" class="card">
      <div class="card-header">
        <h2>{{ claim.itemTitle }}</h2>
        <StatusBadge :status="claim.status" />
        <StatusBadge
          v-if="
            claim.itemStatus === 'RECOVERED' ||
            claim.rejectionReason === HANDOFF_NOT_RETURNED_REASON
          "
          :status="claim.itemStatus"
        />
      </div>
      <p class="card-meta">
        {{ claim.itemCategory }} ·
        {{ t(claim.itemType === 'LOST' ? 'myClaims.reportedFound' : 'myClaims.claimed') }}
        {{ formatDate(claim.createdAt) }}
      </p>

      <p>
        <strong>
          {{ t(claim.itemType === 'LOST' ? 'myClaims.foundDetails' : 'myClaims.proof') }}
        </strong>
        {{ claim.proofDescription }}
      </p>

      <!-- Shown whenever a question was asked, even after it was answered, so
           the exchange stays readable rather than vanishing once replied. -->
      <p v-if="claim.adminQuestion" class="notice notice-info">
        <strong>{{ t('myClaims.question') }}</strong> {{ claim.adminQuestion }}
      </p>
      <p v-if="claim.claimantReply">
        <strong>{{ t('myClaims.answer') }}</strong> {{ claim.claimantReply }}
      </p>

      <!-- The form appears only for INFO_REQUESTED: that is exactly the state
           in which the backend accepts a reply, and offering it otherwise
           would produce a 409 the student can do nothing about. -->
      <form v-if="claim.status === 'INFO_REQUESTED'" @submit.prevent="sendReply(claim)">
        <p v-if="replyErrors[claim.id]" class="notice notice-error">
          {{ replyErrors[claim.id] }}
        </p>
        <label class="field">
          <span>{{ t('myClaims.answer') }}</span>
          <textarea
            v-model="drafts[claim.id]"
            required
            :minlength="MINIMUM"
            maxlength="2000"
            :placeholder="t('myClaims.answerPlaceholder')"
          ></textarea>
          <span class="hint">{{ t('myClaims.minimumHint', { count: MINIMUM }) }}</span>
        </label>
        <button
          type="submit"
          :disabled="sending[claim.id] || (drafts[claim.id] ?? '').trim().length < MINIMUM"
        >
          {{ sending[claim.id] ? t('myClaims.sending') : t('myClaims.sendAnswer') }}
        </button>
      </form>

      <p v-if="claim.status === 'REJECTED' && claim.rejectionReason" class="notice notice-error">
        <strong>{{ t('myClaims.rejectionReason') }}</strong>
        {{
          claim.rejectionReason === HANDOFF_NOT_RETURNED_REASON
            ? t('handoff.notReturnedReason')
            : claim.rejectionReason
        }}
      </p>
      <p v-if="claim.status === 'APPROVED'" class="notice notice-success">
        {{ t(claim.itemType === 'LOST' ? 'myClaims.foundReportApproved' : 'myClaims.approved') }}
      </p>
      <p
        v-if="claim.status === 'APPROVED' && claim.itemStatus === 'RECOVERED'"
        class="notice notice-success"
      >
        {{ t('handoff.returnedNotice') }}
      </p>
      <p v-if="claim.rejectionReason === HANDOFF_NOT_RETURNED_REASON" class="notice notice-info">
        {{ t('handoff.reopenedNotice') }}
      </p>
      <div
        v-if="
          claim.status === 'APPROVED' && claim.itemType === 'LOST' && claim.itemStatus === 'CLAIMED'
        "
      >
        <p class="notice notice-info">{{ t('handoff.prompt') }}</p>
        <p v-if="handoffErrors[claim.id]" class="notice notice-error">
          {{ handoffErrors[claim.id] }}
        </p>
        <div class="button-row">
          <button
            type="button"
            :disabled="handoffBusy[claim.id]"
            @click="recordOutcome(claim, 'RETURNED')"
          >
            {{ handoffBusy[claim.id] ? t('handoff.saving') : t('handoff.returned') }}
          </button>
          <button
            type="button"
            class="secondary"
            :disabled="handoffBusy[claim.id]"
            @click="recordOutcome(claim, 'NOT_RETURNED')"
          >
            {{ t('handoff.notReturned') }}
          </button>
        </div>
      </div>
    </article>
  </section>
</template>
