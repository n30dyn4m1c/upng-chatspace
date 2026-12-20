import { lazy, Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AdminGate from './AdminGate'

const state = vi.hoisted(() => ({
  user: null as null | { uid: string; handle: string; email: string },
  isAdmin: false
}))
vi.mock('../context/UserContext', () => ({ useUser: () => state }))

afterEach(cleanup)

function renderAdminRoute() {
  // Stands in for `lazy(() => import('./pages/Admin'))`: the spy shows whether
  // the admin chunk would have been requested at all
  const loadChunk = vi.fn(async () => ({ default: () => <p>admin console</p> }))
  const LazyAdmin = lazy(loadChunk)
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route
          path="/admin"
          element={
            <AdminGate>
              <Suspense fallback={<p>loading</p>}>
                <LazyAdmin />
              </Suspense>
            </AdminGate>
          }
        />
        <Route path="/terminal" element={<p>terminal</p>} />
        <Route path="/login" element={<p>login</p>} />
      </Routes>
    </MemoryRouter>
  )
  return loadChunk
}

const someone = { uid: 'u1', handle: 'Silent_Kapul_42', email: 'a@upng.ac.pg' }

describe('AdminGate', () => {
  it('sends signed-out visitors to the login screen without loading the chunk', () => {
    state.user = null
    state.isAdmin = false
    const loadChunk = renderAdminRoute()
    expect(screen.getByText('login')).toBeInTheDocument()
    expect(screen.queryByText('admin console')).not.toBeInTheDocument()
    expect(loadChunk).not.toHaveBeenCalled()
  })

  it('sends a non-admin back to the chat without loading the chunk', () => {
    state.user = someone
    state.isAdmin = false
    const loadChunk = renderAdminRoute()
    expect(screen.getByText('terminal')).toBeInTheDocument()
    expect(screen.queryByText('admin console')).not.toBeInTheDocument()
    expect(loadChunk).not.toHaveBeenCalled()
  })

  it('renders the console for an admin', async () => {
    state.user = someone
    state.isAdmin = true
    const loadChunk = renderAdminRoute()
    expect(await screen.findByText('admin console')).toBeInTheDocument()
    expect(loadChunk).toHaveBeenCalledTimes(1)
  })
})
