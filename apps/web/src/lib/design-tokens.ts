// Design tokens para a interface JudisAdvocacia (MVP)

// Paleta de cores principal (WCAG 2.2 AA compliant)
export const colors = {
  primary: '#1e3a5f', // Azul marinho
  secondary: '#3a5a70',
  success: '#38a169', // Verde
  error: '#e53e3e', // Vermelho
  warning: '#d97706', // Âmbar
  info: '#0ea5e9',
  background: '#ffffff',
  surface: '#f3f4f6',
  text: '#111827',
  muted: '#6b7280',
  card: '#ffffff',
  border: '#e5e7eb',
};

// Tipografia (Inter escala modular)
export const typography = {
  base: '1rem',
  sm: '1.125rem',
  md: '1.25rem',
  lg: '1.5rem',
  xl: '1.875rem',
  xl2: '2.25rem',
  xxl: '3rem',
  xxl2: '3.5rem',
  xxl3: '4rem',
};

// Breakpoints mobile-first
export const breakpoints = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  lg2: '1280px',
  xl: '1920px',
};

// Componentes (Radix UI primitives + Tailwind)
export const components = {
  button: {
    base: 'rounded-md px-3 py-1.5 text-sm font-medium',
    primary: 'bg-primary text-white hover:bg-primary/90',
    secondary: 'bg-secondary text-primary hover:bg-secondary/90',
    outline: 'border border-text text-text hover:bg-text/10',
    ghost: 'bg-transparent text-text border border-text',
  },
  input: {
    base: 'w-full rounded-md border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary',
    label: 'block text-sm font-medium text-muted mb-1',
    placeholder: 'text-muted',
  },
  card: {
    base: 'bg-card rounded-lg shadow-sm border border-border',
  },
  modal: {
    base: 'fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto',
    overlay: 'fixed inset-0 bg-black/50 z-40',
    dialog: 'bg-white rounded-lg shadow-xl w-full max-w-2xl p-6 relative',
  },
  tooltip: {
    base: 'absolute z-50 rounded-md bg-white/95 border border-border p-2 text-sm text-muted max-w-xs',
  },
  chip: {
    base: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-sm text-white bg-muted',
    close: 'ml-1.5 text-xs text-muted hover:text-text',
  },
};

// Estados de UI
export const states = {
  loading: 'animate-pulse',
  error: 'text-error',
  success: 'text-success',
  disabled: 'opacity-50 cursor-not-allowed',
};