/** @type {import('tailwindcss').Config} */
export default {
	content: ['./src/**/*.{html,js,svelte,ts}'],
	theme: {
		extend: {
			colors: {
				// Palette Repair Café — https://www.repaircafe.org/fr/
				primary: {
					DEFAULT: '#2d2e82',
					foreground: '#ffffff',
					50: '#eef0ff',
					100: '#e0e3ff',
					200: '#c7ccff',
					300: '#a5a8ff',
					400: '#7d7ff5',
					500: '#3834ac',
					600: '#2d2e82',
					700: '#1c1c57',
					800: '#151545',
					900: '#101033'
				},
				accent: {
					DEFAULT: '#ed6a42',
					foreground: '#ffffff',
					50: '#fff4f0',
					100: '#ffe6dc',
					200: '#ffc9b8',
					300: '#ffa488',
					400: '#ff7d57',
					500: '#ed6a42',
					600: '#d4552f',
					700: '#b04425',
					800: '#8c3720',
					900: '#732e1d'
				},
				lavender: {
					DEFAULT: '#e8e8ff',
					light: '#f2f2ff'
				}
			},
			fontFamily: {
				sans: ['Roboto', 'Arial', 'Helvetica', 'sans-serif']
			},
			borderRadius: {
				'pill': '999px',
				'card': '14px',
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			boxShadow: {
				'card': '0 6px 24px rgba(45, 46, 130, .10)',
				'card-hover': '0 8px 32px rgba(45, 46, 130, .15)'
			}
		}
	},
	plugins: []
};
