<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { errorMessage } from '@/api/client'
import { createItem } from '@/api/items'

const router = useRouter()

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
    <h1>Declare an object</h1>
    <p class="page-intro">
      A declaration is published once a member of the team has reviewed it.
    </p>

    <div class="card">
      <p v-if="error" class="notice notice-error">{{ error }}</p>

      <form @submit.prevent="submit">
        <div class="button-row" style="margin-bottom: 1.25rem">
          <button
            type="button"
            :class="type === 'FOUND' ? '' : 'secondary'"
            @click="type = 'FOUND'"
          >
            I found something
          </button>
          <button
            type="button"
            :class="type === 'LOST' ? '' : 'secondary'"
            @click="type = 'LOST'"
          >
            I lost something
          </button>
        </div>

        <label class="field">
          <span>What is it?</span>
          <input v-model.trim="title" required minlength="3" maxlength="255"
                 placeholder="Black leather wallet" />
        </label>

        <label class="field">
          <span>Category</span>
          <select v-model="category" required>
            <option value="" disabled>Choose one</option>
            <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
          </select>
        </label>

        <label class="field">
          <span>{{ type === 'FOUND' ? 'Where did you find it?' : 'Where did you lose it?' }}</span>
          <input v-model.trim="location" maxlength="255" placeholder="Main library, second floor" />
        </label>

        <label class="field">
          <span>{{ type === 'FOUND' ? 'When did you find it?' : 'When did you lose it?' }}</span>
          <input v-model="itemDate" type="date" required />
        </label>

        <label class="field">
          <span>Description</span>
          <textarea v-model.trim="description" maxlength="2000"
                    placeholder="Anything visible on the outside."></textarea>
        </label>

        <!-- Only for a found object, and the wording says why it is private:
             a declarer who writes everything in the public description leaves
             the admin nothing to check competing claims against. -->
        <label v-if="type === 'FOUND'" class="field">
          <span>A detail you keep to yourself</span>
          <textarea v-model.trim="privateNote" maxlength="2000"
                    placeholder="What was inside, a mark only the owner would know."></textarea>
          <span class="hint">
            Never shown publicly. The team uses it to decide between people who
            claim the same object, so keep it out of the description above.
          </span>
        </label>

        <label class="field">
          <span>Photos</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple
                 required @change="onFiles" />
          <span class="hint">
            {{ type === 'FOUND'
              ? 'At least two: the front and the back.'
              : 'At least one.' }}
            JPEG, PNG or WebP, up to 5 MB each.
          </span>
        </label>

        <div v-if="previews.length" class="button-row" style="margin-bottom: 1rem">
          <img v-for="p in previews" :key="p.url" :src="p.url" :alt="p.name"
               style="width:84px;height:84px;object-fit:cover;border-radius:6px;border:1px solid var(--color-border)" />
        </div>

        <p v-if="photos.length && !enoughPhotos" class="notice notice-error">
          {{ requiredPhotos }} photos are required, {{ photos.length }} selected.
        </p>

        <button type="submit" :disabled="submitting || !enoughPhotos">
          {{ submitting ? 'Sending…' : 'Submit for review' }}
        </button>
      </form>
    </div>
  </section>
</template>
