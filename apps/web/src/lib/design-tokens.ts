// Design tokens para a interface JudisAdvocacia (MVP)
// Estilo: Apple HIG (Human Interface Guidelines) adaptado a Tailwind + Radix UI
// - Primary navy #1e3a5f mantido (ADR-0011, Q5/Q9)
// - Cores de sistema Apple (azul, verde, vermelho, laranja, cinza) para estados
// - Tipografia estilo iOS (SF Pro text styles mapeadas para Inter)
// - Espaçamento 4pt base grid, cantos arredondados, sombras sutis, fundos translúcidos

// --- Paleta de cores (base + sistema Apple) ---
export const colors = {
  // Brand (ADR-0011)
  primary: '#1e3a5f', // Azul marinho Judis
  secondary: '#3a5a70',

  // Sistema Apple-like (WCAG 2.2 AA)
  systemBlue: '#007AFF',
  systemGreen: '#00CC66',
  systemRed: '#EF5350',
  systemYellow: '#FFC107',
  systemOrange: '#FF9F0A',
  systemPurple: '#9C27B0',
  systemGray: '#6C6969',
  systemGrayLight: '#E5E7EB',

  // Semantic
  success: '#00CC66',
  error: '#EF5350',
  warning: '#FFC107',
  info: '#007AFF',

  // Fundos / superfícies
  background: '#ffffff',
  backgroundSecondary: '#F8FAFC', // fundo secundário (inset-grouped)
  surface: '#f3f4f6',
  surfaceElevated: '#FFFFFF',
  card: '#ffffff',

  // Texto
  text: '#1D1B2A',
  textSecondary: '#6C6969',
  textMuted: '#9A989A',
  muted: '#6C6969',

  // Borda
  border: '#E5E7EB',
  borderLight: '#D1D1D1',
};

// --- Tipografia estilo iOS (interpretação em Inter / modular scale) ---
export const typography = {
  // Títulos grandes (SF Large Title ~34px / 28pt)
  largeTitle: '2.125rem',
  // Títulos de seção (SF Title 1 ~28px / 22pt)
  title1: '1.75rem',
  title2: '1.5rem',
  title3: '1.3125rem',
  // Base (alias para body)
  base: '1rem',
  // Corpo (SF Body ~17px)
  body: '1rem',
  bodySemibold: '1rem',
  // Chamada (SF Callout ~16px)
  callout: '0.9375rem',
  // Pequeno (SF Footnote ~13px / Subhead ~15px)
  subhead: '0.875rem',
  footnote: '0.75rem',
  // Captions
  caption1: '0.6875rem',
  caption2: '0.625rem',
};

// Escala de pesos (SF usa pesos variáveis; Inter aproximado)
export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
};

// --- Breakpoints mobile-first ---
export const breakpoints = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  lg2: '1280px',
  xl: '1920px',
};

// --- Espaçamento (base grid 4pt) ---
export const spacing = {
  xs: '0.25rem', // 4px
  sm: '0.5rem', // 8px
  md: '0.75rem', // 12px
  lg: '1rem', // 16px
  xl: '1.25rem', // 20px
  xxl: '1.5rem', // 24px
  xxxl: '2rem', // 32px
};

// --- Border radius (concentric corners Apple) ---
export const radius = {
  sm: '0.5rem', // 8px
  md: '0.75rem', // 12px
  lg: '1rem', // 16px
  xl: '1.25rem', // 20px
  full: '9999px',
};

// --- Componentes (Radix UI + Tailwind) ---
export const components = {
  button: {
    base: 'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
    primary: 'bg-primary text-white hover:bg-primary/90 disabled:opacity-50',
    secondary: 'bg-secondary text-primary hover:bg-secondary/90',
    outline: 'border border-border text-primary hover:bg-primary/5',
    ghost: 'bg-transparent text-primary hover:bg-primary/5',
    danger: 'bg-error text-white hover:bg-error/90 disabled:opacity-50',
  },
  input: {
    base: 'w-full rounded-lg border border-border px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary focus:border-primary',
    label: 'block text-sm font-medium text-secondary mb-1',
    placeholder: 'text-muted',
  },
  card: {
    base: 'bg-card rounded-xl border border-border shadow-sm',
    inset: 'bg-backgroundSecondary rounded-xl border border-border shadow-inner', // inset-grouped list
  },
  modal: {
    base: 'fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto',
    overlay: 'fixed inset-0 bg-black/40 backdrop-blur-sm z-40',
    dialog: 'bg-white rounded-2xl shadow-xl border border-border w-full max-w-2xl p-6 relative',
  },
  tooltip: {
    base: 'absolute z-50 rounded-lg bg-white/95 border border-border p-2 text-sm text-muted max-w-xs shadow-sm',
  },
  chip: {
    base: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-sm font-medium text-white',
    close: 'ml-1.5 text-xs text-muted hover:text-text',
  },
  sidebar: {
    base: 'w-64 flex flex-col bg-background border-r border-border p-4',
    header: 'flex items-center gap-2 mb-6',
    sectionTitle: 'text-xs font-semibold text-uppercase tracking-wider text-muted mb-2',
    navLink: 'block px-3 py-2 rounded-lg hover:bg-primary/5 hover:text-primary transition-colors',
    navLinkActive: 'bg-primary text-white',
    dropdown: 'w-full rounded-lg border border-border px-4 py-2 text-sm focus:ring-2 focus:ring-primary',
    roleBadge: 'px-2 py-1 rounded-lg bg-primary/10 text-primary text-xs border border-primary/20 text-center',
  },
};

// --- Estados de UI ---
export const states = {
  loading: 'animate-pulse',
  error: 'text-error',
  success: 'text-success',
  disabled: 'opacity-50 cursor-not-allowed',
};

// Efeito translúcido (Apple material)
export const glass = {
  light: 'bg-white/80 backdrop-blur-md',
  dark: 'bg-black/20 backdrop-blur-md',
};