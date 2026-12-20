// VitePress reads the report at build time so other pages only load the footer fields.
import farming from '../../data/farming-0.6.29.json';

declare const data: { version: string; updatedAt: string };
export { data };

export default {
  load() {
    // Date of the verified simulation run, independent of the site build and game clock.
    return { version: farming.source.version, updatedAt: '2026-12-20' };
  },
};
