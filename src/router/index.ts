import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/about-us',
    },
    {
      path: '/about-us',
      name: 'anhcuoi',
      component: () => import('../views/AnhCuoiView.vue'),
    },
  ],
})

export default router
