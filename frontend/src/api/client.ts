import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'

// Relative on purpose. The Vite dev server proxies /api to the backend, and in
// production the same origin serves both, so there is no host to configure and
// no CORS to allow.
export const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

const TOKEN_KEY = 'uppa_lf_token'

// localStorage rather than a variable, so a page reload does not sign the
// student out. The trade-off is that any script running on the page can read
// it: the stronger answer is an httpOnly cookie, which the browser never
// exposes to JavaScript, but that needs CSRF protection on the backend and is
// a change to the API, not to this file.
export function readToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function writeToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

// Attaching the header here, once, is the whole point of a shared instance:
// no screen has to remember to authenticate its own requests.
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = readToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Called by the auth store, which owns what "signed out" means. The client
// cannot import the store itself: the store imports the client, and the two
// importing each other would be a cycle.
let onUnauthenticated: (() => void) | null = null

export function setUnauthenticatedHandler(handler: () => void): void {
  onUnauthenticated = handler
}

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    // 401 means the token is missing, invalid or expired, so the stored one is
    // worthless and the session has to end.
    //
    // 403 is deliberately left alone: the token is perfectly valid, the
    // student simply is not an administrator. Signing them out there would
    // bounce them to the login screen, where signing in again changes nothing
    // and the loop repeats.
    if (error.response?.status === 401) {
      onUnauthenticated?.()
    }
    return Promise.reject(error)
  },
)

// Turns an axios failure into the sentence the backend sent. Nest puts a
// string in `message` for a thrown exception and an array of strings when the
// ValidationPipe rejected the body, so both shapes have to be handled.
export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as { message?: string | string[] } | undefined)
      ?.message
    if (Array.isArray(message)) {
      return message.join(' ')
    }
    if (typeof message === 'string') {
      return message
    }
    // No response at all: the request never reached the server.
    if (!error.response) {
      return 'Cannot reach the server. Is the backend running?'
    }
  }
  return fallback
}
