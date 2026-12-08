import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../client'
import { fetchItemPage } from '../items'
import type { Item } from '../types'

const item: Item = {
  id: 1,
  title: 'Wallet',
  category: 'wallet',
  description: null,
  type: 'FOUND',
  location: null,
  itemDate: '2026-12-01',
  status: 'VALIDATED',
  createdAt: '2026-12-01T00:00:00.000Z',
  photos: [],
}

describe('fetchItemPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('adapts an unpaged array response from the local development API', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValueOnce({ data: [item] } as never)

    await expect(fetchItemPage({ type: 'FOUND' }, 1)).resolves.toEqual({
      items: [item],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    expect(get).toHaveBeenCalledWith('/items', { params: { type: 'FOUND', page: 1 } })
  })

  it('passes through the paginated backend response', async () => {
    const page = { items: [item], total: 1, page: 1, pageSize: 20 }
    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: page } as never)

    await expect(fetchItemPage({}, 1)).resolves.toEqual(page)
  })
})
