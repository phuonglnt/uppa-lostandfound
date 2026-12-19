import { api } from './client'
import type { ClaimStatus, ItemStatus, MyClaim } from './types'

export type HandoffOutcome = 'RETURNED' | 'NOT_RETURNED'
export const HANDOFF_NOT_RETURNED_REASON =
  'The item was not handed over because ownership was not confirmed.'

export interface HandoffOutcomeResult {
  itemId: number
  itemStatus: ItemStatus
  claimStatus: ClaimStatus
  rejectionReason: string | null
}

// What POST /api/claims answers with: just enough to confirm the filing.
export interface CreatedClaim {
  id: number
  itemId: number
  status: ClaimStatus
  createdAt: string
}

// The claimant is never sent: the backend reads it from the token, so there is
// no field here for it and nothing a caller could put in its place.
export async function createClaim(itemId: number, proofDescription: string): Promise<CreatedClaim> {
  const { data } = await api.post<CreatedClaim>('/claims', {
    itemId,
    proofDescription,
  })
  return data
}

export async function fetchMyClaims(): Promise<MyClaim[]> {
  const { data } = await api.get<MyClaim[]>('/claims/mine')
  return data
}

export interface ClaimReplyResult {
  id: number
  status: ClaimStatus
  claimantReply: string
}

export async function replyToClaim(claimId: number, reply: string): Promise<ClaimReplyResult> {
  const { data } = await api.patch<ClaimReplyResult>(`/claims/${claimId}/reply`, { reply })
  return data
}

export async function recordHandoffOutcome(
  itemId: number,
  outcome: HandoffOutcome,
): Promise<HandoffOutcomeResult> {
  const { data } = await api.patch<HandoffOutcomeResult>(`/claims/items/${itemId}/outcome`, {
    outcome,
  })
  return data
}
