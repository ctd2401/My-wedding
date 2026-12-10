<template>
  <div class="app-content">
    <RouterView />
  </div>

  <div class="rotate-device-overlay" role="alert" aria-live="assertive">
    <div class="rotate-device-overlay__phone" aria-hidden="true">
      <span></span>
    </div>
    <h1>Vui lòng xoay ngang điện thoại</h1>
    <p>Trang thiệp cưới chỉ hiển thị khi điện thoại ở chế độ ngang.</p>
  </div>
</template>

<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<style scoped>
.rotate-device-overlay {
  display: none;
}

@media (orientation: portrait) and (hover: none) and (pointer: coarse) {
  .app-content {
    display: none;
  }

  .rotate-device-overlay {
    position: fixed;
    z-index: 10000;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    box-sizing: border-box;
    padding: 2rem;
    text-align: center;
    color: #fffaf4;
    background:
      radial-gradient(circle at top, rgb(180 140 96 / 28%), transparent 42%),
      #312a29;
  }

  .rotate-device-overlay h1 {
    margin: 0;
    font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
    font-size: clamp(1.45rem, 7vw, 2.2rem);
    font-weight: 400;
  }

  .rotate-device-overlay p {
    max-width: 22rem;
    margin: 0;
    font-size: clamp(0.95rem, 4vw, 1.1rem);
    line-height: 1.6;
  }

  .rotate-device-overlay__phone {
    position: relative;
    width: 78px;
    height: 132px;
    margin-bottom: 0.75rem;
    border: 4px solid #fffaf4;
    border-radius: 12px;
    animation: rotate-phone 1.8s ease-in-out infinite;
  }

  .rotate-device-overlay__phone::before {
    content: "";
    position: absolute;
    top: 7px;
    left: 50%;
    width: 18px;
    height: 3px;
    border-radius: 999px;
    background: #fffaf4;
    transform: translateX(-50%);
  }

  .rotate-device-overlay__phone span {
    position: absolute;
    right: 50%;
    bottom: 7px;
    width: 10px;
    height: 10px;
    border: 2px solid #fffaf4;
    border-radius: 50%;
    transform: translateX(50%);
  }

  @keyframes rotate-phone {
    0%,
    20% {
      transform: rotate(0deg);
    }
    55%,
    85% {
      transform: rotate(-90deg);
    }
    100% {
      transform: rotate(-90deg);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .rotate-device-overlay__phone {
    animation: none;
  }
}
</style>
