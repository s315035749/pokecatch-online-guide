import {solveWorld} from './worldBossBox.mjs';

self.onmessage=event=>{
  const report=solveWorld(event.data,progress=>self.postMessage({progress}));
  self.postMessage({report});
};
