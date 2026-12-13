<script setup lang="ts">
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline';

import imgPa012151 from '~/assets/carousel/PA012151b.jpg';
import imgPa012165 from '~/assets/carousel/PA012165b.jpg';
import img1 from '~/assets/carousel/IMG_5209.JPG';
import img2 from '~/assets/carousel/IMG_5210.JPG';
import img3 from '~/assets/carousel/IMG_5211.JPG';

const images = [imgPa012151, imgPa012165, img1, img2, img3];

const currentIndex = ref(0);
const viewportRef = ref<HTMLElement | null>(null);
const isTransitioning = ref(true);

const INTERVAL_MS = 5_000;
let timer: ReturnType<typeof setInterval> | null = null;

const prefersReducedMotion = ref(false);

const SWIPE_THRESHOLD = 50;
const DRAG_START_THRESHOLD = 12;

let pointerStartX = 0;
let pointerStartY = 0;
let pointerDragging = false;
let pointerVerticalScroll = false;

const trackStyle = computed(() => ({
  transform: `translateX(-${currentIndex.value * 100}%)`,
  transition: isTransitioning.value ? 'transform 500ms ease-in-out' : 'none',
}));

function goTo(index: number) {
  isTransitioning.value = true;
  currentIndex.value = index;
  resetTimer();
}

function next() {
  goTo((currentIndex.value + 1) % images.length);
}

function prev() {
  goTo((currentIndex.value - 1 + images.length) % images.length);
}

function startTimer() {
  if (prefersReducedMotion.value) return;
  timer = setInterval(next, INTERVAL_MS);
}

function stopTimer() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function resetTimer() {
  stopTimer();
  startTimer();
}

function isInteractiveTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('button, a, [role="tab"]'));
}

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (isInteractiveTarget(event.target)) return;

  pointerStartX = event.clientX;
  pointerStartY = event.clientY;
  pointerDragging = false;
  pointerVerticalScroll = false;
  viewportRef.value?.setPointerCapture(event.pointerId);
}

function onPointerMove(event: PointerEvent) {
  if (!viewportRef.value?.hasPointerCapture(event.pointerId)) return;

  const deltaX = event.clientX - pointerStartX;
  const deltaY = event.clientY - pointerStartY;

  if (
    Math.abs(deltaX) <= DRAG_START_THRESHOLD
    && Math.abs(deltaY) <= DRAG_START_THRESHOLD
  ) {
    return;
  }

  if (Math.abs(deltaY) > Math.abs(deltaX)) {
    pointerVerticalScroll = true;
    viewportRef.value.releasePointerCapture(event.pointerId);
    return;
  }

  pointerDragging = true;
}

function onPointerUp(event: PointerEvent) {
  if (!viewportRef.value?.hasPointerCapture(event.pointerId)) return;

  viewportRef.value.releasePointerCapture(event.pointerId);

  if (isInteractiveTarget(event.target)) return;

  const deltaX = event.clientX - pointerStartX;

  if (pointerVerticalScroll) return;

  if (pointerDragging) {
    if (Math.abs(deltaX) >= SWIPE_THRESHOLD) {
      if (deltaX < 0) next();
      else prev();
    }
    return;
  }

  next();
}

onMounted(() => {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  prefersReducedMotion.value = mq.matches;
  mq.addEventListener('change', (e) => {
    prefersReducedMotion.value = e.matches;
  });

  startTimer();
});

watch(prefersReducedMotion, (reduced) => {
  if (reduced) stopTimer();
  else startTimer();
});

onUnmounted(() => {
  stopTimer();
});
</script>

<template>
  <div
    class="relative w-full aspect-4/3 overflow-hidden select-none"
    role="region"
    aria-roledescription="carousel"
    aria-label="Image carousel"
  >
    <div
      ref="viewportRef"
      class="h-full w-full touch-pan-y cursor-pointer"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <!-- Track -->
      <div class="flex h-full w-full" :style="trackStyle">
        <div
          v-for="(src, i) in images"
          :key="i"
          class="min-w-full h-full"
          role="group"
          :aria-roledescription="'slide'"
          :aria-label="`Slide ${i + 1} of ${images.length}`"
          :aria-hidden="i !== currentIndex"
        >
          <img
            :src="src"
            :alt="`Carousel image ${i + 1}`"
            class="pointer-events-none object-cover h-full w-full"
            draggable="false"
          />
        </div>
      </div>
    </div>

    <!-- Arrows -->
    <UiIconButton
      class="absolute left-2 top-1/2 z-10 -translate-y-1/2 bg-white/40"
      aria-label="Previous slide"
      @click.stop="prev"
    >
      <ChevronLeftIcon class="h-4 w-4" />
    </UiIconButton>
    <UiIconButton
      class="absolute right-2 top-1/2 z-10 -translate-y-1/2 bg-white/40"
      aria-label="Next slide"
      @click.stop="next"
    >
      <ChevronRightIcon class="h-4 w-4" />
    </UiIconButton>

    <!-- Dots -->
    <div
      class="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 flex gap-2"
      role="tablist"
      aria-label="Slide navigation"
    >
      <button
        v-for="(_, i) in images"
        :key="i"
        class="h-3 w-3 rounded-full transition-colors"
        :class="
          i === currentIndex ? 'bg-primary' : 'bg-white/50 hover:bg-primary/70'
        "
        :aria-label="`Go to slide ${i + 1}`"
        :aria-selected="i === currentIndex"
        role="tab"
        @click.stop="goTo(i)"
      />
    </div>

    <!-- Screen reader live region -->
    <div class="sr-only" aria-live="polite" aria-atomic="true">
      Slide {{ currentIndex + 1 }} of {{ images.length }}
    </div>
  </div>
</template>