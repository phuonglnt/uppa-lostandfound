<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ClaimStatus, ItemStatus } from '@/api/types'

const props = defineProps<{ status: ClaimStatus | ItemStatus | 'FOUND' | 'LOST' }>()

const { t } = useI18n()

// The backend's enum values are shouty and underscored; readers get a
// sentence in their own language. The value itself stays the single source
// of truth: nothing here decides anything, it only renames.
const label = computed(() => t(`status.${props.status}`))

// Colour comes from a class in main.css, keyed by the status in lower case.
const className = computed(() => `badge badge-${props.status.toLowerCase()}`)
</script>

<template>
  <!-- The word carries the meaning, the colour only reinforces it: a reader
       who cannot distinguish the hues still gets the whole message. -->
  <span :class="className">{{ label }}</span>
</template>
