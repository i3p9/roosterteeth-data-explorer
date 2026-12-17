/** @type {import('tailwindcss').Config} */
module.exports = {
	mode: "jit",
	darkMode: 'class',
	content: [
		"./index.html",
		"./src/**/*.{js,jsx,ts,tsx,mdx}",
	],
	theme: {
		extend: {
			backgroundImage: {
				"gradient-radial":
					"radial-gradient(var(--tw-gradient-stops))",
				"gradient-conic":
					"conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
			},
			keyframes: {
				"border-spin": {
					"100%": {
						transform: "rotate(-360deg)",
					},
				},
				"fade-in": {
					"0%": { opacity: "0" },
					"100%": { opacity: "1" },
				},
			},
			animation: {
				"border-spin": "border-spin 7s linear infinite",
				"fade-in": "fade-in 1s ease-in-out",
			},
		},
	},
	plugins: [],
};
