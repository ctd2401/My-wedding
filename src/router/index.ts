import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'anhcuoi',
      component: () => import('../views/AnhCuoiView.vue'),
    },
    {
      path: '/wedding',
      redirect: '/',
    },
    {
      path: '/about-us',
      component: () => import('../views/AnhCuoiView.vue'),
      beforeEnter: () => {
        if (typeof window === 'undefined') {
          return '/'
        }

        const hostname = window.location.hostname.toLowerCase()
        if (hostname === 'duychienbichhang.site' || hostname === 'www.duychienbichhang.site') {
          window.location.replace('https://wedding.duychienbichhang.site/')
          return false
        }

        return '/'
      },
    },
  ],
})

export default router
