/** Plan view of the cutting end, as seen from above. */
const S = {
  rough: '<path class="h" d="M22 60V26h16v34z"/><path class="e" d="M12 10l22 4-4 18-16-2z"/>',
  finish: '<path class="h" d="M22 60V28h16v32z"/><path class="e" d="M13 8l20 12-5 16-15-6z"/>',
  hssRight: '<path class="s" d="M20 60V24l-6-12 24 6v42z"/>',
  chamfer: '<path class="h" d="M22 60V32h16v28z"/><path class="e" d="M30 6l14 14-14 14-14-14z"/>',
  profile: '<path class="h" d="M22 60V34h16v26z"/><path class="e" d="M30 5l8 24-8 8-8-8z"/>',
  groove: '<path class="h" d="M20 60V26h20v34z"/><path class="e" d="M25 8h10l-1.5 20h-7z"/>',
  part: '<path class="h" d="M18 60V36h24v24z"/><path class="s" d="M26 14h7v24h-7z"/><path class="e" d="M25 7h9l-1 8h-7z"/>',
  thread: '<path class="h" d="M20 60V28h20v32z"/><path class="e" d="M30 6l9 16v8H21v-8z"/>',
  knurl: '<path class="h" d="M20 60V30h20v30z"/><path class="s" d="M14 10h32v20H14z"/><path class="l" d="M16 28l12-16M24 28l12-16M32 28l12-16M28 28 16 12M36 28 24 12M44 28 32 12"/>',
  bore: '<path class="h" d="M22 60V14h12v46z"/><path class="e" d="M34 8 20 6l2 12h12z"/>',
  threadInt: '<path class="h" d="M20 60V14h12v46z"/><path class="e" d="M44 12 32 6v12z"/>',
};
export const toolIcon = (tool) => `<svg viewBox="0 0 60 62" class="ticon g-${tool.grade}" aria-hidden="true">${S[tool.type] ?? ''}</svg>`;
