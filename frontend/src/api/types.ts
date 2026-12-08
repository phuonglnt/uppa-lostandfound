// The shapes the backend actually returns. Written by hand rather than
// generated, so a mismatch shows up as a type error here instead of as
// undefined on screen.

export type UserRole = 'STUDENT' | 'ADMIN'

export type ClaimStatus = 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED'

export type ItemStatus =
  'PENDING' | 'VALIDATED' | 'TO_CORRECT' | 'CLAIMED' | 'RECOVERED' | 'ARCHIVED' | 'DELETED'

export interface AuthUser {
  id: number
  email: string
  role: UserRole
}

export interface LoginResponse {
  access_token: string
  user: AuthUser
}

// Both register and verify answer with nothing but a sentence to display.
export interface MessageResponse {
  message: string
}

// One row of GET /api/claims/mine
export interface MyClaim {
  id: number
  itemId: number
  itemTitle: string
  itemCategory: string
  itemType: 'LOST' | 'FOUND'
  status: ClaimStatus
  proofDescription: string
  adminQuestion: string | null
  claimantReply: string | null
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
}

// An item as the student browses it. Served by the other half of the project;
// locally it comes from the stand-in in local-dev/. Note what is absent:
// privateNote never reaches a student.
export interface ItemPhoto {
  url: string
  label: string | null
}

export interface Item {
  id: number
  title: string
  category: string
  description: string | null
  type: 'LOST' | 'FOUND'
  location: string | null
  itemDate: string
  status: ItemStatus
  createdAt: string
  photos: ItemPhoto[]
}

export interface ItemPage {
  items: Item[]
  total: number
  page: number
  pageSize: number
}

// The declarer's own view includes review feedback, their private note and reminder status.
export interface MyItem extends Item {
  adminFeedback: string | null
  reminderSent: boolean
  privateNote: string | null
}
