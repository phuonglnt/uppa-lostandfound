<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { errorMessage } from '@/api/client'
import { fetchItems } from '@/api/items'
import type { Item } from '@/api/types'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const items = ref<Item[]>([])
const loading = ref(true)
const error = ref('')

onMounted(async () => {
  try {
    items.value = await fetchItems()
  } catch (caught) {
    error.value = errorMessage(caught, 'Could not load the found items.')
  } finally {
    loading.value = false
  }
})

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
</script>

<template>
  <section>
    <h1>Found items</h1>
    <p class="page-intro">
      Recognise something? Open it and tell us what proves it is yours.
    </p>

    <!-- Searching and filtering by category belong to the other half of the
         project and will appear above this list. -->

    <p v-if="!auth.isAuthenticated" class="notice notice-info">
      <RouterLink to="/login">Sign in</RouterLink> to file a claim.
    </p>

    <p v-if="loading" class="loading" role="status">Loading…</p>
    <p v-else-if="error" class="notice notice-error">{{ error }}</p>
    <p v-else-if="items.length === 0" class="empty">
      Nothing has been handed in yet.
    </p>

    <div v-else class="card-grid">
      <article v-for="item in items" :key="item.id" class="card">
        <div class="card-header">
          <h2>{{ item.title }}</h2>
        </div>
        <p class="card-meta">
          {{ item.category }} · found {{ formatDate(item.itemDate) }}
          <template v-if="item.location"> · {{ item.location }}</template>
        </p>
        <p v-if="item.description">{{ item.description }}</p>

        <!-- Guarded in the router as well; hiding it here just avoids
             offering an action that would bounce to the login form. -->
        <RouterLink v-if="auth.isAuthenticated" :to="`/items/${item.id}/claim`">
          <button type="button">This is mine</button>
        </RouterLink>
      </article>
    </div>
  </section>
</template>
