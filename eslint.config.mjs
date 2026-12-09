import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Public SVG logos and private/signed photo previews intentionally bypass the image optimizer.
    files: ["src/components/ui/logo.tsx", "src/components/songs/photo-uploader.tsx", "src/components/photos/immersive-photo-viewer.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "tests/**",
      ".agents/**",
      ".agent/**",
      "**/*.config.*",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
