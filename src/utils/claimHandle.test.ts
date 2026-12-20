import { describe, expect, it, vi } from 'vitest'
import { claimFreshHandle, HANDLE_ATTEMPTS } from './claimHandle'

const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' })

function drawFrom(...handles: string[]) {
  let i = 0
  return () => handles[i++ % handles.length]
}

describe('claimFreshHandle', () => {
  it('returns the first handle that can be claimed', async () => {
    const attempt = vi.fn().mockResolvedValue(undefined)
    await expect(claimFreshHandle(attempt, { draw: drawFrom('A_B_10') })).resolves.toBe('A_B_10')
    expect(attempt).toHaveBeenCalledTimes(1)
  })

  it('draws again when the rules refuse a taken handle', async () => {
    const attempt = vi.fn().mockRejectedValueOnce(denied()).mockResolvedValue(undefined)
    await expect(
      claimFreshHandle(attempt, { draw: drawFrom('Taken_X_10', 'Free_Y_11') })
    ).resolves.toBe('Free_Y_11')
    expect(attempt.mock.calls.map((c) => c[0])).toEqual(['Taken_X_10', 'Free_Y_11'])
  })

  it('never hands back the handle it was told to avoid', async () => {
    const attempt = vi.fn().mockResolvedValue(undefined)
    await expect(
      claimFreshHandle(attempt, { avoid: 'Old_A_10', draw: drawFrom('Old_A_10', 'New_B_11') })
    ).resolves.toBe('New_B_11')
  })

  it('gives up after a bounded number of collisions', async () => {
    const attempt = vi.fn().mockRejectedValue(denied())
    await expect(claimFreshHandle(attempt)).rejects.toMatchObject({ code: 'permission-denied' })
    expect(attempt).toHaveBeenCalledTimes(HANDLE_ATTEMPTS)
  })

  it('does not retry errors that are not collisions', async () => {
    const attempt = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('x'), { code: 'unavailable' }))
    await expect(claimFreshHandle(attempt)).rejects.toMatchObject({ code: 'unavailable' })
    expect(attempt).toHaveBeenCalledTimes(1)
  })
})
