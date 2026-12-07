import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  api,
  readToken,
  setUnauthenticatedHandler,
  writeToken,
} from '@/api/client'
import type { AuthUser, LoginResponse, MessageResponse } from '@/api/types'

export const useAuthStore = defineStore('auth', () => {
  // Seeded from localStorage so a reload does not look like a sign-out. The
  // user is not stored alongside it: see restore() below.
  const token = ref<string | null>(readToken())
  const user = ref<AuthUser | null>(null)
  const restoring = ref(false)

  const isAuthenticated = computed(() => token.value !== null && user.value !== null)
  const isAdmin = computed(() => user.value?.role === 'ADMIN')

  function setSession(payload: LoginResponse): void {
    token.value = payload.access_token
    user.value = payload.user
    writeToken(payload.access_token)
  }

  function clearSession(): void {
    token.value = null
    user.value = null
    writeToken(null)
  }

  async function register(email: string, password: string): Promise<string> {
    const { data } = await api.post<MessageResponse>('/auth/register', {
      email,
      password,
    })
    return data.message
  }

  async function verify(verificationToken: string): Promise<string> {
    const { data } = await api.post<MessageResponse>('/auth/verify', {
      token: verificationToken,
    })
    return data.message
  }

  async function login(email: string, password: string): Promise<void> {
    const { data } = await api.post<LoginResponse>('/auth/login', {
      email,
      password,
    })
    setSession(data)
  }

  function logout(): void {
    clearSession()
  }

  // Called once when the application starts. The token survives a reload but
  // the user object does not, and the role has to come from the server rather
  // than from anything the browser kept: a value read back out of localStorage
  // is a value the visitor could have edited. GET /api/auth/me answers from
  // the signed token, so the role it returns cannot be tampered with.
  async function restore(): Promise<void> {
    if (!token.value || user.value) {
      return
    }

    restoring.value = true
    try {
      const { data } = await api.get<AuthUser>('/auth/me')
      user.value = data
    } catch {
      // Expired or rejected: the response interceptor has already cleared the
      // session, and there is nothing for the visitor to do about it here.
      clearSession()
    } finally {
      restoring.value = false
    }
  }

  // Lets the api client end the session on any 401, from anywhere in the
  // application, without importing this store and creating a cycle.
  setUnauthenticatedHandler(clearSession)

  return {
    token,
    user,
    restoring,
    isAuthenticated,
    isAdmin,
    register,
    verify,
    login,
    logout,
    restore,
  }
})
