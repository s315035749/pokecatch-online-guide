import {createBlockComputer} from './computeBlock.mjs';
const computeBlock=createBlockComputer();
self.onmessage=({data})=>computeBlock(data,message=>self.postMessage(message));
