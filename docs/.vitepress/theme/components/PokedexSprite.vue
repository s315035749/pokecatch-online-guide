<script lang="ts">
import { data as files } from '../utils/pokedexSprites.data';
import { pokemonSpriteId, pokemonSpriteUrl } from '../utils/sprite';

const available = new Set(files);
const placeholder = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' +
  '<circle cx="24" cy="24" r="19" fill="#64748b"/>' +
  '<text x="24" y="33" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="bold" fill="white">?</text></svg>'
)}`;

function spriteUrl(id: number) {
  // Passing the species number would silently substitute the base form.
  return available.has(`${pokemonSpriteId(id)}.png`) ? pokemonSpriteUrl(id) : placeholder;
}

function onError(event: Event) {
  const img = event.currentTarget as HTMLImageElement;
  if (img.getAttribute('src') !== placeholder) img.src = placeholder;
}
</script>

<script setup lang="ts">
defineProps<{ monId: number }>();
</script>

<template>
  <img :key="monId" :src="spriteUrl(monId)" @error="onError" />
</template>
