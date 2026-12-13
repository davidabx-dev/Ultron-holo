const paths = {
  wave: '<path d="M2 10v4m4-8v12m4-16v20m4-15v10m4-12v14m4-9v4"/>',
  spark:
    '<path d="M10 3c.7 5.1 2.4 6.9 7.5 7.5-5.1.7-6.8 2.4-7.5 7.5-.7-5.1-2.4-6.8-7.5-7.5C7.6 9.9 9.3 8.1 10 3Z"/><path d="M18.5 14.5c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3Z"/>',
  camera:
    '<path d="M3.5 7H6l2-3h8l2 3h2.5A1.5 1.5 0 0 1 22 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 18.5v-10A1.5 1.5 0 0 1 3.5 7Z"/><circle cx="12" cy="13" r="4"/>',
  eye: '<path d="M1.8 12S5 4.7 12 4.7 22.2 12 22.2 12 19 19.3 12 19.3 1.8 12 1.8 12Z"/><circle cx="12" cy="12" r="3.1"/>',
  full: '<path d="M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4m0 8v4a1 1 0 0 1-1 1h-4m-8 0H4a1 1 0 0 1-1-1v-4"/>',
  restore: '<path d="M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5"/>',
  play: '<path d="M6.5 4.9a1.25 1.25 0 0 1 1.92-1.07l11.2 7.11a1.25 1.25 0 0 1 0 2.12l-11.2 7.13a1.25 1.25 0 0 1-1.92-1.06z" fill="currentColor" stroke="none"/>',
  pause: '<path stroke-width="4.4" d="M7.7 5.5v13m8.6-13v13"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor" stroke="none"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3.3 7.3l8.7 5 8.7-5M12 12v10"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  orbit:
    '<circle cx="12" cy="12" r="6.7"/><path d="M5.25 11.3c-2.5 2.1-4 4-3.3 5.4 1.1 2.1 6.5 1.5 12.1-1.3S23.1 8.6 22 6.7c-.66-1.24-3.17-1.37-6.33-.57"/><circle cx="17.7" cy="13.2" r="1.4" fill="currentColor"/>',
  adjust:
    '<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/>',
  music:
    '<path d="M9 17V5l12-2v12"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="18" cy="15.5" rx="3" ry="2.5"/>',
  voice: '<path d="M3 10v4m4-9v14m4-11v8m4-5v3m4-11v6m-3-3h6"/>',
  mix: '<path d="M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-3m4-6c2-2 3-3 5-3h2m-3-3 3 3-3 3"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  wait: '<path d="M21 12a9 9 0 1 1-9-9"/>',
}
export type Icon = keyof typeof paths
export function icon(key: Icon) {
  return `<svg class="i-${key}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.68" aria-hidden="true">${paths[key]}</svg>`
}
