/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#21172E', soft: '#3A2D4A', muted: '#5A5067' },
        ground: '#EAE7F1',
        rule: '#8C819B',
        // One colour per document, everywhere in the app.
        bill: { DEFAULT: '#FFBD2E', soft: '#FFEBC0', deep: '#734800' },
        order: { DEFAULT: '#0C5A50', soft: '#D3E8E2' },
        receipt: { DEFAULT: '#BFACF5', soft: '#E7E0FC' },
        misfit: { DEFAULT: '#C02418', soft: '#FBDFDA', tooth: '#E0301E' },
      },
      fontFamily: {
        sans: [
          '"Atkinson Hyperlegible Next"',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'Roboto',
          'Arial',
          'sans-serif',
        ],
        display: ['"Stick No Bills"', '"Arial Narrow"', 'Impact', 'sans-serif'],
      },
      keyframes: {
        cut: {
          '0%, 100%': { transform: 'scaleY(0.15)' },
          '40%, 70%': { transform: 'scaleY(1)' },
        },
      },
      animation: { cut: 'cut 1.5s ease-in-out infinite' },
    },
  },
  plugins: [],
};
