/*
 * Unified color palette — all severity/status colors at matching
 * saturation and brightness. Dusty, professional, cohesive.
 *
 * Built around the purple brand (#8b5cf6) as the anchor.
 * Severity colors follow a heat map: red → amber → slate → stone.
 */

// Severity levels
export const SEVERITY = {
  critical: "#c75456",   // dusty rose — danger without screaming
  high:     "#c9943a",   // dusty gold — warm caution
  medium:   "#6882ab",   // dusty steel blue — informational
  low:      "#8a8480",   // warm stone — background noise
};

// Functional colors
export const STATUS = {
  success: "#5f9a7e",    // sage green
  error:   "#c75456",    // matches critical
  pending: "#6b7280",    // neutral gray
};

// Brand
export const BRAND = "#8b5cf6";

// Sparkline trend
export const TREND = {
  up:   "#c75456",       // risk going up = bad = critical color
  down: "#5f9a7e",       // risk going down = good = sage green
  flat: "#6b7280",       // neutral
};

// Metric card accents
export const METRIC = {
  critical: "#c75456",
  uploads:  "#c9943a",
  sharing:  "#6882ab",
  users:    "#5f9a7e",
};

// Pie chart palette — 10 distinct colors at similar saturation
export const PIE = [
  "#6882ab",  // steel blue
  "#c75456",  // dusty rose
  "#c9943a",  // dusty gold
  "#5f9a7e",  // sage green
  "#8b5cf6",  // brand purple
  "#5ea5a0",  // dusty teal
  "#c97b4a",  // dusty copper
  "#a06bb5",  // dusty mauve
  "#8a9e4a",  // olive
  "#8a8480",  // warm stone
];

// Badge color map (used across all components)
export const BADGE_COLORS = SEVERITY;

// Risk score → color
export function riskColor(score) {
  if (score >= 80) return SEVERITY.critical;
  if (score >= 60) return SEVERITY.high;
  if (score >= 30) return SEVERITY.medium;
  return SEVERITY.low;
}
