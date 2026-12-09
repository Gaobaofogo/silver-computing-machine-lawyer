// Apple UI design tokens – exported as a JS object and injected as CSS variables
// Placeholder values follow Apple HIG; replace with exact palette when available.

export const colorTokens = {
  // System colors
  systemBackground: "#FFFFFF",
  systemFill: "#F2F2F2",
  label: "#000000",
  secondaryLabel: "#3C3C43",
  tertiaryLabel: "#6E6E73",
  quaternaryLabel: "#C7C7CC",
  systemBlue: "#0A84FF",
  systemRed: "#FF3B30",
  systemGreen: "#32D74B",
  systemGray: "#8E8E93",
  // Semantic brand colors
  primary: "#0A84FF",
  secondary: "#5856D6",
  accent: "#FF9500",
  error: "#FF3B30",
  warning: "#FFCC00",
  success: "#32D74B",
};

export const typographyTokens = {
  fontFamilySystem: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  sizeXs: "12px",
  sizeSm: "14px",
  sizeMd: "17px",
  sizeLg: "20px",
  sizeXl: "28px",
  weightRegular: 400,
  weightMedium: 500,
  weightBold: 700,
};

export const spacingTokens = {
  0: "0px",
  4: "4px",
  8: "8px",
  12: "12px",
  16: "16px",
  24: "24px",
  32: "32px",
  40: "40px",
  48: "48px",
  64: "64px",
  80: "80px",
  96: "96px",
};

export const elevationTokens = {
  elevation1: "0px 1px 3px rgba(0,0,0,0.12)",
  elevation2: "0px 4px 6px rgba(0,0,0,0.16)",
  elevation3: "0px 10px 20px rgba(0,0,0,0.20)",
};

export const radiusTokens = {
  radiusSmall: "4px",
  radiusMedium: "8px",
  radiusLarge: "12px",
};

/**
 * Injects the above tokens as CSS custom properties on the document root.
 * Call this once (e.g., in `main.tsx`) before the app renders.
 */
export function injectAppleTokens() {
  const root = document.documentElement;
  // Colors
  Object.entries(colorTokens).forEach(([key, value]) => {
    root.style.setProperty(`--color-${key}`, value);
  });
  // Typography (simple key mapping)
  Object.entries(typographyTokens).forEach(([key, value]) => {
    root.style.setProperty(`--font-${key}`, String(value));
  });
  // Spacing
  Object.entries(spacingTokens).forEach(([key, value]) => {
    root.style.setProperty(`--space-${key}`, value);
  });
  // Elevation
  Object.entries(elevationTokens).forEach(([key, value]) => {
    root.style.setProperty(`--shadow-${key}`, value);
  });
  // Radius
  Object.entries(radiusTokens).forEach(([key, value]) => {
    root.style.setProperty(`--radius-${key}`, value);
  });
}
