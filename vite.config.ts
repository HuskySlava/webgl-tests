import { defineConfig } from 'vite'

export default defineConfig({
	root: 'src', // your source folder
	build: {
		outDir: '../dist', // output folder (relative to root)
		emptyOutDir: true, // clean dist before building
	},
	server: {
		open: true, // auto open browser
	}
})
