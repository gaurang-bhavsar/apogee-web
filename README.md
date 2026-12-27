# Apogee Web

Apogee Web summarizes articles, pasted text, and PDFs in your browser. Ask a question to find relevant passages, check the numbered source sentences, and save a summary as a text file. No extension or API key is required.

## Try the web app

Run this from the repository root with Node.js 24 or newer. The first run installs the web dependencies.

```sh
npm start
```

Open [the local studio](http://127.0.0.1:4174/). **Another summary** rotates curated excerpts immediately. Choose **Analyze with local AI** for a model-ranked summary, then **Compare** to see what was kept and cut. Try asking “What did the detectors observe?” Choose **Copy** or **Download** to save the summary.

- Paste text, enter a public HTTPS article URL, or choose a PDF containing selectable text. The reader accepts 40–120,000 characters and up to 1,000 sentences. PDFs are limited to 15 MB and 100 pages.
- The browser downloads [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) from Hugging Face on first use. Transformers.js embeds English sentences locally. The app selects central, diverse sentences and finds relevant passages for questions. Answers quote text verbatim and may include irrelevant passages. If the model is unavailable, the interface labels keyword-based results.
- Text and PDF contents stay in the browser. Standard Wikipedia links use Wikipedia’s public text API first. Other URLs and fallback requests go to the app's server, which fetches public HTML or plain text using HTTPS over IPv4. Avoid sensitive links. Paywalls, bot protection, and JavaScript-only sites may prevent extraction.

**Read aloud** plays the selected sentences and highlights each one. Choose an English [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) voice or an installed device voice and adjust the speed. The first neural playback downloads a model and can take a minute. No speech API key is needed.

## Verify the web app

Run `npm run test:web` and `npm run build:web` from the root. The unqualified root test and build commands target the extension.

```sh
cd site
npm run lint
npx playwright-core install chromium --only-shell
npm run test:browser
```

The browser suite builds the app and starts a temporary server. It exercises all four sources, comparison, Q&A, export, mobile widths, themes and failure recovery. It uses test responses for article retrieval and Groq. The model needs network access on first use. Check the output for **Local AI** or **Keyword fallback**.

For a real network check, run `npm run test:deployment` from `site` after building, or `npm run test:deployment -- https://apogee-web-xe7c.vercel.app` to check production. It exercises the article function, Wikipedia, PDF parsing, local AI, comparisons, routes and asset loading without mocks. It checks Groq configuration without spending credits.

## Deploy the web app

Import this repo in [Vercel](https://vercel.com/new), choose **Other**, select **site** as the root directory, and leave overrides off. The checked-in [configuration](site/vercel.json) installs dependencies, runs `npm run build`, and serves `dist` with a Node function at `/api/article`. No application secrets are required. Static hosting alone cannot import articles. The extension landing page is available at `/extension.html`.

### Optional Groq explanation

Create a [Groq key](https://console.groq.com/keys) on the [free plan](https://console.groq.com/docs/rate-limits). Add `GROQ_API_KEY` to the Vercel project's **Settings → Environment Variables** for the environments you use, then redeploy. Keep it server-side. For local testing, set the same variable in your shell before starting the app.

Choose **Explain with Groq** on the example. The server sends only fixed public excerpts to Groq and reuses the explanation for up to one hour per running instance. The explanation can contain mistakes. Compare, copy and download use the original quotes. A missing key hides the action. An API failure leaves local summaries available.

## Vibe Log

Research papers are hard to skim, and a reader needs a way to check what a summary left out. The submission focuses on the Reading Studio in `site/`. This repository already contained a browser extension and a web app. The extension is separate from the qualifier work.

- **Design** — I asked OpenAI Codex to simplify the copy, create custom interactive visuals and support phones and both color schemes. The studio now opens on a real gravitational-wave paper.
- **Iteration** — I asked for comparison on every summary. The word counts and interactive diff now use the same selected sentences as the exported summary. Repeated passages stay visible in the source.
- **AI** — I wanted the demo to vary without spending tokens on every visit. Curated highlights rotate locally. MiniLM ranks passages on demand, and the optional Groq action explains the discovery, evidence and significance.
- **Testing** — Codex used Playwright and Node tests to reproduce slow model downloads, invalid PDFs and article failures. Testing the full paper exposed an author list that inflated the sentence count. The reader now keeps initials together and offers keyword ranking while the model loads.

## Credits and license

See the [license and copyright notice](LICENSE) and the [extension guide](EXTENSION.md).

The example uses excerpts from B. P. Abbott et al., [Observation of Gravitational Waves from a Binary Black Hole Merger](https://doi.org/10.1103/PhysRevLett.116.061102), Phys. Rev. Lett. 116, 061102 (2016), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Formatting is normalized and most reference markers are omitted. The preselected highlights rotate locally without loading the model.
