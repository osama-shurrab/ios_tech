/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          blue: '#1b3b84',
          'blue-light': '#2c58be',
          green: '#108942',
          'green-light': '#22c55e',
          accent: '#0d9488',
        }
      },
      fontFamily: {
        sans: ['Segoe UI', 'Cairo', 'system-ui', '-apple-system', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
