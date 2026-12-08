<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorMessage } from '@/api/client'
import { fetchItemPage } from '@/api/items'
import type { Item } from '@/api/types'
import StatusBadge from '@/components/StatusBadge.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { t, locale } = useI18n()

const items = ref<Item[]>([])
const loading = ref(true)
const error = ref('')

const page = ref(1)
const pageCount = ref(1)
let requestId = 0
const q = ref('')
const submittedQuery = ref('')
const category = ref('')
const type = ref<'' | 'LOST' | 'FOUND'>('')

const CATEGORIES = ['wallet', 'keys', 'phone', 'bags', 'clothes', 'electronics', 'papers', 'other']

async function load(targetPage = 1) {
  const currentRequest = ++requestId
  loading.value = true
  error.value = ''
  try {
    const result = await fetchItemPage({
      q: submittedQuery.value || undefined,
      category: category.value || undefined,
      type: type.value || undefined,
    }, targetPage)
    if (currentRequest !== requestId) return
    pageCount.value = Math.max(1, Math.ceil(result.total / result.pageSize))
    if (result.page > pageCount.value) {
      await load(pageCount.value)
      return
    }
    items.value = result.items
    page.value = result.page
  } catch (caught) {
    if (currentRequest === requestId) {
      error.value = errorMessage(caught, 'Could not load the catalogue.')
    }
  } finally {
    if (currentRequest === requestId) loading.value = false
  }
}

onMounted(() => load())

// The dropdowns apply at once; the text box waits for the form to be
// submitted, so a search is not re-run on every keystroke.
function search() {
  submittedQuery.value = q.value
  return load()
}

watch([category, type], () => load())

// The locale is passed in rather than left to the browser: a page shown in
// French that still prints "November 28" is only half translated.
const formatDate = (v: string) =>
  new Date(v).toLocaleDateString(locale.value, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
</script>

<template>
  <section>
    <h1>{{ t('home.title') }}</h1>
    <p class="page-intro">
      {{ t('home.intro') }}
    </p>

    <form class="card filter-bar" @submit.prevent="search">
      <div class="button-row">
        <input
          v-model.trim="q"
          type="search"
          :placeholder="t('home.search')"
          style="flex: 1 1 16rem"
        />
        <select v-model="category" style="flex: 0 1 12rem">
          <option value="">{{ t('home.anyCategory') }}</option>
          <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
        </select>
        <select v-model="type" style="flex: 0 1 12rem">
          <option value="">{{ t('home.both') }}</option>
          <option value="FOUND">{{ t('home.found') }}</option>
          <option value="LOST">{{ t('home.lost') }}</option>
        </select>
        <button type="submit">{{ t('home.searchButton') }}</button>
      </div>
    </form>

    <p v-if="!auth.isAuthenticated" class="notice notice-info">
      <RouterLink to="/login">{{ t('app.signIn') }}</RouterLink> {{ t('home.signInToAct') }}
    </p>

    <p v-if="loading" class="loading" role="status">{{ t('home.loading') }}</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">{{ t('home.empty') }}</p>

    <div v-else class="card-grid">
      <article v-for="item in items" :key="item.id" class="card">
        <img
          v-if="item.photos[0]"
          :src="item.photos[0].url"
          :alt="item.title"
          style="
            width: 100%;
            height: 150px;
            object-fit: cover;
            border-radius: 6px;
            margin-bottom: 0.6rem;
          "
        />
        <div class="card-header">
          <h2>{{ item.title }}</h2>
          <StatusBadge :status="item.type" />
        </div>
        <p class="card-meta">
          {{ item.category }} · {{ formatDate(item.itemDate) }}
          <template v-if="item.location"> · {{ item.location }}</template>
        </p>
        <p v-if="item.description">{{ item.description }}</p>

        <RouterLink v-if="auth.isAuthenticated" :to="`/items/${item.id}/claim`">
          <button type="button">
            {{ t(item.type === 'FOUND' ? 'home.claim' : 'home.foundIt') }}
          </button>
        </RouterLink>
      </article>
    </div>

    <nav
      v-if="!loading && !error && pageCount > 1"
      class="button-row"
      :aria-label="t('home.pagination')"
    >
      <button type="button" :disabled="page === 1" @click="load(page - 1)">
        {{ t('home.previous') }}
      </button>
      <span aria-live="polite">{{ t('home.page', { page, pageCount }) }}</span>
      <button type="button" :disabled="page >= pageCount" @click="load(page + 1)">
        {{ t('home.next') }}
      </button>
    </nav>
  </section>
</template>
