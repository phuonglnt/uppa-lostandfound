import { api } from './client'
import type { Item } from './types'

// Read-only access to the items the other half of the project owns. Our
// screens need the list because a student cannot claim an object they cannot
// see; declaring, editing and photo upload are not ours and are absent here
// on purpose.
//
// Locally these calls are answered by the stand-in in local-dev/, through the
// Vite proxy. Nothing in this file knows or cares.

export async function fetchItems(): Promise<Item[]> {
  const { data } = await api.get<Item[]>('/items')
  return data
}

export async function fetchItem(id: number): Promise<Item> {
  const { data } = await api.get<Item>(`/items/${id}`)
  return data
}
