<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import { recordHandoffOutcome, type HandoffOutcome } from '@/api/claims'
import { deleteItem, fetchMyItems, replaceItemPhotos } from '@/api/items'
import type { MyItem } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'

const { t, locale } = useI18n()
const items = ref<MyItem[]>([])
const loading = ref(true)
const error = ref('')

const reasons = ref<Record<number, string>>({})
const busy = ref<Record<number, boolean>>({})
const itemErrors = ref<Record<number, string>>({})
const photoMessages = ref<Record<number, string>>({})
const handoffMessages = ref<Record<number, string>>({})
const MINIMUM = 10

async function load() {
  try {
    items.value = await fetchMyItems()
  } catch (caught) {
    error.value = errorMessage(caught, t('myDeclarations.loadError'))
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
    itemErrors.value[item.id] = t('myDeclarations.photoCountError', { minimum, maximum: 6 })
    return
  }
  if (selected.some((file) => file.size > 5 * 1024 * 1024)) {
    itemErrors.value[item.id] = t('myDeclarations.photoSizeError')
    return
  }

  busy.value[item.id] = true
  try {
    const updated = await replaceItemPhotos(item.id, selected)
    items.value = items.value.map((entry) => entry.id === item.id
      ? { ...entry, ...updated, adminFeedback: null }
      : entry)
    form.reset()
    photoMessages.value[item.id] = t('myDeclarations.photoSuccess')
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught)
  } finally {
    busy.value[item.id] = false
  }
}

async function recordOutcome(item: MyItem, outcome: HandoffOutcome) {
  itemErrors.value[item.id] = ''
  handoffMessages.value[item.id] = ''
  busy.value[item.id] = true
  try {
    const updated = await recordHandoffOutcome(item.id, outcome)
    item.status = updated.itemStatus
    handoffMessages.value[item.id] = t(
      outcome === 'RETURNED' ? 'handoff.returnedNotice' : 'handoff.reopenedNotice',
    )
  } catch (caught) {
    itemErrors.value[item.id] = errorMessage(caught, t('handoff.error'))
  } finally {
    busy.value[item.id] = false
  }
}

const formatDate = (v: string) =>
  new Date(v).toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <section>
    <h1>{{ t('myDeclarations.title') }}</h1>
    <p class="page-intro">{{ t('myDeclarations.intro') }}</p>

    <p v-if="loading" class="loading" role="status">{{ t('myDeclarations.loading') }}</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">
      {{ t('myDeclarations.empty') }}
      <RouterLink to="/declare">{{ t('declareForm.title') }}</RouterLink>.
    </p>

    <article v-for="item in items" :key="item.id" class="card">
      <div class="card-header">
        <h2>{{ item.title }}</h2>
        <StatusBadge :status="item.status" />
      </div>
      <p class="card-meta">
        {{ t(item.type === 'FOUND' ? 'declareForm.foundLabel' : 'declareForm.lostLabel') }}
        · {{ item.category }} · {{ formatDate(item.itemDate) }}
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
        <strong>{{ t('myDeclarations.privateDetail') }}</strong> {{ item.privateNote }}
      </p>

      <p v-if="item.adminFeedback" class="notice notice-error">
        <strong>{{ t('myDeclarations.correctionAsked') }}</strong> {{ item.adminFeedback }}
      </p>

      <p v-if="itemErrors[item.id]" class="notice notice-error">{{ itemErrors[item.id] }}</p>
      <p v-if="photoMessages[item.id]" role="status">{{ photoMessages[item.id] }}</p>
      <p v-if="handoffMessages[item.id]" class="notice notice-success">
        {{ handoffMessages[item.id] }}
      </p>
      <div v-if="item.type === 'FOUND' && item.status === 'CLAIMED'">
        <p class="notice notice-info">{{ t('handoff.prompt') }}</p>
        <div class="button-row">
          <button type="button" :disabled="busy[item.id]" @click="recordOutcome(item, 'RETURNED')">
            {{ busy[item.id] ? t('handoff.saving') : t('handoff.returned') }}
          </button>
          <button
            type="button"
            class="secondary"
            :disabled="busy[item.id]"
            @click="recordOutcome(item, 'NOT_RETURNED')"
          >
            {{ t('handoff.notReturned') }}
          </button>
        </div>
      </div>

      <form v-if="item.status === 'PENDING' || item.status === 'TO_CORRECT'"
            @submit.prevent="replacePhotos(item, $event)">
        <label class="field">
          <span>{{ t('myDeclarations.replacePhotos') }}</span>
          <input name="photos" type="file" accept="image/jpeg,image/png,image/webp"
                 multiple required :disabled="busy[item.id]" />
          <span class="hint">
            {{ t(item.type === 'FOUND' ? 'myDeclarations.foundPhotoHint' : 'myDeclarations.lostPhotoHint') }}
            {{ t('myDeclarations.photoLimitHint') }}
          </span>
        </label>
        <button type="submit" :disabled="busy[item.id]">{{ t('myDeclarations.replacePhotosButton') }}</button>
      </form>

      <!-- A claimed object cannot be withdrawn: the backend answers 409, so
           the control is not offered. A recovered object can be withdrawn. -->
      <template v-if="item.status !== 'CLAIMED'">
        <label class="field">
          <span>{{ t('myDeclarations.withdraw') }}</span>
          <input v-model="reasons[item.id]" maxlength="1000"
                 :placeholder="t('myDeclarations.withdrawPlaceholder')" />
          <span class="hint">{{ t('myDeclarations.minimumCharacters', { minimum: MINIMUM }) }}</span>
        </label>
        <button type="button" class="danger"
                :disabled="busy[item.id] || (reasons[item.id] ?? '').trim().length < MINIMUM"
                @click="withdraw(item)">
          {{ t('myDeclarations.withdrawButton') }}
        </button>
      </template>
    </article>
  </section>
</template>
