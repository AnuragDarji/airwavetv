import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ground: "#111114",   // graphite
        rail: "#0a0a0c",
        raised: "#1f1f25",
        signal: "#2a2140",   // "no signal" plum
        osd: "#a78bfa",      // accent violet: focus, numbers
        ink: "#f4f4f6",
        muted: "#a1a1ad",
        plate: "#ececf1",    // logo plates
        live: "#fb7185",
      },
      fontFamily: {
        sans: ['"Instrument Sans Variable"', "system-ui", "sans-serif"],
        display: ['"Anybody Variable"', '"Instrument Sans Variable"', "sans-serif"],
      },
      // The slightly bulged corner of a picture tube.
      borderRadius: { tube: "9% / 14%", "tube-lg": "5% / 8%" },
    },
  },
  plugins: [],
};
export default config;
