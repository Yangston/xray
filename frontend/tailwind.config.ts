import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        scanner: {
          ink: "#05080f",
          panel: "rgba(12, 18, 29, 0.74)",
          cyan: "#52f3ff",
          lime: "#b7ff5a",
          amber: "#ffd166",
          rose: "#ff5a8a"
        }
      },
      boxShadow: {
        glow: "0 0 26px rgba(82, 243, 255, 0.34)",
        cone: "0 0 38px rgba(82, 243, 255, 0.52)"
      }
    }
  },
  plugins: []
};

export default config;
