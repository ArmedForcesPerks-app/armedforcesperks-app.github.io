// The category buttons (Food, Shopping, and the rest) in the order every button row on this website uses: A to Z by name.
// Chris (Dec 29): "alphabetize the categories". The rules file (deals-lib.js, copied from the app) keeps the app's own order, so
// the order lives here, in one place, for the Deals page and Near Me. Home's buttons are plain HTML in the same order, and a
// test makes sure they match.

import { CATEGORY_GROUPS } from './deals-lib.js';

export const CATEGORIES_A_TO_Z = [...CATEGORY_GROUPS].sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }));
