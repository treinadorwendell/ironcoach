import tsParser from "@typescript-eslint/parser";
import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: [".next/**", "node_modules/**", "public/**", "dist/**"],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      "@next/next": {
        rules: {
          "no-img-element": {
            create() {
              return {};
            },
          },
        },
      },
    },
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    rules: {},
  },
  firebaseRulesPlugin.configs["flat/recommended"],
];
