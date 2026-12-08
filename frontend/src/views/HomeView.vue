<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { errorMessage } from '@/api/client'
import { fetchItems } from '@/api/items'
import type { Item } from '@/api/types'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const items = ref<Item[]>([])
const loading = ref(true)
const error = ref('')

const q = ref('')
const category = ref('')
const type = ref<'' | 'LOST' | 'FOUND'>('')

const CATEGORIES = [
  'wallet', 'keys', 'phone', 'bags', 'clothes',
  'electronics', 'papers', 'other',
]

async function load() {
  loading.value = true
  error.value = ''
  try {
    items.value = await fetchItems({
      q: q.value || undefined,
      category: category.value || undefined,
      type: type.value || undefined,
    })
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load the catalogue.')
  } finally {
    loading.value = false
  }
}

onMounted(load)

// The dropdowns apply at once; the text box waits for the form to be
// submitted, so a search is not re-run on every keystroke.
watch([category, type], load)

const formatDate = (v: string) =>
  new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
</script>

<template>
  <section>
    <h1>Lost and found</h1>
    <p class="page-intro">
      Recognise something? Open it and tell us what proves it is yours.
    </p>

    <form class="card" @submit.prevent="load">
      <div class="button-row">
        <input v-model.trim="q" type="search" placeholder="Search a word in the title or description"
               style="flex:1 1 16rem" />
        <select v-model="category" style="flex:0 1 10rem">
          <option value="">Any category</option>
          <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
        </select>
        <select v-model="type" style="flex:0 1 9rem">
          <option value="">Lost and found</option>
          <option value="FOUND">Found objects</option>
          <option value="LOST">Lost objects</option>
        </select>
        <button type="submit">Search</button>
      </div>
    </form>

    <p v-if="!auth.isAuthenticated" class="notice notice-info">
      <RouterLink to="/login">Sign in</RouterLink> to declare an object or file a claim.
    </p>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">Nothing matches that search.</p>

    <div v-else class="card-grid">
      <article v-for="item in items" :key="item.id" class="card">
        <img v-if="item.photos[0]" :src="item.photos[0].url" :alt="item.title"
             style="width:100%;height:150px;object-fit:cover;border-radius:6px;margin-bottom:0.6rem" />
        <div class="card-header">
          <h2>{{ item.title }}</h2>
          <span class="badge" :class="item.type === 'FOUND' ? 'badge-validated' : 'badge-pending'">
            {{ item.type === 'FOUND' ? 'Found' : 'Lost' }}
          </span>
        </div>
        <p class="card-meta">
          {{ item.category }} · {{ formatDate(item.itemDate) }}
          <template v-if="item.location"> · {{ item.location }}</template>
        </p>
        <p v-if="item.description">{{ item.description }}</p>

        <!-- Only a found object can be claimed: a lost notice is someone
             looking for their own property. -->
        <RouterLink v-if="auth.isAuthenticated && item.type === 'FOUND'"
                    :to="`/items/${item.id}/claim`">
          <button type="button">This is mine</button>
        </RouterLink>
      </article>
    </div>
  </section>
</template>
