# Sharing and automatic link previews

The Chinese post templates in `src/lib/share-content.ts` reproduce the approved copy, including the invitation’s 👋 emoji and line breaks. English follows the same three intents. Expired invitations keep their separate future-fee wording and never advertise the expired historical reward.

Share URLs always use `https://stands.social`, retain referral parameters, and include `lang=zh|en`. Each share dialog gets a stable, versioned `preview` identifier; opening another share generates a fresh URL to avoid old social-card caches. The canonical Open Graph URL retains that identifier. Endorsement shares use `share=endorsement`; external market shares also identify their source. No post is published automatically. The actual configured platform token has its own approved bilingual copy about creating tokens, endorsements, and fee-funded buybacks and burns; its poster keeps actual FDV and 24h change and displays `$STANDS`. Ordinary-token copy stays unchanged.

Approved platform-token Chinese copy (emoji and line breaks are intentional):

```text
👀 谁值得你发一个币，为他站台？

在 Stands，把支持做成代币，让被支持的人亲自回应。
平台手续费的一部分，用于回购并销毁 $STANDS。

来看看，大家正在为谁站台。
{分享链接}
```

Nginx forwards `/token/<address>` and `/platform` to the API. The initial HTML includes token-specific Open Graph and `summary_large_image` tags while retaining the normal app entry point. The public PNG endpoint is `/api/share/image/<address|platform>.png`. It requires no wallet, cookies, OAuth or client JavaScript. If preview data is unavailable, the server returns retryable HTTP 503 with the app bootstrap and without generic social-card tags, so crawlers do not cache the homepage artwork as a token preview.

`src/lib/share-poster.ts` draws both browser downloads and server images. Both use 1200 × 630, the existing brand background, token/profile art, actual cumulative rewards, state-dependent verification badge, and white brand footer. Data comes from the configured deployment’s projection or the existing external-market adapters; URL parameters cannot supply names, rewards or endorsement status. A short-lived snapshot fingerprint pins the picture to the metadata. Zero and unavailable values remain distinct. Third-party platforms control when their cached previews refresh.

The server uses the pinned `@napi-rs/canvas` dependency. Run `npm ci` for each target platform; do not copy a macOS native binary to Linux. No browser service or external screenshot service is required. Rendering concurrency, queue depth, image caches, download sizes and decoded raster dimensions are bounded. Only approved HTTPS image hosts are fetched, redirects are rejected, and missing art falls back to the brand logo.

Server-only fonts are bundled under `server/assets/fonts`; they are not included in frontend asset downloads. Manrope and Noto Sans SC come from Google Fonts’ `ofl/manrope` and `ofl/notosanssc` distributions. Their original SIL Open Font Licenses are included beside the font files.

Validation: `npm run typecheck:server`, `npm run build`, and `npm run test:integration`. The preview tests cover exact approved Chinese, English/emoji, initial HTML, escaping, public GET/HEAD PNGs, snapshots, ETags, financial facts, verification badges and failure isolation. Validate production with an unauthenticated HTTP client using a crawler user agent, then fetch the `og:image` URL and check its PNG dimensions.
