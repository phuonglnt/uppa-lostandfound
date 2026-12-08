import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useAuthStore } from '@/stores/auth'

// Per-route requirements, read by the global guard below.
declare module 'vue-router' {
  interface RouteMeta {
    // Needs somebody signed in.
    requiresAuth?: boolean
    // Needs an administrator. Implies requiresAuth.
    requiresAdmin?: boolean
    // Only for visitors who are NOT signed in, such as the login form.
    guestOnly?: boolean
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },

    // --- Authentication ------------------------------------------------
    {
      path: '/register',
      name: 'register',
      component: () => import('../views/RegisterView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
      meta: { guestOnly: true },
    },
    {
      // Target of the link in the activation email. Not guestOnly: somebody
      // who is already signed in on another account may still click an old
      // link, and the backend decides what that means, not the router.
      path: '/verify',
      name: 'verify',
      component: () => import('../views/VerifyView.vue'),
    },

    // --- Claims --------------------------------------------------------
    {
      path: '/items/:id/claim',
      name: 'claim-item',
      component: () => import('../views/ClaimItemView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/my-claims',
      name: 'my-claims',
      component: () => import('../views/MyClaimsView.vue'),
      meta: { requiresAuth: true },
    },

    // --- Administration ------------------------------------------------
    {
      path: '/admin',
      name: 'admin',
      component: () => import('../views/AdminView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/admin/users',
      name: 'admin-users',
      component: () => import('../views/AdminUsersView.vue'),
      meta: { requiresAdmin: true },
    },
    {
      path: '/admin/items/:id/claims',
      name: 'admin-item-claims',
      component: () => import('../views/AdminItemClaimsView.vue'),
      meta: { requiresAdmin: true },
    },

    // --- Items ---------------------------------------------------------
    {
      path: '/declare',
      name: 'declare',
      component: () => import('../views/DeclareItemView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/my-items',
      name: 'my-items',
      component: () => import('../views/MyItemsView.vue'),
      meta: { requiresAuth: true },
    },

    {
      path: '/about',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
    },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  // On a cold load the token is in localStorage but the user is not, so the
  // role is unknown until /api/auth/me answers. Awaiting it here means a
  // signed-in administrator who types /admin straight into the address bar is
  // not bounced to the login screen.
  await auth.restore()

  if (to.meta.requiresAdmin && !auth.isAdmin) {
    // A signed-in student gets the home page rather than the login form:
    // signing in again would not make them an administrator. This mirrors the
    // 403 the backend answers, as opposed to a 401.
    return auth.isAuthenticated
      ? { name: 'home' }
      : { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    // Remember where they were going, so LoginView can send them back there.
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.meta.guestOnly && auth.isAuthenticated) {
    return { name: 'home' }
  }

  // This guard is convenience, not security. Everything it protects is also
  // protected by JwtAuthGuard and RolesGuard on the server, which is what
  // actually matters: anybody can edit the JavaScript running in their own
  // browser, nobody can forge a signature.
  return true
})

export default router
