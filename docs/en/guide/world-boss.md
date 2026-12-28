---
aside: false
---

# World Boss

<script setup>
import { onMounted } from 'vue'
import { withBase } from 'vitepress'
const target = withBase('/en/guide/legendary-challenges?mode=world-boss')
onMounted(() => {
  const url = new URL(target, window.location.origin)
  const params = new URLSearchParams(location.search)
  for (const key of ['boss', 'diff', 'phase']) {
    if (params.has(key)) url.searchParams.set(key === 'phase' ? 'diff' : key, params.get(key))
  }
  window.location.replace(url)
})
</script>

<a :href="target">Open World Boss in Elite Challenges</a>
