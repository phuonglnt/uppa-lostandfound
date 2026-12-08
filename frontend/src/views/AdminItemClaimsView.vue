<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import {
  approveClaim,
  fetchItemClaims,
  rejectClaim,
  requestInfo,
  type AdminClaim,
  type ItemClaims,
} from '@/api/admin'
import StatusBadge from '@/components/StatusBadge.vue'

const route = useRoute()
const { t } = useI18n()
const itemId = Number(route.params.id)

const data = ref<ItemClaims | null>(null)
const loading = ref(true)
const error = ref('')

const questions = ref<Record<number, string>>({})
const rejections = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const claimErrors = ref<Record<number, string>>({})

const MINIMUM = 15

async function load() {
  loading.value = true
  try {
    data.value = await fetchItemClaims(itemId)
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load the claims.')
  } finally {
    loading.value = false
  }
}

onMounted(load)

// Approving rewrites several rows at once: the winner, the item, and every
// rival claim. Rather than mirror that logic here and risk disagreeing with
// the server, reload the whole screen from it.
async function run(claim: AdminClaim, action: () => Promise<unknown>) {
  claimErrors.value[claim.id] = ''
  busy.value[claim.id] = true
  try {
    await action()
    await load()
  } catch (caught) {
    claimErrors.value[claim.id] = errorMessage(caught)
  } finally {
    busy.value[claim.id] = false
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
    <p><RouterLink to="/admin">← Back to the queue</RouterLink></p>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>

    <template v-else-if="data">
      <div class="card-header">
        <h1>{{ data.item.title }}</h1>
        <StatusBadge :status="data.item.status" />
      </div>

      <!-- The whole point of this screen: the finder's own description, kept
           from the claimants, sitting above the proofs so the two can be read
           against each other. -->
      <p v-if="data.item.privateNote" class="notice notice-info">
        <strong>Private note from the finder:</strong> {{ data.item.privateNote }}
      </p>
      <p v-else-if="data.item.type === 'LOST'" class="notice notice-info">
        {{ t('admin.noPrivateNoteForLost') }}
      </p>
      <p v-else class="notice notice-info">
        No private note was left, so the proofs cannot be cross-checked against one.
      </p>

      <p v-if="data.item.status === 'CLAIMED'" class="notice notice-success">
        {{
          data.item.type === 'LOST'
            ? t('admin.foundReportApproved')
            : 'This object has been awarded. Its contact details were emailed to the claimant.'
        }}
      </p>

      <h2 style="margin-top: 1.5rem">
        <template v-if="data.item.type === 'LOST'">
          {{ t('admin.foundReports') }} ({{ data.claims.length }})
        </template>
        <template v-else>
          {{ data.claims.length }} claim{{ data.claims.length === 1 ? '' : 's' }}
        </template>
      </h2>
      <p v-if="data.claims.length === 0" class="empty">
        {{ data.item.type === 'LOST' ? t('admin.noFoundReports') : 'Nobody has claimed it.' }}
      </p>

      <article v-for="claim in data.claims" :key="claim.id" class="card">
        <div class="card-header">
          <h2>{{ claim.claimantEmail }}</h2>
          <StatusBadge :status="claim.status" />
        </div>
        <p class="card-meta">
          {{ data.item.type === 'LOST' ? t('admin.foundReportDate') : 'Claimed' }}
          {{ formatDate(claim.createdAt) }}
        </p>

        <p>
          <strong>
            {{ data.item.type === 'LOST' ? t('admin.foundReportDetails') : 'Proof:' }}
          </strong>
          {{ claim.proofDescription }}
        </p>
        <p v-if="claim.adminQuestion"><strong>You asked:</strong> {{ claim.adminQuestion }}</p>
        <p v-if="claim.claimantReply"><strong>They answered:</strong> {{ claim.claimantReply }}</p>
        <p v-if="claim.rejectionReason" class="card-meta">
          Turned down: {{ claim.rejectionReason }}
        </p>

        <p v-if="claimErrors[claim.id]" class="notice notice-error">
          {{ claimErrors[claim.id] }}
        </p>

        <!-- PENDING is the only state in which a claim can be decided or
             questioned. INFO_REQUESTED means the ball is in the student's
             court, and a decided claim stays decided. -->
        <template v-if="claim.status === 'PENDING'">
          <label class="field">
            <span>Ask for more detail</span>
            <textarea
              v-model="questions[claim.id]"
              :minlength="MINIMUM"
              maxlength="1000"
              placeholder="What was inside? What colour is the strap?"
            ></textarea>
          </label>
          <label class="field">
            <span>Or turn the claim down, with a reason</span>
            <textarea
              v-model="rejections[claim.id]"
              :minlength="MINIMUM"
              maxlength="1000"
              placeholder="The description does not match the object found."
            ></textarea>
          </label>

          <div class="button-row">
            <button
              type="button"
              :disabled="busy[claim.id]"
              @click="run(claim, () => approveClaim(claim.id))"
            >
              {{
                data.item.type === 'LOST' ? t('admin.shareOwnerContact') : 'Approve and hand over'
              }}
            </button>
            <button
              type="button"
              class="secondary"
              :disabled="busy[claim.id] || (questions[claim.id] ?? '').trim().length < MINIMUM"
              @click="run(claim, () => requestInfo(claim.id, questions[claim.id] ?? ''))"
            >
              Ask for detail
            </button>
            <button
              type="button"
              class="danger"
              :disabled="busy[claim.id] || (rejections[claim.id] ?? '').trim().length < MINIMUM"
              @click="run(claim, () => rejectClaim(claim.id, rejections[claim.id] ?? ''))"
            >
              Reject
            </button>
          </div>
        </template>

        <p v-else-if="claim.status === 'INFO_REQUESTED'" class="card-meta">
          Waiting for their answer.
        </p>
      </article>
    </template>
  </section>
</template>
