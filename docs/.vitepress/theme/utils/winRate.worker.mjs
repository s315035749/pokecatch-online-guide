import { simulate } from './winRate.mjs';
self.onmessage = ({data}) => {
  try {
    const result=simulate(data, progress=>self.postMessage({progress}));
    self.postMessage({result});
  } catch {
    self.postMessage({error:true});
  }
};
