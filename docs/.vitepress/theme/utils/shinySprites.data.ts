import { basename } from 'node:path';

export declare const data: string[];

export default {
  watch: ['../../../public/sprites/pokemon/shiny/*.png'],
  load(files: string[]) {
    return files.map(file => basename(file));
  }
};
