<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { errorMessage } from '@/api/client'
import { createItem } from '@/api/items'

const router = useRouter()
const { t } = useI18n()

const type = ref<'FOUND' | 'LOST'>('FOUND')
const title = ref('')
const category = ref('')
const location = ref('')
const itemDate = ref(new Date().toISOString().slice(0, 10))
const description = ref('')
const privateNote = ref('')
const photos = ref<File[]>([])
const error = ref('')
const submitting = ref(false)

const CATEGORIES = [
  'wallet', 'keys', 'phone', 'bags', 'clothes',
  'electronics', 'papers', 'other',
]

// A found object needs both sides photographed, which is what lets an admin
// tell two similar wallets apart. A lost one needs a single picture: the
// owner no longer has the object in hand.
const requiredPhotos = computed(() => (type.value === 'FOUND' ? 2 : 1))
const enoughPhotos = computed(() => photos.value.length >= requiredPhotos.value)

// Previews come from object URLs, which the browser builds from the file
// already in memory: nothing is uploaded until the form is submitted.
const previews = computed(() =>
  photos.value.map((file) => ({ name: file.name, url: URL.createObjectURL(file) })),
)

function onFiles(event: Event) {
  const input = event.target as HTMLInputElement
  photos.value = Array.from(input.files ?? [])
}

async function submit() {
  error.value = ''
  submitting.value = true
  try {
    await createItem(
      {
        title: title.value,
        category: category.value,
        type: type.value,
        itemDate: itemDate.value,
        description: description.value || undefined,
        location: location.value || undefined,
        // Only sent for a found object: on a lost declaration there is
        // nothing to cross-check claims against.
        privateNote: type.value === 'FOUND' ? privateNote.value || undefined : undefined,
      },
      photos.value,
    )
    await router.push({ name: 'my-items' })
  } catch (caught) {
    error.value = errorMessage(caught)
    submitting.value = false
  }
}
</script>

<template>
  <section>
    <h1>{{ t('declareForm.title') }}</h1>
    <p class="page-intro">{{ t('declareForm.intro') }}</p>

    <div class="card">
      <p v-if="error" class="notice notice-error">{{ error }}</p>

      <form @submit.prevent="submit">
        <div class="button-row" style="margin-bottom: 1.25rem">
          <button
            type="button"
            :class="type === 'FOUND' ? '' : 'secondary'"
            @click="type = 'FOUND'"
          >
            {{ t('declareForm.foundAction') }}
          </button>
          <button
            type="button"
            :class="type === 'LOST' ? '' : 'secondary'"
            @click="type = 'LOST'"
          >
            {{ t('declareForm.lostAction') }}
          </button>
        </div>

        <label class="field">
          <span>{{ t('declareForm.titleLabel') }}</span>
          <input v-model.trim="title" required minlength="3" maxlength="255"
                 :placeholder="t('declareForm.titlePlaceholder')" />
        </label>

        <label class="field">
          <span>{{ t('declareForm.category') }}</span>
          <select v-model="category" required>
            <option value="" disabled>{{ t('declareForm.chooseCategory') }}</option>
            <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
          </select>
        </label>

        <label class="field">
          <span>{{ t(type === 'FOUND' ? 'declareForm.whereFound' : 'declareForm.whereLost') }}</span>
          <input v-model.trim="location" maxlength="255"
                 :placeholder="t('declareForm.locationPlaceholder')" />
        </label>

        <label class="field">
          <span>{{ t(type === 'FOUND' ? 'declareForm.whenFound' : 'declareForm.whenLost') }}</span>
          <input v-model="itemDate" type="date" required />
        </label>

        <label class="field">
          <span>{{ t('declareForm.description') }}</span>
          <textarea v-model.trim="description" maxlength="2000"
                    :placeholder="t('declareForm.descriptionPlaceholder')"></textarea>
        </label>

        <!-- Only for a found object, and the wording says why it is private:
             a declarer who writes everything in the public description leaves
             the admin nothing to check competing claims against. -->
        <label v-if="type === 'FOUND'" class="field">
          <span>{{ t('declareForm.privateNote') }}</span>
          <textarea v-model.trim="privateNote" maxlength="2000"
                    :placeholder="t('declareForm.privateNotePlaceholder')"></textarea>
          <span class="hint">
            {{ t('declareForm.privateNoteHint') }}
          </span>
        </label>

        <label class="field">
          <span>{{ t('declareForm.photos') }}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple
                 required @change="onFiles" />
          <span class="hint">
            {{ t(type === 'FOUND' ? 'declareForm.foundPhotoHint' : 'declareForm.lostPhotoHint') }}
            {{ t('declareForm.photoFormatHint') }}
          </span>
        </label>

        <div v-if="previews.length" class="button-row" style="margin-bottom: 1rem">
          <img v-for="p in previews" :key="p.url" :src="p.url" :alt="p.name"
               style="width:84px;height:84px;object-fit:cover;border-radius:6px;border:1px solid var(--color-border)" />
        </div>

        <p v-if="photos.length && !enoughPhotos" class="notice notice-error">
          {{ t('declareForm.photoCountError', { required: requiredPhotos, selected: photos.length }) }}
        </p>

        <button type="submit" :disabled="submitting || !enoughPhotos">
          {{ t(submitting ? 'declareForm.sending' : 'declareForm.submit') }}
        </button>
      </form>
    </div>
  </section>
</template>
