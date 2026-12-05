<script setup lang="ts">
import { computed } from 'vue'
import type { ClaimStatus, ItemStatus } from '@/api/types'

const props = defineProps<{ status: ClaimStatus | ItemStatus }>()

// The backend's enum values are shouty and underscored. Readers get a sentence
// instead, while the value itself stays the single source of truth: nothing
// here decides anything, it only renames.
const LABELS: Record<string, string> = {
  PENDING: 'Awaiting review',
  INFO_REQUESTED: 'Details requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  VALIDATED: 'Published',
  TO_CORRECT: 'Needs correction',
  CLAIMED: 'Handed over',
  RECOVERED: 'Recovered',
  ARCHIVED: 'Archived',
  DELETED: 'Deleted',
}

const label = computed(() => LABELS[props.status] ?? props.status)

// Colour comes from a class in main.css, keyed by the status in lower case.
const className = computed(() => `badge badge-${props.status.toLowerCase()}`)
</script>

<template>
  <!-- The word carries the meaning, the colour only reinforces it: a reader
       who cannot distinguish the hues still gets the whole message. -->
  <span :class="className">{{ label }}</span>
</template>
