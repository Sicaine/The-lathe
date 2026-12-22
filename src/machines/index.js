import { SPECS, dialStep, fits, minStickOut, spec } from './specs.js';
import { praktikant, commodor } from './weiler.js';
import { emcomat } from './emco.js';
import { compact5 } from './compact.js';

/** Model builder per machine id. Add new machines here and in specs.js. */
const BUILDERS = { 'compact-5': compact5, 'praktikant-gsd': praktikant, 'emcomat-17d': emcomat, 'commodor-180-gsd': commodor };

export const buildMachine = (id, kit) => BUILDERS[id](kit, spec(id));
export { SPECS, dialStep, fits, minStickOut, spec };
