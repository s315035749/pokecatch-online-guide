<script setup>
import {computed} from 'vue';
import {withBase} from 'vitepress';

const props=defineProps({tier:[String,Number],label:String});
const kinds=['common','uncommon','rare','legendary','mega'];
const file=computed(()=>typeof props.tier==='number'?'geode-'+kinds[props.tier]:
  props.tier==='candy'?'rare-candy':'event-shard');
</script>

<template>
  <img class="ug-reward-icon" :data-kind="kinds[tier]??tier"
    :src="withBase('/underground/'+file+'.png')" :title="label" alt="" width="24" height="24" />
</template>

<style scoped>
.ug-reward-icon {display:inline-block;width:24px;height:24px;flex:none;object-fit:contain;image-rendering:pixelated;vertical-align:middle;}
</style>
