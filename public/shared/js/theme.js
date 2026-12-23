(() => {
  'use strict';

  const cacheKey = 'foodPlaceSystemTheme';
  const colorPattern = /^#[0-9a-f]{6}$/i;
  const themeStyle = document.createElement('style');
  themeStyle.textContent = `
    body { background-color: var(--fp-canvas) !important; color: var(--fp-text) !important; }
    html body #app > aside, html body #app-header, html body #portal .po-top, html body .topbar {
      background: var(--fp-sidebar) !important; color: var(--fp-sidebar-ink) !important;
    }
    html body #app > aside nav button.on, html body #app-header .nv.on {
      background: var(--fp-accent) !important; color: var(--fp-accent-ink) !important;
    }
    html body :is(.panel, .admin-card, .summary, .xl-book, .menu, .slip, .lp-card, .login-card, .sa-card) {
      background-color: var(--fp-surface) !important; border-radius: var(--fp-radius);
    }
    html body .lp-brand {
      background: linear-gradient(155deg, var(--fp-sidebar), color-mix(in srgb, var(--fp-sidebar) 74%, var(--fp-accent))) !important;
    }
    html body .btn:not(.ghost):not(.danger):not(.out-btn), html body .primary, html body .login-btn {
      background: var(--fp-accent) !important; color: var(--fp-accent-ink) !important;
    }
    @media (min-width: 860px) {
      html body #portal .po-nav { background: var(--fp-sidebar) !important; }
    }
  `;
  document.head.appendChild(themeStyle);

  function readableText(color) {
    const rgb = color.slice(1).match(/.{2}/g).map(part => parseInt(part, 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    const luminance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    const whiteContrast = 1.05 / (luminance + .05);
    const darkContrast = (luminance + .05) / .05;
    return darkContrast > whiteContrast ? '#201e1e' : '#ffffff';
  }

  function apply(theme) {
    if (!theme || !['accent', 'canvas', 'surface', 'text', 'sidebar'].every(key => colorPattern.test(theme[key]))) return false;
    const root = document.documentElement;
    const vars = {
      '--fp-accent': theme.accent,
      '--fp-canvas': theme.canvas,
      '--fp-surface': theme.surface,
      '--fp-text': theme.text,
      '--fp-sidebar': theme.sidebar,
      '--fp-sidebar-ink': readableText(theme.sidebar),
      '--fp-accent-ink': readableText(theme.accent),
      '--fp-radius': `${Math.min(24, Math.max(10, Number(theme.radius) || 16))}px`,
      '--bg': theme.canvas,
      '--card': theme.surface,
      '--ink': theme.text,
      '--accent': theme.accent,
      '--accent-h': theme.accent,
      '--accent-bg': `color-mix(in srgb, ${theme.accent} 10%, white)`,
      '--brand-blue': theme.accent,
      '--brand-blue-dark': theme.accent,
      '--brand-blue-soft': `color-mix(in srgb, ${theme.accent} 10%, white)`,
      '--blue': theme.accent,
      '--blue-d': theme.accent,
      '--blue-soft': `color-mix(in srgb, ${theme.accent} 10%, white)`,
      '--r': `${Math.min(24, Math.max(10, Number(theme.radius) || 16))}px`
    };
    Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, value));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme.sidebar;
    return true;
  }

  window.FoodPlaceTheme = { apply, readableText };

  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (saved) apply(saved);
  } catch (error) {
    console.warn('Saved Food Place theme could not be loaded:', error);
  }

  fetch('/super-admin/api/theme', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error(`Theme request failed (${response.status})`);
      return response.json();
    })
    .then(data => {
      if (!apply(data.theme)) throw new Error('Server returned an invalid theme');
      try {
        localStorage.setItem(cacheKey, JSON.stringify(data.theme));
      } catch (error) {
        console.warn('Food Place theme could not be cached:', error);
      }
    })
    .catch(error => console.warn('System theme could not be refreshed:', error));
})();
