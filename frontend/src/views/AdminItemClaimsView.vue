<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import {
  approveClaim,
  deleteAdminClaim,
  fetchItemClaims,
  rejectClaim,
  requestInfo,
  type AdminClaim,
  type ItemClaims,
} from '@/api/admin'
import StatusBadge from '@/components/StatusBadge.vue'

const route = useRoute()
const { t, locale } = useI18n()
const itemId = Number(route.params.id)

const data = ref<ItemClaims | null>(null)
const loading = ref(true)
const error = ref('')

const questions = ref<Record<number, string>>({})
const rejections = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const claimErrors = ref<Record<number, string>>({})
const deleteConfirm = ref<Record<number, boolean>>({})
const successMessage = ref('')

const MINIMUM = 15

async function load() {
  loading.value = true
  try {
    data.value = await fetchItemClaims(itemId)
  } catch (caught) {
    error.value = errorMessage(caught, t('admin.claimsLoadError'))
  } finally {
    loading.value = false
  }
}

onMounted(load)

// Approving rewrites several rows at once: the winner, the item, and every
// rival claim. Rather than mirror that logic here and risk disagreeing with
// the server, reload the whole screen from it.
async function run(
  claim: AdminClaim,
  action: () => Promise<unknown>,
  success?: string,
): Promise<boolean> {
  claimErrors.value[claim.id] = ''
  successMessage.value = ''
  busy.value[claim.id] = true
  try {
    await action()
    successMessage.value = success ?? ''
    await load()
    return true
  } catch (caught) {
    claimErrors.value[claim.id] = errorMessage(caught)
    return false
  } finally {
    busy.value[claim.id] = false
  }
}

async function removeClaim(claim: AdminClaim) {
  const removed = await run(
    claim,
    () => deleteAdminClaim(claim.id),
    t('admin.claimDeleted'),
  )
  if (removed) delete deleteConfirm.value[claim.id]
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
    <p><RouterLink to="/admin">{{ t('admin.backToQueue') }}</RouterLink></p>
    <p v-if="successMessage" class="notice notice-success" role="status">
      {{ successMessage }}
    </p>

    <p v-if="loading" class="loading" role="status">{{ t('common.loading') }}</p>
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
        <strong>{{ t('admin.finderPrivateNote') }}</strong> {{ data.item.privateNote }}
      </p>
      <p v-else-if="data.item.type === 'LOST'" class="notice notice-info">
        {{ t('admin.noPrivateNoteForLost') }}
      </p>
      <p v-else class="notice notice-info">
        {{ t('admin.missingPrivateNote') }}
      </p>

      <p v-if="data.item.status === 'CLAIMED'" class="notice notice-success">
        {{
          data.item.type === 'LOST'
            ? t('admin.foundReportApproved')
            : t('admin.awardedNotice')
        }}
      </p>

      <h2 style="margin-top: 1.5rem">
        <template v-if="data.item.type === 'LOST'">
          {{ t('admin.foundReports') }} ({{ data.claims.length }})
        </template>
        <template v-else>
          {{ t('admin.claimCount', { count: data.claims.length }) }}
        </template>
      </h2>
      <p v-if="data.claims.length === 0" class="empty">
        {{ data.item.type === 'LOST' ? t('admin.noFoundReports') : t('admin.noClaims') }}
      </p>

      <article v-for="claim in data.claims" :key="claim.id" class="card">
        <div class="card-header">
          <h2>{{ claim.claimantEmail }}</h2>
          <StatusBadge :status="claim.status" />
        </div>
        <p class="card-meta">
          {{ data.item.type === 'LOST' ? t('admin.foundReportDate') : t('admin.claimedDate') }}
          {{ formatDate(claim.createdAt) }}
        </p>

        <p>
          <strong>
            {{ data.item.type === 'LOST' ? t('admin.foundReportDetails') : t('admin.proof') }}
          </strong>
          {{ claim.proofDescription }}
        </p>
        <p v-if="claim.adminQuestion">
          <strong>{{ t('admin.youAsked') }}</strong> {{ claim.adminQuestion }}
        </p>
        <p v-if="claim.claimantReply">
          <strong>{{ t('admin.theyAnswered') }}</strong> {{ claim.claimantReply }}
        </p>
        <p v-if="claim.rejectionReason" class="card-meta">
          {{ t('admin.turnedDown') }} {{ claim.rejectionReason }}
        </p>

        <p v-if="claimErrors[claim.id]" class="notice notice-error">
          {{ claimErrors[claim.id] }}
        </p>

        <!-- PENDING is the only state in which a claim can be decided or
             questioned. INFO_REQUESTED means the ball is in the student's
             court, and a decided claim stays decided. -->
        <template v-if="claim.status === 'PENDING'">
          <label class="field">
            <span>{{ t('admin.askForMoreDetail') }}</span>
            <textarea
              v-model="questions[claim.id]"
              :minlength="MINIMUM"
              maxlength="1000"
              :placeholder="t('admin.moreDetailPlaceholder')"
            ></textarea>
          </label>
          <label class="field">
            <span>{{ t('admin.rejectWithReason') }}</span>
            <textarea
              v-model="rejections[claim.id]"
              :minlength="MINIMUM"
              maxlength="1000"
              :placeholder="t('admin.rejectionPlaceholder')"
            ></textarea>
          </label>

          <div class="button-row">
            <button
              type="button"
              :disabled="busy[claim.id]"
              @click="run(claim, () => approveClaim(claim.id))"
            >
              {{
                data.item.type === 'LOST' ? t('admin.shareOwnerContact') : t('admin.approveAndHandOver')
              }}
            </button>
            <button
              type="button"
              class="secondary"
              :disabled="busy[claim.id] || (questions[claim.id] ?? '').trim().length < MINIMUM"
              @click="run(claim, () => requestInfo(claim.id, questions[claim.id] ?? ''))"
            >
              {{ t('admin.requestDetail') }}
            </button>
            <button
              type="button"
              class="danger"
              :disabled="busy[claim.id] || (rejections[claim.id] ?? '').trim().length < MINIMUM"
              @click="run(claim, () => rejectClaim(claim.id, rejections[claim.id] ?? ''))"
            >
              {{ t('admin.reject') }}
            </button>
          </div>
        </template>

        <p v-else-if="claim.status === 'INFO_REQUESTED'" class="card-meta">
          {{ t('admin.waitingForAnswer') }}
        </p>

        <div v-if="claim.status !== 'APPROVED'" class="button-row">
          <template v-if="deleteConfirm[claim.id]">
            <span class="hint">{{ t('admin.deleteClaimConfirm') }}</span>
            <button
              type="button"
              class="danger"
              :disabled="busy[claim.id]"
              @click="removeClaim(claim)"
            >
              {{ t('admin.confirmDeleteClaim') }}
            </button>
            <button
              type="button"
              class="secondary"
              :disabled="busy[claim.id]"
              @click="deleteConfirm[claim.id] = false"
            >
              {{ t('admin.cancelEdit') }}
            </button>
          </template>
          <button
            v-else
            type="button"
            class="danger"
            :disabled="busy[claim.id]"
            @click="deleteConfirm[claim.id] = true"
          >
            {{ t('admin.deleteClaim') }}
          </button>
        </div>
        <p v-else class="card-meta">
          {{ t('admin.approvedClaimProtected') }}
        </p>
      </article>
    </template>
  </section>
</template>
