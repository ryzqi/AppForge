import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#10131B',
        panel: '#171B26',
        line: 'rgba(255,255,255,.09)',
        muted: '#8B93A7',
        accent: '#A78BFA',
        mint: '#79D6B3',
      },
      boxShadow: {
        glow: '0 0 80px rgba(167,139,250,.14)',
        panel: '0 20px 80px rgba(0,0,0,.24)',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
