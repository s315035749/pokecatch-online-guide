import { basename } from 'node:path';

export declare const data: string[];

export default {
  watch: ['../../../public/sprites/pokemon/*.png'],
  load(files: string[]) {
    return files.map(file => basename(file));
  }
};
