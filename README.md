# Educational PDF Library — Blogger Starter

This starter gives you:
- A responsive PDF.js-based reader (page navigation, zoom, search, thumbnails, outline, fullscreen, optional download).
- A simple catalogue-driven library homepage.
- A Blogger iframe embed snippet.
- Example Cloudflare R2 CORS configuration.

## Important first-run notes

1. This starter uses PDF.js `4.10.38` from jsDelivr as a pinned example. For production, check the current stable PDF.js release and update BOTH the library and worker URLs together.
2. PDFs must be publicly readable for this public-library design.
3. The PDF host must support CORS and HTTP byte-range requests for best performance on large files.
4. Do not upload material unless you own it, have permission, or it is legally distributable.
5. Public URLs are not access control. Anyone who knows a public PDF URL can open it.

## Quick test

1. Upload this folder to a GitHub repository.
2. Enable GitHub Pages for the repository (Settings → Pages → Deploy from a branch → `main` → `/ (root)`).
3. Wait for deployment.
4. Open `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.
5. Open a sample PDF using the `?file=` parameter, for example:
   `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/reader/?file=https%3A%2F%2Fexample.com%2Fsample.pdf`

Use a real PDF URL that permits cross-origin access. The example URL above is only a format example.

## Add your books

Edit `catalog/books.json`. Each book needs:
- `id`: unique ID
- `title`
- `subject`
- `level`
- `language`
- `description`
- `pdfUrl`: direct public PDF URL
- `cover`: optional cover image URL

The homepage reads this JSON file.

## Blogger integration

See `blogger/embed-snippet.html`. Replace:
- `YOUR-USERNAME`
- `YOUR-REPOSITORY`
- `YOUR-PDF-URL`

In Blogger, create/edit a post → switch to HTML view → paste the iframe snippet.

## Cloudflare R2

See `cloudflare/cors.json` for a starting CORS policy. Replace the example origins with your actual Blogger and GitHub Pages domains in the R2 bucket's CORS settings.

For public reads, configure an R2 custom domain or another public delivery endpoint. Keep R2 API credentials private: never put secret keys in Blogger, JavaScript, or a public GitHub repository.

## Troubleshooting

- Blank reader: confirm the PDF URL is valid and publicly accessible.
- CORS error: add the exact reader origin to the PDF bucket's CORS AllowedOrigins.
- Large PDF loads slowly: enable byte-range support and optimize the PDF.
- Search finds nothing: the PDF may be scanned images; run OCR first.
- Nepali text looks wrong: ensure the PDF contains embedded Unicode fonts and the source text is selectable.
- GitHub Pages 404: confirm Pages is enabled and the URL includes the repository path.

## Suggested deployment structure

Keep this folder's contents at the root of the GitHub Pages repository:
- `index.html`
- `reader/`
- `catalog/`
- `assets/` (optional)
