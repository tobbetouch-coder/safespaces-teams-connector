/**
 * Lint för connectorn (BO-SS-TC1b).
 *
 * VAD DEN LETAR EFTER, OCH VAD DEN INTE GÖR. Bara `eslint:recommended`:
 * verkliga fel — oanvända variabler, odefinierade namn, oåtkomlig kod. Inga
 * stilregler. Connectorn har ingen prettier och ska inte få en genom
 * bakdörren: en lint som börjar bråka om citattecken och indrag blir en
 * lint man stänger av.
 *
 * `sourceType: "commonjs"` — hela repot är `require`/`module.exports`, och
 * med fel modultyp blir varje `require` ett odefinierat namn. Globalerna
 * kommer ur `globals.node`, inte ur en handskriven lista: en lista man
 * skriver själv saknar alltid något, och det som saknas syns som ett fel i
 * koden i stället för i konfigurationen.
 *
 * eslint ligger i `devDependencies`. Deployen bygger med
 * `npm ci --omit=dev` och tar alltså inte med den — se protokollet.
 */

const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  {
    ignores: ["node_modules/**", "supabase/**", "*.zip"],
  },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      // `_` är kasta-bort-bindningen, inte en glömd variabel:
      // `for await (const _ of …) n++` räknar rader utan att vilja ha dem.
      // Allt annat oanvänt är kvar som fel.
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
];
