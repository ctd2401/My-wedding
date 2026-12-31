<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import Flipbook from "flipbook-vue";
import invitationCover from "@/assets/thiepcuoi/cover.png";
import invitationLeft from "@/assets/thiepcuoi/left.png";
import invitationRight from "@/assets/thiepcuoi/right.png";
import groomQr from "@/assets/qr/qr_nhatrai.jpg";
import brideQr from "@/assets/qr/qr_nhagai.jpg";

type InvitationFlipbookHandle = {
  page: number;
  flipLeft(): unknown;
  flipRight(): unknown;
};

type WeddingWish = {
  id: string;
  name: string;
  message: string;
  createdAt: string;
};

type WeddingSide = "groom" | "bride";

const photos = Object.entries(
  import.meta.glob<string>("@/assets/anhcuoi/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  })
)
  .sort(([first], [second]) => first.localeCompare(second))
  .map(([, image]) => image);
const thankYouPhotos = Object.entries(
  import.meta.glob<string>("@/assets/camon/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  })
)
  .sort(([first], [second]) => first.localeCompare(second))
  .map(([, image]) => image);
const loadedPhotos = new Set<string>();
const photoLoadPromises = new Map<string, Promise<boolean>>();

const musicTracks = Object.entries(
  import.meta.glob<string>("@/assets/nhacnen/*.{aac,m4a,mp3,ogg,wav}", {
    eager: true,
    import: "default",
    query: "?url",
  })
)
  .sort(([first], [second]) => first.localeCompare(second))
  .map(([path, url]) => ({
    url,
    name:
      path
        .split("/")
        .pop()
        ?.replace(/\.[^.]+$/, "") ?? "Nhạc nền",
  }));

const currentIndex = ref(0);
const slideshowBatch = computed(() => {
  if (!photos.length) return [];
  const firstIndex = Math.floor(currentIndex.value / 3) * 3;
  const batch = photos.slice(firstIndex, firstIndex + 3);
  if (batch.length < 3) {
    batch.push(...photos.slice(0, 3 - batch.length));
  }
  return batch;
});
const photoAdvancing = ref(false);
const slideshowDragStart = ref<number | null>(null);
const thankYouIndex = ref(0);
const thankYouPhoto = computed(() => thankYouPhotos[thankYouIndex.value]);
const thankYouAdvancing = ref(false);
const currentMusicIndex = ref(0);
const currentMusic = computed(() => musicTracks[currentMusicIndex.value]);
const audioPlayer = ref<HTMLAudioElement | null>(null);
const isMusicPlaying = ref(false);
const musicMessage = ref("");
const wishDialog = ref<HTMLDialogElement | null>(null);
const wishName = ref("");
const wishMessage = ref("");
const wishError = ref("");
const isSubmittingWish = ref(false);
const showWishButton = ref(false);
const wishes = ref<WeddingWish[]>([]);
const currentWishIndex = ref(0);
const currentWish = computed(() => wishes.value[currentWishIndex.value]);
const invitationPanels = [invitationCover, invitationLeft, invitationRight] as const;
// The package documents a null cover placeholder but omits it from its type.
const invitationPages = ([null, ...invitationPanels] as unknown) as string[];
const invitationOpen = ref(false);
const invitationTurning = ref(false);
const invitationClosing = ref(false);
const invitationFlipbook = ref<InvitationFlipbookHandle | null>(null);
const mobileInvitationPage = ref(0);
const mobileDragStart = ref<{ x: number; y: number } | null>(null);
const weddingEnvelopeState = ref<
  Record<WeddingSide, { opening: boolean; qrVisible: boolean }>
>({
  groom: { opening: false, qrVisible: false },
  bride: { opening: false, qrVisible: false },
});
const storySection = ref<HTMLElement | null>(null);
type Countdown = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

const vietnamUtcOffsetMs = 7 * 60 * 60 * 1000;
const groomWeddingTime = Date.UTC(2027, 0, 17, 11, 30) - vietnamUtcOffsetMs;
const brideWeddingTime = Date.UTC(2027, 0, 16, 18, 0) - vietnamUtcOffsetMs;
const countdownNow = ref(Date.now());

function getCountdown(targetTime: number): Countdown {
  const remaining = Math.max(0, targetTime - countdownNow.value);
  const totalSeconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

const groomCountdown = computed(() => getCountdown(groomWeddingTime));
const brideCountdown = computed(() => getCountdown(brideWeddingTime));
let slideshowTimer: ReturnType<typeof setInterval> | undefined;
let thankYouTimer: ReturnType<typeof setInterval> | undefined;
let wishRotationTimer: ReturnType<typeof setInterval> | undefined;
let wishRefreshTimer: ReturnType<typeof setInterval> | undefined;
let countdownTimer: ReturnType<typeof setInterval> | undefined;
const weddingQrRevealTimers: Partial<
  Record<WeddingSide, ReturnType<typeof setTimeout>>
> = {};
let storyObserver: IntersectionObserver | undefined;

function isWeddingWish(value: unknown): value is WeddingWish {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "message" in value &&
    typeof value.message === "string" &&
    "createdAt" in value &&
    typeof value.createdAt === "string"
  );
}

async function loadWishes() {
  try {
    const response = await fetch("/api/wishes");
    if (!response.ok) {
      throw new Error(`Tải lời chúc thất bại (${response.status}).`);
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data) || !data.every(isWeddingWish)) {
      throw new Error("Dữ liệu lời chúc không đúng định dạng.");
    }

    wishes.value = data;
    currentWishIndex.value = Math.min(currentWishIndex.value, data.length);
  } catch (error) {
    console.error("Không thể tải danh sách lời chúc:", error);
  }
}

function markWishPromptDone() {
  try {
    window.localStorage.setItem("wedding-wish-prompt-done", "true");
  } catch (error) {
    console.error("Không thể lưu trạng thái lời nhắc lời chúc:", error);
  }
  wishDialog.value?.close();
}

function skipWish() {
  markWishPromptDone();
  showWishButton.value = true;
  wishDialog.value?.close();
}

function openWishDialog() {
  wishError.value = "";
  wishDialog.value?.showModal();
}

function resizeWishMessage(event: Event) {
  const textarea = event.target as HTMLTextAreaElement;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

async function submitWish() {
  const name = wishName.value.trim();
  const message = wishMessage.value.trim();
  if (!name || !message) {
    wishError.value = "Vui lòng nhập cả tên và lời chúc.";
    return;
  }

  isSubmittingWish.value = true;
  wishError.value = "";
  try {
    const response = await fetch("/api/wishes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, message }),
    });
    if (!response.ok) {
      throw new Error(`Gửi lời chúc thất bại (${response.status}).`);
    }

    const savedWish: unknown = await response.json();
    if (!isWeddingWish(savedWish)) {
      throw new Error("Phản hồi lời chúc không đúng định dạng.");
    }

    wishes.value = [...wishes.value, savedWish];
    currentWishIndex.value = wishes.value.length - 1;
    markWishPromptDone();
    try {
      window.localStorage.setItem("wedding-wish-submitted", "true");
    } catch (error) {
      console.error("Không thể lưu trạng thái đã gửi lời chúc:", error);
    }
    showWishButton.value = false;
    wishName.value = "";
    wishMessage.value = "";
    await nextTick();
    const messageField = document.querySelector<HTMLTextAreaElement>("#wish-message");
    if (messageField) {
      messageField.style.height = "auto";
    }
  } catch (error) {
    console.error("Không thể gửi lời chúc:", error);
    wishError.value = "Chưa gửi được lời chúc. Vui lòng thử lại.";
  } finally {
    isSubmittingWish.value = false;
  }
}

function ensurePhotoLoaded(photo: string): Promise<boolean> {
  if (loadedPhotos.has(photo)) return Promise.resolve(true);

  const pendingLoad = photoLoadPromises.get(photo);
  if (pendingLoad) return pendingLoad;

  const loadPromise = new Promise<boolean>((resolve) => {
    const image = new Image();
    image.onload = () => {
      void image.decode().catch(() => undefined).finally(() => {
        loadedPhotos.add(photo);
        resolve(true);
      });
    };
    image.onerror = () => {
      photoLoadPromises.delete(photo);
      resolve(false);
    };
    image.src = photo;
  });

  photoLoadPromises.set(photo, loadPromise);
  return loadPromise;
}

async function showNextThankYouPhoto() {
  if (thankYouPhotos.length < 2 || thankYouAdvancing.value) return;
  const nextIndex = (thankYouIndex.value + 1) % thankYouPhotos.length;
  const nextPhoto = thankYouPhotos[nextIndex];
  if (!nextPhoto) return;
  thankYouAdvancing.value = true;
  const isLoaded = await ensurePhotoLoaded(nextPhoto);
  if (isLoaded) {
    thankYouIndex.value = nextIndex;
  }
  thankYouAdvancing.value = false;
}

function preloadNextPhotoBatch() {
  if (photos.length < 4) return;
  const nextBatchIndex =
    (Math.floor(currentIndex.value / 3) + 1) % Math.ceil(photos.length / 3);
  const nextIndex = nextBatchIndex * 3;
  const nextBatch = photos.slice(nextIndex, nextIndex + 3);
  if (nextBatch.length < 3) {
    nextBatch.push(...photos.slice(0, 3 - nextBatch.length));
  }
  nextBatch.forEach((photo) => void ensurePhotoLoaded(photo));
}

async function showNextPhoto() {
  if (photoAdvancing.value || photos.length < 4) return;
  const batchCount = Math.ceil(photos.length / 3);
  const nextBatchIndex =
    (Math.floor(currentIndex.value / 3) + 1) % batchCount;
  const nextIndex = nextBatchIndex * 3;
  const nextBatch = photos.slice(nextIndex, nextIndex + 3);
  if (nextBatch.length < 3) {
    nextBatch.push(...photos.slice(0, 3 - nextBatch.length));
  }

  await new Promise((resolve) => window.setTimeout(resolve, 180));
  const loaded = await Promise.all(
    nextBatch.map((photo) => ensurePhotoLoaded(photo))
  );
  if (!loaded.every(Boolean) || photoAdvancing.value) return;
  photoAdvancing.value = true;
  currentIndex.value = nextIndex;
  window.setTimeout(() => {
    photoAdvancing.value = false;
  }, 700);
}

function restartSlideshowTimer() {
  if (slideshowTimer) {
    clearInterval(slideshowTimer);
  }
  if (photos.length > 3 && !document.hidden) {
    slideshowTimer = setInterval(() => void showNextPhoto(), 5000);
  }
}

function handleSlideshowKeydown(event: KeyboardEvent) {
  if (event.key === "ArrowRight") {
    event.preventDefault();
    void showNextPhoto();
  }
}

function handleSlideshowPointerDown(event: PointerEvent) {
  if (!event.isPrimary) return;
  slideshowDragStart.value = event.clientX;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function handleSlideshowPointerUp(event: PointerEvent) {
  if (slideshowDragStart.value === null) return;
  const distance = event.clientX - slideshowDragStart.value;
  slideshowDragStart.value = null;
  if (Math.abs(distance) < 45) return;
  if (distance < 0) {
    void showNextPhoto();
  }
}


function handleSlideshowVisibilityChange() {
  restartSlideshowTimer();
}

function handleMobileInvitationPointerDown(event: PointerEvent) {
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;

  mobileDragStart.value = { x: event.clientX, y: event.clientY };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function handleMobileInvitationPointerUp(event: PointerEvent) {
  const start = mobileDragStart.value;
  mobileDragStart.value = null;
  if (!start) return;

  const deltaX = event.clientX - start.x;
  const deltaY = event.clientY - start.y;
  if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) return;

  if (deltaX < 0) {
    mobileInvitationPage.value = Math.min(
      mobileInvitationPage.value + 1,
      invitationPanels.length - 1
    );
  } else {
    mobileInvitationPage.value = Math.max(mobileInvitationPage.value - 1, 0);
  }
}

function handleMobileInvitationKeydown(event: KeyboardEvent) {
  if (
    event.key === "ArrowRight" &&
    mobileInvitationPage.value < invitationPanels.length - 1
  ) {
    event.preventDefault();
    mobileInvitationPage.value += 1;
  } else if (event.key === "ArrowLeft" && mobileInvitationPage.value > 0) {
    event.preventDefault();
    mobileInvitationPage.value -= 1;
  }
}

function openWeddingEnvelope(side: WeddingSide) {
  const envelope = weddingEnvelopeState.value[side];
  if (envelope.opening || envelope.qrVisible) return;

  envelope.opening = true;
  weddingQrRevealTimers[side] = setTimeout(() => {
    envelope.qrVisible = true;
  }, 650);
}

function saveQrImage(imageUrl: string, filename: string) {
  const downloadLink = document.createElement("a");
  downloadLink.href = imageUrl;
  downloadLink.download = filename;
  document.body.append(downloadLink);
  downloadLink.click();
  downloadLink.remove();
}

function turnInvitationByTap() {
  const flipbook = invitationFlipbook.value;
  if (!flipbook || invitationTurning.value) return;

  invitationTurning.value = true;
  if (flipbook.page <= 1) {
    invitationClosing.value = false;
    flipbook.flipRight();
  } else {
    invitationClosing.value = true;
    flipbook.flipLeft();
  }
}

function handleFlipLeftStart() {
  invitationTurning.value = true;
  invitationClosing.value = true;
}

function handleFlipRightStart() {
  invitationTurning.value = true;
  invitationClosing.value = false;
}

function handleFlipEnd(page: number) {
  invitationOpen.value = page > 1;
  invitationTurning.value = false;
  invitationClosing.value = false;
}

function handleInvitationKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    turnInvitationByTap();
  } else if (
    (event.key === "ArrowRight" || event.key === "ArrowLeft") &&
    !invitationTurning.value
  ) {
    event.preventDefault();
    turnInvitationByTap();
  }
}

async function playMusic() {
  const player = audioPlayer.value;
  if (!player || !currentMusic.value) return;

  try {
    await player.play();
    isMusicPlaying.value = true;
    musicMessage.value = "";
  } catch (error) {
    isMusicPlaying.value = false;
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      musicMessage.value = "Trình duyệt chặn tự phát. Nhấn “Bật nhạc nền” để phát.";
      return;
    }

    console.error("Không thể phát nhạc nền:", error);
    musicMessage.value =
      "Không phát được tệp nhạc. Hãy kiểm tra tệp trong src/assets/nhacnen.";
  }
}

function stopMusic() {
  const player = audioPlayer.value;
  if (!player) return;

  player.pause();
  isMusicPlaying.value = false;
  musicMessage.value = "";
}

function playNextTrack() {
  if (musicTracks.length < 1) return;

  currentMusicIndex.value = (currentMusicIndex.value + 1) % musicTracks.length;
  void nextTick().then(playMusic);
}

function playRandomTrack() {
  if (musicTracks.length < 1) return;

  if (musicTracks.length === 1) {
    void nextTick().then(playMusic);
    return;
  }

  let randomIndex = currentMusicIndex.value;
  while (randomIndex === currentMusicIndex.value) {
    randomIndex = Math.floor(Math.random() * musicTracks.length);
  }

  currentMusicIndex.value = randomIndex;
  void nextTick().then(playMusic);
}

onMounted(() => {
  if ("IntersectionObserver" in window && storySection.value) {
    storyObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.18 }
    );

    storySection.value
      .querySelectorAll<HTMLElement>(".story-reveal")
      .forEach((item) => storyObserver?.observe(item));
    storySection.value.classList.add("story-section--ready");
  }

  countdownTimer = setInterval(() => {
    countdownNow.value = Date.now();
  }, 1000);
  try {
    const hasSubmittedWish =
      window.localStorage.getItem("wedding-wish-submitted") === "true";
    const hasSkippedPrompt =
      window.localStorage.getItem("wedding-wish-prompt-done") === "true";
    showWishButton.value = hasSkippedPrompt && !hasSubmittedWish;

    if (!hasSubmittedWish && !hasSkippedPrompt) {
      wishDialog.value?.showModal();
    }
  } catch (error) {
    console.error("Không thể kiểm tra trạng thái lời nhắc lời chúc:", error);
    wishDialog.value?.showModal();
  }

  void loadWishes();
  wishRotationTimer = setInterval(() => {
    if (currentWishIndex.value < wishes.value.length) {
      currentWishIndex.value += 1;
    }
  }, 8000);
  wishRefreshTimer = setInterval(() => void loadWishes(), 30000);

  slideshowBatch.value.forEach((photo) => void ensurePhotoLoaded(photo));
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => preloadNextPhotoBatch());
  } else {
    window.setTimeout(preloadNextPhotoBatch, 1000);
  }
  restartSlideshowTimer();
  if (thankYouPhotos.length > 1) {
    thankYouTimer = setInterval(() => void showNextThankYouPhoto(), 4500);
  }
  document.addEventListener("visibilitychange", handleSlideshowVisibilityChange);
  if (musicTracks.length) {
    void playMusic();
  }
});

onUnmounted(() => {
  if (countdownTimer) {
    clearInterval(countdownTimer);
  }
  if (slideshowTimer) {
    clearInterval(slideshowTimer);
  }
  document.removeEventListener(
    "visibilitychange",
    handleSlideshowVisibilityChange
  );
  if (wishRotationTimer) {
    clearInterval(wishRotationTimer);
  }
  if (wishRefreshTimer) {
    clearInterval(wishRefreshTimer);
  }
  Object.values(weddingQrRevealTimers).forEach((timer) => clearTimeout(timer));
  storyObserver?.disconnect();
  audioPlayer.value?.pause();
});
</script>

<template>
  <main
    class="slideshow"
    tabindex="0"
    aria-label="Bộ sưu tập ảnh cưới"
    @keydown="handleSlideshowKeydown"
  >
    <Transition name="slideshow-fade">
      <div
        v-if="slideshowBatch.length"
        :key="currentIndex"
        class="slideshow__visual"
        @pointerdown="handleSlideshowPointerDown"
        @pointerup="handleSlideshowPointerUp"
        @pointercancel="slideshowDragStart = null"
      >
        <div class="slideshow__photo-grid">
          <img
            v-for="(photo, index) in slideshowBatch"
            :key="photo"
            class="slideshow__photo"
            :src="photo"
            :alt="`Ảnh cưới ${currentIndex + index + 1}`"
            :fetchpriority="index === 0 ? 'high' : 'auto'"
            decoding="async"
          />
        </div>
      </div>
      <div v-else class="slideshow__empty">
        <p class="slideshow__eyebrow">Our wedding</p>
        <h1>Ngày mình chung đôi</h1>
        <p>
          Thêm ảnh vào thư mục <code>src/assets/anhcuoi</code> để bắt đầu trình chiếu.
        </p>
      </div>
    </Transition>

    <div v-if="photos.length" class="slideshow__shade"></div>
    <audio
      v-if="currentMusic"
      ref="audioPlayer"
      :src="currentMusic.url"
      preload="auto"
      @ended="playNextTrack"
    />
    <header class="slideshow__heading">
      <h2 class="slideshow__eyebrow">Our wedding</h2>
    </header>

    <div class="floating-controls">
      <button
        v-if="showWishButton"
        type="button"
        class="wish-reopen-button"
        title="Gửi lời chúc"
        aria-label="Mở popup gửi lời chúc"
        @click="openWishDialog"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 5h18v14H3V5Zm2 2v.6l7 5.1 7-5.1V7H5Zm14 10V9.7l-7 5.1-7-5.1V17h14Z"
          />
        </svg>
      </button>

      <div v-if="musicTracks.length" class="music-controls">
        <button
          v-if="isMusicPlaying"
          type="button"
          class="music-controls__button"
          title="Tắt nhạc"
          aria-label="Dừng nhạc nền"
          @click="stopMusic"
        >
          <span aria-hidden="true">⏸</span>
        </button>
        <button
          v-if="!isMusicPlaying"
          type="button"
          class="music-controls__button"
          title="Bật nhạc"
          aria-label="Bật nhạc nền"
          @click="playMusic"
        >
          <span aria-hidden="true">▶</span>
        </button>
        <button
          type="button"
          class="music-controls__button"
          :disabled="musicTracks.length < 2"
          title="Đổi nhạc"
          aria-label="Chọn một bài nhạc ngẫu nhiên"
          @click="playRandomTrack"
        >
          <span aria-hidden="true">⇄</span>
        </button>
      </div>
    </div>
    <p v-if="!musicTracks.length" class="music-empty">
      Thêm nhạc vào <code>src/assets/nhacnen</code> để phát nhạc nền.
    </p>

    <Transition name="wish-fade" mode="out-in">
      <p v-if="currentWish" :key="currentWish.id" class="wish-ticker" aria-live="polite">
        <strong>{{ currentWish.name }}</strong>
        <span>{{ currentWish.message }}</span>
      </p>
    </Transition>

    <dialog
      ref="wishDialog"
      class="wish-dialog"
      aria-labelledby="wish-title"
      @cancel.prevent
    >
      <form class="wish-form" @submit.prevent="submitWish">
        <h3 class="wish-form__eyebrow">Gửi lời yêu thương</h3>
        <!-- <h3 id="wish-title">Lời chúc gửi tới đôi trẻ</h3> -->
        <label for="wish-name">Tên quý khách</label>
        <input
          id="wish-name"
          v-model="wishName"
          name="name"
          type="text"
          maxlength="80"
          autocomplete="name"
          required
        />
        <label for="wish-message">Lời chúc</label>
        <textarea
          id="wish-message"
          v-model="wishMessage"
          name="message"
          rows="4"
          maxlength="500"
          @input="resizeWishMessage"
          required
        ></textarea>
        <p v-if="wishError" class="wish-form__error" role="alert">{{ wishError }}</p>
        <div class="wish-form__actions">
          <button type="button" class="wish-form__skip" @click="skipWish">Thôi</button>
          <button type="submit" class="wish-form__submit" :disabled="isSubmittingWish">
            {{ isSubmittingWish ? "Đang gửi…" : "Gửi lời chúc" }}
          </button>
        </div>
      </form>
    </dialog>
  </main>

  <section ref="storySection" class="story-section" aria-labelledby="story-title">
    <div class="story-section__content">
      <header class="story-section__intro story-reveal">
        <p class="story-section__eyebrow">A journey of love</p>
        <h2 id="story-title">Our Story</h2>
        <p>Mỗi hành trình yêu thương đều được viết nên từ những điều bình dị.</p>
      </header>

      <div class="story-timeline">
        <article class="story-card story-reveal">
          <span class="story-card__hearts" aria-hidden="true">
            <svg viewBox="0 0 48 48" focusable="false">
              <path
                d="M24 40S4 28 4 16a9 9 0 0 1 16-6l4 4 4-4a9 9 0 0 1 16 6C44 28 24 40 24 40Z"
              />
              <path
                d="M24 33S12 26 12 18a5 5 0 0 1 9-3l3 3 3-3a5 5 0 0 1 9 3C36 26 24 33 24 33Z"
              />
            </svg>
          </span>
          <div>
            <h3>Nhân duyên sắp đặt</h3>
            <p>
              Em họ của chú rể, cũng là đồng nghiệp cùng khoa với cô dâu, đã giới thiệu
              hai người với nhau. Sau một khoảng thời gian nhắn tin, chúng mình quyết định
              gặp nhau vào ngày 1/5/2025. Buổi hẹn bắt đầu bằng một cơn mưa, một sự ngại
              ngùng và một nụ cười. Nhưng từ đó, chúng mình đã bắt đầu một hành trình đầy yêu thương
              và hạnh phúc.
            </p>
          </div>
        </article>
        <article class="story-card story-reveal">
          <span class="story-card__hearts" aria-hidden="true">
            <svg viewBox="0 0 48 48" focusable="false">
              <path
                d="M24 40S4 28 4 16a9 9 0 0 1 16-6l4 4 4-4a9 9 0 0 1 16 6C44 28 24 40 24 40Z"
              />
              <path
                d="M24 33S12 26 12 18a5 5 0 0 1 9-3l3 3 3-3a5 5 0 0 1 9 3C36 26 24 33 24 33Z"
              />
            </svg>
          </span>
          <div>
            <h3>Hành trình tình yêu</h3>
            <p>
              Qua từng niềm vui, thử thách và những khoảnh khắc sẻ chia, chúng mình học
              cách lắng nghe, tin tưởng và đồng hành cùng nhau. Ngày 23/6/2025, chú rể lấy
              hết can đảm tỏ tình và đã thành công. Từ đó chúng mình bên nhau, chiều theo
              những sở thích của nhau, tôn trọng và ủng hộ những quyết định của nhau.
            </p>
          </div>
        </article>
        <article class="story-card story-reveal">
          <span class="story-card__hearts" aria-hidden="true">
            <svg viewBox="0 0 48 48" focusable="false">
              <path
                d="M24 40S4 28 4 16a9 9 0 0 1 16-6l4 4 4-4a9 9 0 0 1 16 6C44 28 24 40 24 40Z"
              />
              <path
                d="M24 33S12 26 12 18a5 5 0 0 1 9-3l3 3 3-3a5 5 0 0 1 9 3C36 26 24 33 24 33Z"
              />
            </svg>
          </span>
          <div>
            <h3>Hành trình mới</h3>
            <p>
              Từ nay, chúng mình bắt đầu chương mới với lời hứa sẽ cùng viết tiếp câu
              chuyện này bằng thật nhiều yêu thương.
            </p>
          </div>
        </article>
      </div>
    </div>
  </section>

  <section class="invitation-section" aria-labelledby="invitation-title">
    <div class="invitation-section__intro">
      <p class="invitation-section__eyebrow">Save the date</p>
      <h2 id="invitation-title">Thiệp mời</h2>
      <p class="invitation-section__desktop-hint">
        Chạm/kéo trang để mở hoặc khép thiệp.
      </p>
      <p class="invitation-section__mobile-hint">
        Vuốt ngang để xem lần lượt bìa, trang trái và trang phải.
      </p>
    </div>

    <div class="invitation-book-layout">
      <aside
        class="wedding-countdown wedding-countdown--groom"
        aria-label="Đếm ngược lễ nhà trai"
      >
        <p class="wedding-countdown__label">Nhà trai</p>
        <p class="wedding-countdown__time">11:30</p>
        <p class="wedding-countdown__time">17/01/2027</p>
        <div class="wedding-countdown__units">
          <span
            ><strong>{{ groomCountdown.days }}</strong
            >Ngày</span
          >
          <span
            ><strong>{{ groomCountdown.hours }}</strong
            >Giờ</span
          >
          <span
            ><strong>{{ groomCountdown.minutes }}</strong
            >Phút</span
          >
          <span
            ><strong>{{ groomCountdown.seconds }}</strong
            >Giây</span
          >
        </div>
        <iframe
          class="wedding-countdown__map"
          title="Bản đồ nhà trai"
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d944.5540588014006!2d105.80014839323016!3d20.998035955832655!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3135acbc8bedb2f7%3A0xeb4c9f32a4bbf175!2zNTYgTmcuIDEyNiBLaHXhuqV0IER1eSBUaeG6v24sIFRoYW5oIFh1w6JuLCBIw6AgTuG7mWksIFZpZXRuYW0!5e1!3m2!1sen!2s!4v1796788360769!5m2!1sen!2s"
          loading="lazy"
          referrerpolicy="no-referrer-when-downgrade"
          allowfullscreen
        ></iframe>
      </aside>

      <div class="invitation-book-frame" :class="{ 'is-closing': invitationClosing }">
        <Flipbook
          ref="invitationFlipbook"
          class="invitation-book"
          :pages="invitationPages"
          :start-page="1"
          :flip-duration="300"
          :n-polygons="8"
          :click-to-zoom="false"
          :drag-to-flip="true"
          :centering="true"
          role="button"
          tabindex="0"
          :aria-label="
            invitationOpen ? 'Thiệp đang mở. Chạm để khép lại.' : 'Chạm để mở thiệp cưới.'
          "
          :aria-expanded="invitationOpen"
          @click="turnInvitationByTap"
          @keydown="handleInvitationKeydown"
          @flip-left-start="handleFlipLeftStart"
          @flip-right-start="handleFlipRightStart"
          @flip-left-end="handleFlipEnd"
          @flip-right-end="handleFlipEnd"
        />
        <div
          class="invitation-mobile-book"
          role="group"
          tabindex="0"
          :aria-label="`Thiệp cưới: ${
            ['Bìa', 'Trang trái', 'Trang phải'][mobileInvitationPage]
          }`"
          @pointerdown="handleMobileInvitationPointerDown"
          @pointerup="handleMobileInvitationPointerUp"
          @pointercancel="mobileDragStart = null"
          @keydown="handleMobileInvitationKeydown"
        >
          <img
            :src="invitationPanels[mobileInvitationPage]"
            :alt="`Thiệp cưới - ${
              ['bìa', 'trang trái', 'trang phải'][mobileInvitationPage]
            }`"
            draggable="false"
          />
          <span class="invitation-mobile-book__page" aria-live="polite">
            {{ mobileInvitationPage + 1 }} / {{ invitationPanels.length }}
          </span>
        </div>
      </div>

      <aside
        class="wedding-countdown wedding-countdown--bride"
        aria-label="Đếm ngược lễ nhà gái"
      >
        <p class="wedding-countdown__label">Nhà gái</p>
        <p class="wedding-countdown__time">18:00</p>
        <p class="wedding-countdown__time">16/01/2027</p>
        <div class="wedding-countdown__units">
          <span
            ><strong>{{ brideCountdown.days }}</strong
            >Ngày</span
          >
          <span
            ><strong>{{ brideCountdown.hours }}</strong
            >Giờ</span
          >
          <span
            ><strong>{{ brideCountdown.minutes }}</strong
            >Phút</span
          >
          <span
            ><strong>{{ brideCountdown.seconds }}</strong
            >Giây</span
          >
        </div>
        <iframe
          class="wedding-countdown__map"
          title="Bản đồ nhà gái"
          src="https://www.google.com/maps/embed?pb=!1m17!1m12!1m3!1d3727.2908741048213!2d105.91503407525353!3d20.90061398071675!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m2!1m1!2zMjDCsDU0JzAyLjIiTiAxMDXCsDU1JzAzLjQiRQ!5e0!3m2!1sen!2s!4v1797779010798!5m2!1sen!2s"
          referrerpolicy="no-referrer-when-downgrade"
          allowfullscreen
        ></iframe>
      </aside>
    </div>
  </section>

  <section class="wedding-qr-section" aria-labelledby="wedding-qr-title">
    <div class="wedding-qr-section__intro">
      <h2 id="wedding-qr-title">Lì Xì Hạnh Phúc</h2>
    </div>
    <div class="wedding-qr-list">
      <div class="wedding-qr-item">
        <button
          v-if="!weddingEnvelopeState.groom.qrVisible"
          class="wedding-envelope-button"
          :class="{ 'is-opening': weddingEnvelopeState.groom.opening }"
          type="button"
          :aria-expanded="weddingEnvelopeState.groom.qrVisible"
          aria-controls="wedding-qr-groom"
          :aria-label="
            weddingEnvelopeState.groom.opening
              ? 'Đang mở lì xì nhà trai'
              : 'Mở lì xì nhà trai'
          "
          @click="openWeddingEnvelope('groom')"
        >
          <span
            class="wedding-red-envelope wedding-red-envelope--groom"
            aria-hidden="true"
          >
            <span class="wedding-red-envelope__seal">囍</span>
          </span>
          <span class="wedding-envelope-button__hint">Chạm để mở</span>
        </button>
        <Transition name="wedding-qr-reveal">
          <div
            v-if="weddingEnvelopeState.groom.qrVisible"
            id="wedding-qr-groom"
            class="wedding-qr-item__code"
          >
            <img :src="groomQr" alt="Mã QR mừng cưới nhà trai" />
            <span>Nhà trai</span>
            <button
              class="wedding-qr-download"
              type="button"
              @click="saveQrImage(groomQr, 'li-xi-nha-trai.jpg')"
            >
              Lưu ảnh QR
            </button>
          </div>
        </Transition>
      </div>
      <div class="wedding-qr-item">
        <button
          v-if="!weddingEnvelopeState.bride.qrVisible"
          class="wedding-envelope-button"
          :class="{ 'is-opening': weddingEnvelopeState.bride.opening }"
          type="button"
          :aria-expanded="weddingEnvelopeState.bride.qrVisible"
          aria-controls="wedding-qr-bride"
          :aria-label="
            weddingEnvelopeState.bride.opening
              ? 'Đang mở lì xì nhà gái'
              : 'Mở lì xì nhà gái'
          "
          @click="openWeddingEnvelope('bride')"
        >
          <span
            class="wedding-red-envelope wedding-red-envelope--bride"
            aria-hidden="true"
          >
            <span class="wedding-red-envelope__seal">囍</span>
          </span>
          <span class="wedding-envelope-button__hint">Chạm để mở</span>
        </button>
        <Transition name="wedding-qr-reveal">
          <div
            v-if="weddingEnvelopeState.bride.qrVisible"
            id="wedding-qr-bride"
            class="wedding-qr-item__code"
          >
            <img :src="brideQr" alt="Mã QR mừng cưới nhà gái" />
            <span>Nhà gái</span>
            <button
              class="wedding-qr-download"
              type="button"
              @click="saveQrImage(brideQr, 'li-xi-nha-gai.jpg')"
            >
              Lưu ảnh QR
            </button>
          </div>
        </Transition>
      </div>
    </div>
  </section>

  <footer class="thank-you-section" aria-labelledby="thank-you-title">
    <div class="thank-you-section__inner">
      <div class="thank-you-section__copy">
        <p class="thank-you-section__eyebrow">With gratitude</p>
        <h2 id="thank-you-title">Lời cảm ơn</h2>
        <p>
          Chúng mình xin chân thành cảm ơn gia đình, bạn bè và quý khách đã dành
          thời gian đến chung vui, gửi lời chúc và sẻ chia niềm hạnh phúc trong
          ngày trọng đại. Sự hiện diện của mọi người là món quà quý giá, góp phần
          làm ngày vui của chúng mình thêm trọn vẹn.
        </p>
        <p class="thank-you-section__signature">
          Trân trọng,<br />
          <strong style="font-style: italic;">Duy Chiến &amp; Bích Hằng</strong>
        </p>
      </div>
      <div class="thank-you-section__photo-frame">
        <Transition name="thank-you-fade">
          <img
            v-if="thankYouPhoto"
            :key="thankYouPhoto"
            :src="thankYouPhoto"
            alt="Khoảnh khắc của đôi uyên ương"
            loading="lazy"
            decoding="async"
          />
        </Transition>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.slideshow {
  position: relative;
  display: grid;
  min-height: 100svh;
  overflow: hidden;
  place-items: center;
  color: #fffaf4;
  background: #312a29;
}

.slideshow__visual,
.slideshow__shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.slideshow__photo-grid {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  width: 100%;
  height: 100%;
  background: #312a29;
}

.slideshow__photo {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.slideshow__shade {
  background: linear-gradient(
    180deg,
    rgb(20 16 15 / 34%),
    transparent 36%,
    rgb(20 16 15 / 26%)
  );
  pointer-events: none;
}

.slideshow:focus {
  outline: none;
}

.slideshow:focus-visible {
  box-shadow: inset 0 0 0 3px rgb(255 250 244 / 75%);
}

.slideshow__heading {
  position: absolute;
  top: clamp(2rem, 8vh, 5rem);
  z-index: 1;
  padding: 0 1rem;
  text-align: center;
  text-shadow: 0 2px 24px rgb(0 0 0 / 35%);
}

.slideshow__eyebrow {
  margin-bottom: 0.5rem;
  font-size: 0.75rem;
  letter-spacing: 0.32em;
  text-transform: uppercase;
}

.slideshow__heading h1,
.slideshow__empty h1 {
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(2rem, 5vw, 4rem);
  font-weight: 400;
}

.slideshow__empty {
  max-width: 36rem;
  padding: 2rem;
  text-align: center;
}

.slideshow__empty p:last-child {
  margin-top: 1rem;
  color: rgb(255 250 244 / 75%);
}

.slideshow__empty code {
  color: #fff;
}

.floating-controls {
  position: fixed;
  right: clamp(1rem, 4vw, 2.5rem);
  bottom: clamp(1rem, 4vh, 2rem);
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.65rem;
}

.wish-reopen-button {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  border: 1px solid rgb(255 250 244 / 70%);
  border-radius: 50%;
  color: #fffaf4;
  background: rgb(30 24 22 / 55%);
  backdrop-filter: blur(8px);
  cursor: pointer;
  box-shadow: 0 8px 24px rgb(0 0 0 / 18%);
}

.wish-reopen-button:hover {
  background: rgb(30 24 22 / 78%);
}

.wish-reopen-button svg {
  width: 1.35rem;
  height: 1.35rem;
  fill: currentColor;
}

.music-controls {
  display: flex;
  align-items: center;
  overflow: hidden;
  border: 1px solid rgb(255 250 244 / 70%);
  border-radius: 999px;
  background: rgb(30 24 22 / 55%);
  backdrop-filter: blur(8px);
}

.music-controls__button {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0;
  color: inherit;
  background: transparent;
  font: inherit;
  font-size: 1.1rem;
  cursor: pointer;
  transition: background-color 180ms ease;
}

.music-controls__button + .music-controls__button {
  border-left: 1px solid rgb(255 250 244 / 35%);
}

.music-controls__button:hover {
  background: rgb(30 24 22 / 78%);
}

.music-controls__button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.music-controls__track,
.music-controls__message,
.music-empty {
  padding: 0.2rem 0.55rem;
  border-radius: 0.25rem;
  color: rgb(255 250 244 / 90%);
  background: rgb(30 24 22 / 42%);
  font-size: 0.8rem;
}

.music-empty {
  position: absolute;
  right: 1rem;
  bottom: 1rem;
  z-index: 2;
}

.wish-ticker {
  position: fixed;
  bottom: 1.25rem;
  left: clamp(1rem, 4vw, 2.5rem);
  z-index: 2;
  display: grid;
  gap: 0.2rem;
  width: min(28rem, calc(100vw - 2rem));
  padding: 0.75rem 1rem;
  border-left: 2px solid #e8c9a8;
  color: #fffaf4;
  background: rgb(30 24 22 / 55%);
  font-size: 0.9rem;
  backdrop-filter: blur(8px);
}

.wish-ticker strong {
  color: #f0d7bc;
  font-weight: 600;
}

.wish-ticker span {
  overflow-wrap: anywhere;
}

.wish-dialog {
  box-sizing: border-box;
  width: min(28rem, calc(100vw - 2rem));
  max-width: none;
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 55%);
  border-radius: 1.25rem;
  color: #3e3330;
  background: #fffaf4;
  box-shadow: 0 24px 80px rgb(0 0 0 / 35%);
}

.wish-dialog::backdrop {
  background: rgb(20 16 15 / 72%);
  backdrop-filter: blur(6px);
}

.wish-form {
  display: grid;
  gap: 0.7rem;
  padding: clamp(1.5rem, 6vw, 2.5rem);
}

.wish-form__eyebrow {
  color: #9c7660;
  font-size: 0.72rem;
  letter-spacing: 0.22em;
  text-align: center;
  text-transform: uppercase;
}

.wish-form h2 {
  margin-bottom: 0.8rem;
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(1.5rem, 5vw, 2rem);
  font-weight: 400;
  text-align: center;
}

.wish-form label {
  font-size: 0.9rem;
  font-weight: 600;
}

.wish-form input,
.wish-form textarea {
  width: 100%;
  padding: 0.75rem;
  border: 1px solid #dfd1c5;
  border-radius: 0.55rem;
  color: inherit;
  background: #fff;
  font: inherit;
}

.wish-form textarea {
  min-height: 7rem;
  overflow: hidden;
  resize: none;
}

.wish-form input:focus,
.wish-form textarea:focus {
  outline: 2px solid #b98f72;
  outline-offset: 1px;
}

.wish-form__error {
  color: #a22d2d;
  font-size: 0.85rem;
}

.wish-form__actions {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0.6rem -0.25rem -0.25rem;
  padding: 0.25rem;
  background: #fffaf4;
  z-index: 2;
}

.wish-form__actions button {
  min-height: 2.75rem;
  padding: 0.65rem 1rem;
  border: 1px solid #9c7660;
  border-radius: 999px;
  font: inherit;
  cursor: pointer;
}

.wish-form__skip {
  color: #6a5650;
  background: transparent;
}

.wish-form__submit {
  color: #fffaf4;
  background: #684f43;
}

.wish-form__submit:disabled {
  cursor: wait;
  opacity: 0.65;
}

.wish-fade-enter-active,
.wish-fade-leave-active {
  transition: opacity 400ms ease;
}

.wish-fade-enter-from,
.wish-fade-leave-to {
  opacity: 0;
}

.slideshow-fade-enter-active,
.slideshow-fade-leave-active {
  transition:
    opacity 1100ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 1100ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: opacity, transform;
}

.slideshow-fade-enter-from {
  opacity: 0;
  transform: scale(1.015);
}

.slideshow-fade-leave-to {
  opacity: 0;
  transform: scale(0.985);
}

.story-section {
  padding: clamp(4rem, 10vw, 8rem) 1.25rem;
  color: #684f43;
  background: radial-gradient(ellipse at 50% 0%, rgb(255 255 255 / 90%), transparent 58%),
    #f7f0e5;
}

.story-section__content {
  width: min(100%, 54rem);
  margin: 0 auto;
}

.story-section__intro {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  margin-bottom: clamp(2.5rem, 7vw, 4.5rem);
  text-align: center;
}

.story-section__eyebrow {
  color: #9c7660;
  font-size: 0.72rem;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.story-section__intro h2 {
  color: #8c3717;
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(2.5rem, 7vw, 4.5rem);
  font-weight: 400;
}

.story-section__intro > p:last-child {
  max-width: 34rem;
  color: #775a4a;
  line-height: 1.7;
}

.story-timeline {
  position: relative;
  display: grid;
  gap: 1.25rem;
}

.story-timeline::before {
  position: absolute;
  top: 1.5rem;
  bottom: 1.5rem;
  left: 1.45rem;
  width: 1px;
  background: #d7bda7;
  content: "";
}

.story-card {
  position: relative;
  display: grid;
  grid-template-columns: 2.9rem minmax(0, 1fr);
  align-items: start;
  gap: 1rem;
  padding: clamp(1.1rem, 4vw, 1.75rem);
  border: 1px solid rgb(140 55 23 / 12%);
  border-radius: 1rem;
  background: rgb(255 250 244 / 78%);
  box-shadow: 0 12px 30px rgb(83 55 27 / 6%);
}

.story-card__hearts {
  z-index: 1;
  display: grid;
  width: 2.9rem;
  height: 2.9rem;
  place-items: center;
  color: #8c3717;
  background: #fffaf4;
}

.story-card__hearts svg {
  width: 2.4rem;
  height: 2.4rem;
  fill: #fffaf4;
  stroke: #8c3717;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.6;
}

.story-card h3 {
  margin: 0.25rem 0 0.5rem;
  color: #8c3717;
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(1.25rem, 3vw, 1.65rem);
  font-weight: 400;
}

.story-card p {
  color: #775a4a;
  line-height: 1.75;
}

.story-section--ready .story-reveal {
  opacity: 0;
  transform: translateY(24px);
  transition: opacity 700ms ease, transform 700ms ease;
}

.story-section--ready .story-reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}

.story-timeline .story-card:nth-child(2) {
  transition-delay: 100ms;
}

.story-timeline .story-card:nth-child(3) {
  transition-delay: 180ms;
}

@media (prefers-reduced-motion: reduce) {
  .slideshow-fade-enter-active,
  .slideshow-fade-leave-active,
  .thank-you-fade-enter-active,
  .thank-you-fade-leave-active {
    transition-duration: 1ms;
  }

  .story-section--ready .story-reveal {
    opacity: 1;
    transform: none;
    transition: none;
  }

  .wedding-red-envelope {
    transition-duration: 1ms;
  }

  .is-opened .wedding-red-envelope--groom,
  .is-opened .wedding-red-envelope--bride {
    animation-duration: 1ms;
  }

  .wedding-qr-reveal-enter-active {
    transition-duration: 1ms;
  }
}

.invitation-section {
  display: grid;
  min-height: 100svh;
  justify-items: center;
  align-content: center;
  gap: clamp(1.5rem, 4vh, 2.5rem);
  overflow: hidden;
  padding: clamp(3rem, 8vh, 6rem) 1rem;
  color: #8c3717;
  background: radial-gradient(ellipse at 50% 30%, rgb(255 255 255 / 84%), transparent 58%),
    #f7f0d7;
  text-align: center;
}

.invitation-section__intro {
  display: grid;
  gap: 0.45rem;
}

.invitation-section__eyebrow {
  font-size: 0.72rem;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.invitation-section__intro h2 {
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(2rem, 5vw, 3rem);
  font-weight: 400;
}

.invitation-section__intro > p:last-child {
  color: #775a4a;
  font-size: 0.95rem;
}

.invitation-section__mobile-hint,
.invitation-mobile-book {
  display: none;
}

.invitation-book-frame {
  width: min(92vw, 900px);
  aspect-ratio: 1.42;
  filter: drop-shadow(0 24px 30px rgb(83 55 27 / 22%));
}

.invitation-book-layout {
  width: min(96vw, 1320px);
  display: grid;
  grid-template-columns: minmax(140px, 160px) minmax(0, 900px) minmax(140px, 160px);
  align-items: center;
  justify-content: center;
  gap: clamp(1rem, 2.5vw, 2.5rem);
}

.invitation-book-layout .invitation-book-frame {
  width: 100%;
}

.wedding-countdown {
  display: grid;
  justify-items: center;
  gap: 0.4rem;
  color: #8c3717;
  text-align: center;
}

.wedding-countdown__label,
.wedding-countdown__time {
  margin: 0;
}

.wedding-countdown__label {
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(0.95rem, 1.2vw, 1.12rem);
  font-weight: 700;
}

.wedding-countdown__time {
  font-size: clamp(1.45rem, 2vw, 1.9rem);
  font-weight: 700;
  letter-spacing: 0.04em;
}

.wedding-countdown__units {
  display: grid;
  grid-template-columns: repeat(2, minmax(48px, 1fr));
  gap: 0.35rem;
  width: 100%;
}

.wedding-countdown__units span {
  display: grid;
  gap: 0.1rem;
  min-height: 48px;
  place-content: center;
  border: 1px solid rgb(140 55 23 / 18%);
  border-radius: 10px;
  background: rgb(255 250 244 / 72%);
  color: #775a4a;
  font-size: 0.68rem;
}

.wedding-countdown__units strong {
  color: #8c3717;
  font-size: clamp(1rem, 1.4vw, 1.25rem);
  line-height: 1;
}

.wedding-countdown__map {
  width: 100%;
  height: clamp(120px, 14vw, 160px);
  margin-top: 0.25rem;
  border: 1px solid rgb(140 55 23 / 20%);
  border-radius: 12px;
  background: rgb(255 255 255 / 70%);
  box-shadow: 0 8px 18px rgb(83 55 27 / 10%);
}

.invitation-book {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: pan-y;
  cursor: grab;
  user-select: none;
}

.invitation-book :deep(.viewport) {
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.invitation-book :deep(.bounding-box) {
  box-shadow: 0 16px 28px rgb(83 55 27 / 24%);
}

.invitation-book:active {
  cursor: grabbing;
}

.invitation-book:focus-visible {
  outline: 3px solid #9a3e17;
  outline-offset: 6px;
}

.wedding-qr-section {
  min-height: 100svh;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: clamp(2.5rem, 6vh, 4rem);
  padding: clamp(3rem, 8vh, 6rem) 1rem;
  color: #8c3717;
  background: radial-gradient(ellipse at 50% 30%, rgb(255 255 255 / 88%), transparent 58%),
    #f7f0d7;
  text-align: center;
}

.wedding-qr-section__intro {
  display: grid;
  gap: 0.5rem;
}

.wedding-qr-section__intro p {
  margin: 0;
  color: #775a4a;
}

.wedding-qr-section__eyebrow {
  font-size: 0.72rem;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.wedding-qr-section__intro h2 {
  margin: 0;
  font-family: Georgia, "Times New Roman", serif;
  font-size: clamp(2.2rem, 6vw, 4rem);
  font-weight: 400;
}

.wedding-qr-list {
  width: min(94vw, 980px);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: clamp(0.75rem, 4vw, 4rem);
}

.wedding-qr-item {
  display: grid;
  min-width: 0;
  min-height: clamp(14rem, 35vw, 22rem);
  align-content: center;
  justify-items: center;
  gap: clamp(0.8rem, 2vh, 1.25rem);
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
  font-size: clamp(1.05rem, 2.5vw, 1.8rem);
  font-weight: 700;
}

.wedding-qr-item__code {
  display: grid;
  justify-items: center;
  gap: clamp(0.8rem, 2vh, 1.25rem);
}

.wedding-envelope-button {
  position: relative;
  display: grid;
  width: 100%;
  min-height: clamp(14rem, 35vw, 22rem);
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.wedding-envelope-button:focus-visible {
  border-radius: 1rem;
  outline: 3px solid #9a3e17;
  outline-offset: 4px;
}

.wedding-envelope-button.is-opening {
  pointer-events: none;
}

.wedding-red-envelope {
  position: absolute;
  top: 43%;
  left: 50%;
  display: grid;
  width: clamp(5rem, 12vw, 8rem);
  aspect-ratio: 0.68;
  place-items: center;
  border: 2px solid #f3d37b;
  border-radius: 0.75rem;
  background: linear-gradient(
      135deg,
      transparent 48%,
      rgb(255 222 130 / 72%) 49%,
      transparent 51%
    ),
    linear-gradient(225deg, transparent 48%, rgb(255 222 130 / 58%) 49%, transparent 51%),
    linear-gradient(145deg, #ed3032, #c90d1d 56%, #a90619);
  box-shadow: inset 0 0 0 4px rgb(255 223 143 / 18%), 0 16px 30px rgb(83 27 19 / 24%);
  transition: left 650ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.wedding-red-envelope::before {
  position: absolute;
  inset: 0.2rem;
  border: 1px solid rgb(255 224 145 / 72%);
  border-radius: 0.55rem;
  content: "";
  pointer-events: none;
}

.wedding-red-envelope--groom {
  transform: translate(-50%, -50%) rotate(-12deg);
}

.wedding-red-envelope--bride {
  transform: translate(-50%, -50%) rotate(12deg);
}

.wedding-red-envelope__seal {
  z-index: 1;
  display: grid;
  width: 2.8rem;
  aspect-ratio: 1;
  place-items: center;
  border: 2px solid #fff0bd;
  border-radius: 50%;
  color: #9c1b15;
  background: radial-gradient(circle at 35% 30%, #fff1bd, #e5b748 75%);
  box-shadow: 0 3px 8px rgb(88 25 14 / 28%);
  font-family: serif;
  font-size: 1.65rem;
  line-height: 1;
}

.wedding-envelope-button.is-opening .wedding-red-envelope--groom {
  animation: wedding-envelope-jump-left 650ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.wedding-envelope-button.is-opening .wedding-red-envelope--bride {
  animation: wedding-envelope-jump-right 650ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.wedding-envelope-button__hint {
  position: absolute;
  bottom: 1rem;
  left: 50%;
  color: #8c3717;
  font-size: clamp(0.7rem, 1.5vw, 0.9rem);
  transform: translateX(-50%);
  transition: opacity 180ms ease;
  white-space: nowrap;
}

.wedding-envelope-button.is-opening .wedding-envelope-button__hint {
  opacity: 0;
}

.wedding-qr-reveal-enter-active {
  transition: opacity 450ms ease, transform 450ms ease;
}

.wedding-qr-reveal-enter-from {
  opacity: 0;
  transform: translateY(1.25rem);
}

@keyframes wedding-envelope-jump-left {
  0% {
    transform: translate(-50%, -50%) rotate(-12deg) scale(1);
    opacity: 1;
  }

  45% {
    transform: translate(calc(-50% - 0.75rem), -78%) rotate(-23deg) scale(1.05);
    opacity: 1;
  }

  100% {
    transform: translate(calc(-50% - 3rem), -50%) rotate(-35deg) scale(0.5);
    opacity: 0;
  }
}

@keyframes wedding-envelope-jump-right {
  0% {
    transform: translate(-50%, -50%) rotate(12deg) scale(1);
    opacity: 1;
  }

  45% {
    transform: translate(calc(-50% + 0.75rem), -78%) rotate(23deg) scale(1.05);
    opacity: 1;
  }

  100% {
    transform: translate(calc(-50% + 3rem), -50%) rotate(35deg) scale(0.5);
    opacity: 0;
  }
}

.wedding-qr-item img {
  width: clamp(240px, 31vw, 340px);
  max-width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
  border: 10px solid rgb(255 250 244 / 92%);
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 18px 38px rgb(83 55 27 / 22%);
}

.wedding-qr-download {
  min-height: 2.75rem;
  padding: 0.6rem 1.1rem;
  border: 1px solid #9a3e17;
  border-radius: 999px;
  color: #fffaf4;
  background: #9a3e17;
  font: inherit;
  font-size: 0.95rem;
  cursor: pointer;
  transition: background-color 180ms ease, color 180ms ease;
}

.wedding-qr-download:hover {
  color: #9a3e17;
  background: transparent;
}

.wedding-qr-download:focus-visible {
  outline: 3px solid #9a3e17;
  outline-offset: 3px;
}

.thank-you-section {
  display: grid;
  min-height: 70svh;
  place-items: center;
  padding: clamp(3.5rem, 9vw, 7rem) 1.25rem;
  color: #70412c;
  background:
    radial-gradient(ellipse at 18% 20%, rgb(255 255 255 / 78%), transparent 48%),
    #f7f0d7;
}

.thank-you-section__inner {
  width: min(100%, 1120px);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: clamp(2rem, 7vw, 6rem);
}

.thank-you-section__copy {
  max-width: 34rem;
  font-family: "Segoe UI", "Noto Sans", Arial, sans-serif;
}

.thank-you-section__eyebrow {
  margin-bottom: 0.85rem;
  color: #9a6547;
  font-size: 0.75rem;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.thank-you-section__copy h2 {
  margin: 0 0 1.25rem;
  color: #8c3717;
  font-family: Georgia, "Times New Roman", serif;
  font-size: clamp(2.4rem, 5vw, 4rem);
  font-weight: 400;
}

.thank-you-section__copy > p:not(.thank-you-section__eyebrow) {
  font-size: clamp(1rem, 1.5vw, 1.15rem);
  line-height: 1.9;
}

.thank-you-section__signature {
  margin-top: 1.5rem;
  color: #8c3717;
}

.thank-you-section__signature strong {
  display: inline-block;
  margin-top: 0.35rem;
  font-size: 1.2em;
  font-weight: 600;
}

.thank-you-section__photo-frame {
  position: relative;
  overflow: hidden;
  width: 100%;
  min-height: clamp(18rem, 36vw, 26rem);
  aspect-ratio: 4 / 3;
  border: 1px solid #c6a36a;
  background: linear-gradient(145deg, rgb(255 255 255 / 34%), rgb(236 222 190 / 24%));
  box-shadow:
    0 20px 50px rgb(83 55 27 / 12%),
    inset 0 0 0 0.65rem #f7f0d7,
    inset 0 0 0 0.72rem rgb(198 163 106 / 65%);
}

.thank-you-section__photo-frame > img {
  position: absolute;
  inset: 0.72rem;
  width: calc(100% - 1.44rem);
  height: calc(100% - 1.44rem);
  display: block;
  border-radius: 2px;
  object-fit: cover;
  object-position: center;
  background: #f7f0d7;
}

.thank-you-fade-enter-active,
.thank-you-fade-leave-active {
  transition: opacity 700ms ease;
}

.thank-you-fade-enter-from,
.thank-you-fade-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .wish-dialog {
    width: calc(100vw - 1rem);
  }

  .wish-form {
    gap: 0.5rem;
    padding: 1rem;
  }

  .wish-form h2 {
    margin-bottom: 0.25rem;
    font-size: 1.35rem;
  }

  .wish-form input,
  .wish-form textarea {
    padding: 0.55rem 0.65rem;
  }

  .wish-form textarea {
    min-height: 3.25rem;
  }

  .wish-form__actions {
    margin-top: 0.25rem;
  }

  .wish-form__actions button {
    min-height: 2.5rem;
    padding: 0.55rem 0.85rem;
  }

  .invitation-section {
    gap: 1.5rem;
  }

  .invitation-book-layout {
    width: 92vw;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.5rem;
  }

  .invitation-book-frame {
    width: min(92vw, 420px);
    aspect-ratio: 0.72;
  }

  .invitation-section__desktop-hint {
    display: none;
  }

  .invitation-section__mobile-hint {
    display: block;
  }

  .invitation-book {
    display: none;
  }

  .invitation-mobile-book {
    position: relative;
    display: grid;
    width: 100%;
    height: 100%;
    overflow: hidden;
    place-items: center;
    border-radius: 18px;
    background: rgb(255 250 244 / 72%);
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
  }

  .invitation-mobile-book:active {
    cursor: grabbing;
  }

  .invitation-mobile-book:focus-visible {
    outline: 3px solid #9a3e17;
    outline-offset: 6px;
  }

  .invitation-mobile-book img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
    -webkit-user-drag: none;
  }

  .invitation-mobile-book__page {
    position: absolute;
    right: 0.75rem;
    bottom: 0.75rem;
    padding: 0.25rem 0.55rem;
    border-radius: 999px;
    color: #fffaf4;
    background: rgb(48 38 32 / 68%);
    font-size: 0.75rem;
  }

  .invitation-book-layout .invitation-book-frame {
    grid-column: 1 / -1;
    grid-row: 1;
  }

  .wedding-countdown--groom {
    grid-column: 1;
    grid-row: 2;
  }

  .wedding-countdown--bride {
    grid-column: 1;
    grid-row: 3;
  }

  .wedding-countdown {
    width: min(100%, 28rem);
    justify-self: center;
    gap: 0.55rem;
  }

  .wedding-countdown__units {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .wedding-countdown__units span {
    min-height: 46px;
    font-size: 0.75rem;
  }

  .wedding-countdown__map {
    height: clamp(140px, 42vw, 190px);
  }

  .wedding-qr-section {
    gap: 2rem;
  }

  .wedding-qr-list {
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
  }

  .wedding-qr-item img {
    width: min(70vw, 260px);
    border-width: 6px;
    border-radius: 12px;
  }

  .thank-you-section {
    min-height: auto;
    padding: 3.5rem 1.25rem;
  }

  .thank-you-section__inner {
    grid-template-columns: minmax(0, 1fr);
    gap: 2rem;
  }

  .thank-you-section__photo-frame {
    min-height: 16rem;
  }
}
</style>
