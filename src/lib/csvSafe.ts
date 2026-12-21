/** CSV cell encoder that neutralises spreadsheet formulas (=, +, -, @, tab, CR) while leaving plain numbers (incl. negatives) numeric. */
const NUMERIC = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
export const csvCell = (v: unknown): string => {
  let s = v === null || v === undefined ? "" : String(v);
  if (typeof v !== "number" && !NUMERIC.test(s) && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
