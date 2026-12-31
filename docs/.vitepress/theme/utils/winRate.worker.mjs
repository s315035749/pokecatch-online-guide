import { simulate } from './winRate.mjs';
import { winModel } from './winModes.mjs';
const send=payload=>self.postMessage({model:winModel,...payload});
self.onmessage = ({data}) => {
  if(!winModel||data?.model!==winModel)return send({error:'model'});
  try {
    const result=simulate(data.request,progress=>send({progress}));
    send({result});
  } catch {
    send({error:true});
  }
};
