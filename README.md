# Handwerker E-Rechnung

Browser-only prototype: turn a free-text job note from the construction site into a valid German
e-invoice - **ZUGFeRD (EN 16931, PDF/A-3)** for business customers or **XRechnung 3.0** for public
clients - with [`@jasy/e-invoice`](https://www.npmjs.com/package/@jasy/e-invoice). There is no backend; the build output in `dist/`
can be served by any static host.

## Flow

1. **Firmenprofil**: your own business details, validated with Zod and stored in `localStorage`.
   Use "Demo-Daten laden" to try the app straight away.
2. **Baustellen-Notiz**: paste a note ("Beispiel-Notiz einfügen" adds a sample). With your own
   Gemini, OpenRouter or OpenAI-compatible API key, "Positionen extrahieren" returns **only** the buyer and the line
   items as JSON, validated by Zod (`src/lib/schemas.ts`). The model never computes totals or tax.
   The key is kept in `sessionStorage` and sent only to the chosen provider. Once a key is entered, the
   provider's current model list is loaded live (   Gemini `GET /v1beta/models`, OpenRouter `GET /models/user` (free models first), or an
   OpenAI-compatible `GET /models`). A model that is no longer offered is replaced by the newest stable
   "flash-lite" (Gemini), the OpenRouter free-model router, or "mini" (OpenAI).
   Without a key, fill in every field by hand.
3. **Rechnung**: edit everything. Live totals come from `computeInvoice()` in `@jasy/e-invoice`.
4. **Erzeugen**: `renderZugferd()` runs in the browser and produces the PDF/A-3 with its embedded
   XML. You get an inline preview and downloads for the `.pdf` and the `.xml`. Pre-flight problems
   reported by the library (for example a missing Leitweg-ID for XRechnung) are shown verbatim,
   together with a German hint.

## `@jasy/e-invoice` API used (1.0.0-rc.2)

| Export | Purpose |
| --- | --- |
| `Invoice`, `InvoiceLine`, `LineVat` (types) | target of `buildInvoice()` in `src/lib/einvoice.ts` |
| `renderZugferd(invoice, { profile: 'en16931' \| 'xrechnung', locale: 'de' })` | returns `{ bytes, xml, droppedCharacters }` |
| `en16931Problems(invoice)` / `xrechnungProblems(invoice)` | pre-flight checks before rendering |
| `computeInvoice(invoice)` + `toDecimalString()` | live totals and the VAT breakdown in the editor |
| `NotInProfileError` | structured render errors |
| `readInvoice(bytes)` | tests only: reads the generated PDF back |

### Running a Node library in the browser

`@jasy/e-invoice` rc.2 loads its 12 bundled fonts and the sRGB ICC profile with `fs.readFileSync`, and it
uses `path`, `node:url` and `Buffer`. The underlying `@jasy/pdf` already works in browsers.
[`vite-plugins/jasy-browser.ts`](vite-plugins/jasy-browser.ts) redirects those imports, for modules
inside `@jasy/e-invoice` only, to small shims in `src/shims/`. It also rewrites the two `Buffer` call sites to
Web APIs, and the build fails if those call sites change in a future version. The fonts (~4 MB) are emitted as
static assets and fetched once, on demand, by `preloadJasyAssets()` before the first render.
Unit tests run the library natively in Node, so the shim is off under Vitest.

## Scripts

```bash
npm install
npm run dev        # http://localhost:5173
npm run lint       # oxlint
npm run typecheck  # tsc -b
npm test           # vitest run
npm run build      # type-check + production build into dist/
```

You can check generated files with the official rules locally: `npx @jasy/cli validate invoice.pdf`.

## Deployment

Every push to `main` runs lint, type-check, tests and the build in
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), then publishes `dist/` to GitHub Pages:
<https://tallerlei.github.io/Die-Rechnung-bitte/>. Vite's `base: './'` keeps all asset URLs relative, so
the app works under any sub-path.

## Prototype limits

- German sellers only. VAT rates 19 % / 7 % (category S) and 0 % (category Z). There is no
  Kleinunternehmer (§ 19 UStG) and no reverse charge (§ 13b UStG).
- Payment is by SEPA credit transfer (code 58). The PDF prints UN/ECE unit codes such as `HUR` or `H87`.
- Invoice numbers are not tracked; they are suggested from the date.
