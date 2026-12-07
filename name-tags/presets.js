// The browser's laser layout preference. Core/CLI defaults retain the original R style.
import { DEFAULT_STYLE } from './core/request.js';

export const BALANCED_STYLE = Object.freeze({
  degree_name_overlap: 0.8,
  prop_dist: DEFAULT_STYLE.prop_dist,
  optimizer: Object.freeze({
    // Leave room for short or unequal lines: overly narrow width/twist
    // preferences can collapse the lower line or eliminate every whole twist.
    ratio_mean_b2b3_w: 0.2, ratio_sd_b2b3_w: 0.2,
    ratio_mean_b1_b2b3_w: 0.98, ratio_sd_b1_b2b3_w: 0.025,
    sd_ntwists: 0.7,
  }),
});

export const DNA_STYLE = Object.freeze({
  degree_name_overlap: 0.78,
  prop_dist: 0.28,
  optimizer: Object.freeze({
    ...BALANCED_STYLE.optimizer,
    ratio_mean_b1b2_w: 3.02, ratio_sd_b1b2_w: 6.59,
    ratio_mean_b1b2_h: 5.05, ratio_sd_b1b2_h: 0.75,
  }),
});

// Switching presets restores every proportion any preset controls.
const originalOptimizer = Object.fromEntries(Object.keys(DNA_STYLE.optimizer).map(key =>
  [key, DEFAULT_STYLE.optimizer[/** @type {keyof typeof DNA_STYLE.optimizer} */ (key)]]));
const originalStyle = {
  degree_name_overlap: DEFAULT_STYLE.degree_name_overlap,
  prop_dist: DEFAULT_STYLE.prop_dist,
  optimizer: originalOptimizer,
};

// The angled-corners design's proportions: the R drawer's "rethink_priorities" group
// settings, which keep the top line about three quarters of the bottom row's width so
// the corner can turn down beside it.
export const CORNERS_STYLE = Object.freeze({
  ...originalStyle,
  optimizer: Object.freeze({
    ...originalOptimizer,
    ratio_mean_b2b3_w: 0.5, ratio_sd_b2b3_w: 0.5,
    ratio_mean_b1_b2b3_w: 0.75,
  }),
});

/** @type {Record<string, {degree_name_overlap: number, prop_dist: number, optimizer: Record<string, number>}>} */
export const LAYOUT_PRESETS = {
  dna: DNA_STYLE,
  balanced: { ...BALANCED_STYLE, optimizer: { ...originalOptimizer, ...BALANCED_STYLE.optimizer } },
  original: originalStyle,
  corners: CORNERS_STYLE,
};
