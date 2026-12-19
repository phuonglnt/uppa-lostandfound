import { api } from './client'
import type { ClaimStatus, ItemStatus } from './types'

// One row of the moderation queue. Unlike the student-facing item, this one
// carries privateNote and the author's address: these endpoints are behind
// RolesGuard, and the admin screens are the only place either may appear.
export interface ModerationItem {
  id: number
  title: string
  category: string
  description: string | null
  type: 'LOST' | 'FOUND'
  location: string | null
  itemDate: string
  privateNote: string | null
  status: ItemStatus
  adminFeedback: string | null
  authorId: number
  authorEmail: string
  createdAt: string
}

export interface AdminClaim {
  id: number
  status: ClaimStatus
  proofDescription: string
  adminQuestion: string | null
  claimantReply: string | null
  rejectionReason: string | null
  claimantId: number
  claimantEmail: string
  createdAt: string
}

export interface ItemClaims {
  item: {
    id: number
    title: string
    type: 'LOST' | 'FOUND'
    status: ItemStatus
    privateNote: string | null
  }
  claims: AdminClaim[]
}

export async function fetchModerationQueue(status: ItemStatus): Promise<ModerationItem[]> {
  const { data } = await api.get<ModerationItem[]>('/admin/items', {
    params: { status },
  })
  return data
}

export async function validateItem(itemId: number) {
  const { data } = await api.patch(`/admin/items/${itemId}/validate`)
  return data
}

export async function requestCorrection(itemId: number, reason: string) {
  const { data } = await api.patch(`/admin/items/${itemId}/request-correction`, { reason })
  return data
}

export interface AdminItemUpdate {
  title: string
  category: string
  description: string
  location: string
  itemDate: string
  privateNote: string
}

export async function updateAdminItem(itemId: number, changes: AdminItemUpdate) {
  const { data } = await api.patch(`/admin/items/${itemId}`, changes)
  return data
}

export async function deleteAdminItem(itemId: number, reason: string) {
  const { data } = await api.delete(`/admin/items/${itemId}`, { data: { reason } })
  return data
}

export async function fetchItemClaims(itemId: number): Promise<ItemClaims> {
  const { data } = await api.get<ItemClaims>(`/admin/items/${itemId}/claims`)
  return data
}

export async function requestInfo(claimId: number, question: string) {
  const { data } = await api.patch(`/admin/claims/${claimId}/request-info`, {
    question,
  })
  return data
}

// No body: approving carries no arguments, and the consequences (closing the
// item, rejecting the rivals, emailing the finder's address) are all decided
// server side.
export async function approveClaim(claimId: number) {
  const { data } = await api.patch(`/admin/claims/${claimId}/approve`)
  return data
}

export async function rejectClaim(claimId: number, reason: string) {
  const { data } = await api.patch(`/admin/claims/${claimId}/reject`, {
    reason,
  })
  return data
}

export async function deleteAdminClaim(claimId: number) {
  const { data } = await api.delete(`/admin/claims/${claimId}`)
  return data
}

// One account as the moderation screens see it. The counts are the point:
// a list of names tells an administrator nothing, a rejection rate does.
export interface AdminUser {
  id: number
  email: string
  role: 'STUDENT' | 'ADMIN'
  isVerified: boolean
  createdAt: string
  claimsTotal: number
  claimsRejected: number
  itemsTotal: number
}

export interface UserWarning {
  id: number
  reason: string
  adminEmail: string
  createdAt: string
}

export async function fetchUsers(): Promise<AdminUser[]> {
  const { data } = await api.get<AdminUser[]>('/admin/users')
  return data
}

export async function fetchUserWarnings(userId: number): Promise<UserWarning[]> {
  const { data } = await api.get<UserWarning[]>(`/admin/users/${userId}/warnings`)
  return data
}

export async function warnUser(userId: number, reason: string) {
  const { data } = await api.post(`/admin/users/${userId}/warn`, { reason })
  return data
}
