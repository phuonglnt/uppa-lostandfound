import { api } from './client'
import type { Item, ItemPage, MyItem } from './types'

export interface ItemFilters {
  q?: string
  category?: string
  type?: 'LOST' | 'FOUND'
}

export async function fetchItems(filters: ItemFilters = {}): Promise<Item[]> {
  // Empty strings are dropped rather than sent: "?q=" would reach the backend
  // as a filter on the empty string instead of as no filter at all.
  const params = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value),
  )
  const { data } = await api.get<Item[]>('/items', { params })
  return data
}

export async function fetchItem(id: number): Promise<Item> {
  const { data } = await api.get<Item>(`/items/${id}`)
  return data
}

export async function fetchItemPage(filters: ItemFilters, page: number): Promise<ItemPage> {
  const { data } = await api.get<ItemPage | Item[]>('/items', { params: { ...filters, page } })
  if (!Array.isArray(data)) return data

  const pageSize = 20
  const start = (page - 1) * pageSize
  return {
    items: data.slice(start, start + pageSize),
    total: data.length,
    page,
    pageSize,
  }
}

export async function fetchMyItems(): Promise<MyItem[]> {
  const { data } = await api.get<MyItem[]>('/items/mine')
  return data
}

export interface NewItem {
  title: string
  category: string
  type: 'LOST' | 'FOUND'
  itemDate: string
  description?: string
  location?: string
  privateNote?: string
}

export async function createItem(
  item: NewItem,
  photos: File[],
): Promise<Item> {
  // FormData, not JSON: files cannot travel in a JSON body. The Content-Type
  // header is deliberately left for the browser to set, because it has to
  // include the multipart boundary, which we cannot know here.
  const form = new FormData()
  for (const [key, value] of Object.entries(item)) {
    if (value) form.append(key, value)
  }
  for (const photo of photos) {
    form.append('photos', photo)
  }

  const { data } = await api.post<Item>('/items', form, {
    headers: { 'Content-Type': undefined },
  })
  return data
}

export async function replaceItemPhotos(id: number, photos: File[]): Promise<Item> {
  const form = new FormData()
  for (const photo of photos) form.append('photos', photo)
  const { data } = await api.patch<Item>(`/items/${id}/photos`, form, {
    headers: { 'Content-Type': undefined },
  })
  return data
}

export async function deleteItem(id: number, reason: string) {
  const { data } = await api.delete(`/items/${id}`, { data: { reason } })
  return data
}
