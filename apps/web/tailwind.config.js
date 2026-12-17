/**
 * Theme names only. The values live in src/index.css (:root), the single theme source
 * (ADR-0011 amendment). Colour variables hold RGB channels so opacity modifiers work.
 */
const color = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: color('primary'),
          light: color('primary-light'),
        },
        secondary: color('secondary'),
        'on-primary': color('on-primary'),
        success: color('success'),
        error: color('error'),
        warning: color('warning'),
        info: color('info'),
        background: color('background'),
        surface: color('surface'),
        card: color('card'),
        text: color('text'),
        muted: color('muted'),
        border: color('border'),
        overlay: color('overlay'),
        // Paleta do texto formatado dos documentos (fields/textoFormatado.ts).
        doc: {
          preto: color('doc-preto'),
          'vermelho-escuro': color('doc-vermelho-escuro'),
          'azul-escuro': color('doc-azul-escuro'),
          'verde-escuro': color('doc-verde-escuro'),
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'monospace'],
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        DEFAULT: 'var(--radius)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        full: '9999px',
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.25rem' }],
        sm: ['0.875rem', { lineHeight: '1.25rem' }],
        md: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.75rem' }],
        xl: ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
        // Tamanhos do texto formatado relativos ao "Normal" (9.7 pt no PDF): 8, 12 e 14 pt.
        'doc-pequeno': '0.82em',
        'doc-grande': '1.24em',
        'doc-titulo': '1.44em',
      },
      screens: {
        sm: '640px',
        md: '768px',
        lg: '1024px',
        '2xl': '1280px',
        xl: '1920px',
      },
    },
  },
  plugins: [],
};
