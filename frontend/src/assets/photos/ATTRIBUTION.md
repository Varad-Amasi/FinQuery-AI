# Welcome Collage Photography — Sources & Licensing

All photographic assets in this directory are bundled locally with Vite (`frontend/src/assets/photos/`) so the application makes **zero external image requests at runtime**.

| Asset | File | Source & License | Notes |
| --- | --- | --- | --- |
| Smiling person wearing glasses using a smartphone | `hero-portrait.webp` | Unsplash (`photo-1758876018661-41b3c4012df8`), [Unsplash License](https://unsplash.com/license) | Cropped to portrait framing, graded to high-contrast editorial monochrome, compressed to WebP (~30 KB). |
| Calculator, open ledger notebook, rising line sketch, coins & pen on cream linen | `calc-flatlay.webp` | Unsplash (`photo-1789551479810-96e50efdeebb`), [Unsplash License](https://unsplash.com/license) | Tight overhead crop with warm tonal balance, compressed to WebP (~24 KB). |
| Hands fanning Indian rupee banknotes (`₹50`, `₹500`) | `rupees-hands.webp` | Unsplash (`photo-1729077555348-4ab768b4a90e`), [Unsplash License](https://unsplash.com/license) | Centred crop on banknotes with subtle editorial contrast grade, compressed to WebP (~26 KB). |
| Stylized fanned monochrome banknotes, binder clip & silver coins on coral backdrop | `notes-collage.webp` | Original studio-style editorial image generated specifically for FinQuery AI via Nano Banana (`gemini-nano-banana-3`) | Abstract geometric guilloche artwork (no legal tender replicas, logos, or watermarks), compressed to WebP (~20 KB). |

## Licensing Summary

- **Unsplash License:** Free to use for commercial and non-commercial purposes; no permission needed, attribution documented here for academic transparency.
- **Original Generated Asset:** Created solely for FinQuery AI with zero third-party copyrighted elements, trademarks, or proprietary Cleo graphics.
- **No external runtime URLs:** Every image is statically ES-imported into `frontend/src/WelcomeCollage.tsx`.
