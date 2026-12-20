/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // hover: styles only on devices that can hover, so a tap on a phone (and in
  // the apps) doesn't leave a button stuck looking hovered (#1549).
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#f1f8f1',
          100: '#dcecdc',
          200: '#bcdabc',
          300: '#8fbf90',
          400: '#5fa062',
          500: '#3f8344',
          600: '#2f6935',
          700: '#27542d',
          800: '#214327',
          900: '#1c3720',
        },
        earth: {
          50:  '#faf7f2',
          100: '#f1ead9',
          200: '#e2d4b3',
          300: '#cdb585',
          400: '#b8955d',
          500: '#a07c44',
          600: '#856536',
          700: '#6c502d',
          800: '#594128',
          900: '#4a3722',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
      },
      keyframes: {
        'fade-in':    { '0%': { opacity: 0, transform: 'translateY(4px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        'fade-in-up': { '0%': { opacity: 0, transform: 'translateY(24px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        'fade-in-down': { '0%': { opacity: 0, transform: 'translateY(-16px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        'fade-in-left': { '0%': { opacity: 0, transform: 'translateX(-24px)' }, '100%': { opacity: 1, transform: 'translateX(0)' } },
        'fade-in-right': { '0%': { opacity: 0, transform: 'translateX(24px)' }, '100%': { opacity: 1, transform: 'translateX(0)' } },
        'scale-in':   { '0%': { opacity: 0, transform: 'scale(0.95)' }, '100%': { opacity: 1, transform: 'scale(1)' } },
        'shake':      { '0%,100%': { transform: 'translateX(0)' }, '20%': { transform: 'translateX(-5px)' }, '40%': { transform: 'translateX(5px)' }, '60%': { transform: 'translateX(-5px)' }, '80%': { transform: 'translateX(5px)' } },
        'float':      { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        'bounce-in':  { '0%': { opacity: 0, transform: 'scale(0.3)' }, '50%': { transform: 'scale(1.05)' }, '70%': { transform: 'scale(0.95)' }, '100%': { opacity: 1, transform: 'scale(1)' } },
        'pop':        { '0%': { transform: 'scale(0.92)' }, '60%': { transform: 'scale(1.04)' }, '100%': { transform: 'scale(1)' } },
        'slide-up':   { '0%': { transform: 'translateY(8px)', opacity: 0 }, '100%': { transform: 'translateY(0)', opacity: 1 } },
        // A bottom panel rising into place (#1667: the app's sign-in screens).
        'sheet-up':   { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'translateY(0)' } },
        // A notice banner dropping in from the top of a phone screen.
        'toast-down': { '0%': { transform: 'translateY(-120%)', opacity: 0 }, '100%': { transform: 'translateY(0)', opacity: 1 } },
      },
      animation: {
        'fade-in':      'fade-in 240ms ease-out',
        'fade-in-up':   'fade-in-up 500ms ease-out',
        'fade-in-down': 'fade-in-down 400ms ease-out',
        'fade-in-left': 'fade-in-left 400ms ease-out',
        'fade-in-right':'fade-in-right 400ms ease-out',
        'scale-in':     'scale-in 300ms ease-out',
        'shake':        'shake 400ms ease-out',
        'float':        'float 3s ease-in-out infinite',
        'bounce-in':    'bounce-in 500ms ease-out',
        'pop':          'pop 260ms ease-out',
        'slide-up':     'slide-up 220ms ease-out',
        'sheet-up':     'sheet-up 650ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'toast-down':   'toast-down 380ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.06)',
        soft: '0 8px 24px -12px rgba(31,65,40,0.18)',
      },
    },
  },
  plugins: [],
}
