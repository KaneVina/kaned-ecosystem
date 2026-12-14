/**
 * citation-js with its DOI, BibTeX and CSL plugins, imported together so they register on the same core.
 * Loaded on demand by the "Trích dẫn" page only. The IEEE style (CC BY-SA 3.0, Citation Style Language) is added once.
 */
import { Cite, plugins } from '@citation-js/core';
import '@citation-js/plugin-doi';
import '@citation-js/plugin-bibtex';
import '@citation-js/plugin-csl';
import ieeeCsl from './ieee.csl?raw';

const csl = plugins.config.get('@csl') as unknown as { styles: { add(name: string, xml: string): void; has(name: string): boolean } };
if (!csl.styles.has('ieee')) csl.styles.add('ieee', ieeeCsl);

export { Cite };
