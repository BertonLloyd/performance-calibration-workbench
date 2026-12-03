/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F8F6F1",
        navy: "#1E3A5F",
        seal: "#D94343",
        jade: "#1F8A5B",
        amberwarm: "#D9822B",
        ink: "#243044",
        line: "#E4DCCF",
      },
      fontFamily: {
        sans: [
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "Noto Sans SC",
          "Source Han Sans SC",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 0 rgba(30, 58, 95, 0.05), 0 10px 28px rgba(30, 58, 95, 0.04)",
      },
    },
  },
  plugins: [],
}
