import type { Config } from 'tailwindcss';

/** Identidade Budega: bordô, vermelho e amarelo. */
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bordo: { DEFAULT: '#5C0E0F', 50: '#FBF1F1', 100: '#F3DADA', 900: '#3A0809' },
        rubi: { DEFAULT: '#B8141B', 600: '#9E1117' },
        ouro: { DEFAULT: '#F6A61E', 100: '#FEF0D6' },
      },
      fontFamily: {
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      borderRadius: { xl: '14px', '2xl': '20px' },
    },
  },
  plugins: [],
} satisfies Config;
