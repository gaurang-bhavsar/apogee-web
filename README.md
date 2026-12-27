# Apogee Web

Apogee Web summarizes articles, pasted text, and PDFs in your browser. Ask a question to find relevant passages, check the numbered source sentences, and save a summary as a text file. No extension or API key is required.

## Try the web app

With Node.js 24 installed, run the following from a fresh clone.

```sh
cd site
npm ci --ignore-scripts
npm start
```

Open [the local studio](http://127.0.0.1:4174/), select **Try an example**, and click **Summarize**. Ask “How much did residents save?” and compare the numbered excerpts with the source. Choose **Copy** or **Download** to save the summary.

- Paste text, enter a public HTTPS article URL, or choose a PDF containing selectable text. The reader accepts 40–120,000 characters and up to 1,000 sentences. PDFs are limited to 15 MB and 100 pages.
- The browser downloads [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) from Hugging Face on first use. Transformers.js embeds English sentences locally. The app selects central, diverse sentences and finds relevant passages for questions. Answers quote text verbatim and may include irrelevant passages. If the model is unavailable, the interface labels keyword-based results.
- Text and PDF contents stay in the browser. Article URLs go to the app's server, which fetches public HTML or plain text using HTTPS over IPv4. Avoid sensitive links. Paywalls, bot protection, and JavaScript-only sites may prevent extraction.
- Run `npm test` from `site` for unit tests. With Chrome installed and the local server running, run `node tests/browser.mjs` for a browser smoke test.

## Deploy the web app

Import this repo in [Vercel](https://vercel.com/new), choose **Other**, select **site** as the root directory, and leave overrides off. The checked-in [configuration](site/vercel.json) installs dependencies, runs `npm run build`, and serves `dist` with a Node function at `/api/article`. No application secrets are required. Static hosting alone cannot import articles. The extension landing page is available at `/extension.html`.

## Credits and license

The [web app](site/) adds a standalone reading interface, article fetching, PDF input, sentence ranking, and source-based Q&A to [Apogee](https://github.com/darshi1337/apogee) by Priyadarshi Annupam and contributors. See the [extension guide](EXTENSION.md) and [license](LICENSE).
