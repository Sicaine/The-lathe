import { SPECS, spec } from './specs.js';
import { praktikant, commodor } from './weiler.js';
import { emcomat } from './emco.js';

/** Model builder per machine id. Add new machines here and in specs.js. */
const BUILDERS = { 'praktikant-gsd': praktikant, 'emcomat-17d': emcomat, 'commodor-180-gsd': commodor };

export const buildMachine = (id, kit) => BUILDERS[id](kit, spec(id));
export { SPECS, spec };
