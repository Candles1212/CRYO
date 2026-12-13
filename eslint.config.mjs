import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

export default [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  // /chat uses a plain link back home on purpose (full reload).
  { files: ["src/app/chat/page.tsx"], rules: { "@next/next/no-html-link-for-pages": "off" } },
];
