# PWA capabilities (iOS/Android, 2026) and low-cost UGC short-video pipeline for a free-tier stack

All prices and limits below were read on 2026-12-10 unless another date is given. Items marked "likely to change" are flagged inline. Secondary or vendor sources are labelled as such.

## A1. Web Push on iOS/iPadOS and Android: state, permission practice, free sending

### Takeaway
On iOS/iPadOS, Web Push still works only for a site the user has added to the Home Screen (16.4+), so push reach on iPhone is capped by install rate. Declarative Web Push (18.4+) removes the service-worker dependency and the silent-push penalty. Sending is free with VAPID, but the payload is limited to about 4 KB encrypted.

### Cited Findings
- Web Push on iOS/iPadOS: since 16.4, only for installed Home Screen PWAs, not in Safari tabs or other browsers. Declarative Web Push since 18.4, also installed PWAs only, needs no service worker. Note covers up to iOS/iPadOS 26.4. — [firt.dev iOS PWA compatibility](https://firt.dev/notes/pwa-ios/)
- Declarative Web Push: subscribe with `window.pushManager.subscribe()` (`userVisibleOnly: true`) without a service worker. The push JSON needs a top-level `"web_push"` key plus a `"notification"` object with a non-empty `"title"` and a `"navigate"` URL; `"body"` and `"app_badge"` are optional. — [WebKit: Meet Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/)
- With classic Web Push, a push that fails to call `showNotification` can get the subscription revoked. Declarative messages always display, so the silent-push penalty does not apply; a service worker, if present, may replace the notification, and the declarative one is shown as fallback. — [WebKit: Meet Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/)
- iOS shows the permission prompt only after the user opens the Home Screen icon and taps a subscribe control (user gesture required). — [OneSignal: Web push for iOS](https://documentation.onesignal.com/docs/web-push-for-ios)
- EU: Apple announced removal of Home Screen web apps in the EU for iOS 17.4 (Feb 2024), then reversed it (Mar 2024); WebKit-based Home Screen web apps continue to work in the EU. — [MacRumors, 2024-03-01](https://www.macrumors.com/2024/03/01/apple-walks-back-decision-to-disable-eu-web-apps/)
- iOS/iPadOS 26: every site added to the Home Screen opens as a web app by default, even without a manifest; the user can switch it off to get a plain bookmark. — [firt.dev](https://firt.dev/notes/pwa-ios/); [heise, iOS 26 web app behaviour](https://heise.de/-10749652)
- App Badging on iOS: since 16.4, installed PWAs only. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- Payload: the 4096-byte limit applies to the encrypted body; usable plaintext is about 3,993 bytes. Apple endpoints are on `push.apple.com` and need no Apple Developer account. Oversized messages get 413 from Apple and 400 from FCM. A 410 means the subscription expired (delete it); a 403 means a VAPID key mismatch. (Secondary source.) — [web-push-notifications.com: 413 errors](https://www.web-push-notifications.com/core-protocols-browser-implementation/push-api-payload-encryption/web-push-payload-too-large-413-error/); [progressivewebapps.com: iOS Web Push](https://progressivewebapps.com/background/ios-web-push/)
- Opt-in benchmarks (native apps, 2025): Airship median about 53.3% Android and 48.85% iOS; Batch reports Android falling from 85% to 67% and iOS 58% to 56%. Sources disagree on methodology. — [Business of Apps](https://www.businessofapps.com/marketplace/push-notifications/research/push-notifications-statistics/); [MobiLoud](https://www.mobiloud.com/blog/push-notification-opt-in-rate/)
- Web push opt-in: no primary 2025/2026 dataset found. Vendor figures only: 8.5%–22% cited by one blog; an older PushOwl figure of 6.6% for the native prompt versus 1.57% for a custom prompt (date and sample unverified). — [LumaPush (vendor)](https://lumapush.com/blog/web-push-notification-benchmarks-ctr-optin-rates-by-industry); [Pushwoosh (vendor)](https://www.pushwoosh.com/blog/increase-push-notifications-opt-in/)

### Inferences
- On iPhone the funnel is install, then open from the icon, then tap "enable notifications". Push therefore cannot be the primary re-engagement channel for iOS users; in-app notification lists and a badge on next visit must carry the load.
- One payload format can serve both platforms: send the declarative JSON shape (`web_push` + `notification`) and keep a service-worker `push` handler for Chrome/Android that reads the same JSON and calls `showNotification`.
- Sending from a Vercel function with the `web-push` npm library costs only function invocations. With a 10-minute cron, batch all pending notifications per run and delete subscriptions on 404/410.
- Ask for permission after a meaningful event (first milestone tick, first save, first comment received), behind a soft pre-prompt, since a denied native prompt is hard to recover from.

### Gaps
- No official rate limits found for Apple's or FCM's web push endpoints, and no primary source confirming "free" in writing (VAPID push has no billing mechanism, but I did not locate a statement).
- No reliable 2026 web-push opt-in benchmark, and none specific to iOS Home Screen web apps.
- Whether a Home Screen web app created under the iOS 26 "open as web app by default" path without a manifest gets push was not confirmed.
- Android Chrome specifics (quiet notification UI, automatic permission revocation for abusive or unused sites) were not researched from a primary source in this pass.

## A2. Install: Android prompt, iOS instructions, install-rate benchmarks, in-app browsers

### Takeaway
Android/Chrome supports a programmatic install prompt; iOS has none, so it needs illustrated manual instructions. In-app browsers (Facebook, TikTok, Zalo and similar) are the largest practical risk for a share-driven app: installation, service workers and camera capture are unreliable there, and escape routes differ per app and OS.

### Cited Findings
- iOS: `beforeinstallprompt` and any install prompt are not supported. Install from Safari since 11.3; from third-party browsers since 16.4 if the browser opts in; from Safari View Controller since 17.0. Login cookies are copied into the installed app since 17.2. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- Install benchmarks: no industry-wide install rate exists. web.dev reports Rakuten 24 built a custom prompt on `beforeinstallprompt` and saw a 450% retention lift for installed users; another web.dev article reports installed users converting at 2.5x. Neither states the share of visitors who installed. — [web.dev: Rakuten 24](https://web.dev/case-studies/rakuten-24); [web.dev: drive business success](https://web.dev/drive-business-success/)
- WKWebView: `getUserMedia` is exposed when the embedding app is itself able to capture audio/video natively (WWDC21). SFSafariViewController has supported `getUserMedia` since iOS 13. — [Apple WWDC21: WKWebView additions](https://developer.apple.com/videos/play/wwdc2021/10032/?time=815); [WebKit bug 183201](https://bugs.webkit.org/show_bug.cgi?id=183201)
- Service workers are not available in WKWebView unless the app has the web browser entitlement (Apple forum answer, 2023). — [Apple Developer Forums](https://developer.apple.com/forums/thread/745615)
- One report: the LinkedIn in-app browser on iOS 15.1+ failed `getUserMedia` when audio was requested but worked with `{video: true, audio: false}`. — [Apple Developer Forums](https://developer.apple.com/forums/thread/699479)
- Android escape: `intent://example.com#Intent;scheme=https;end` opens the default browser from Telegram, Line, Threads, Facebook, Instagram and Messenger; it does not work in WeChat and is "not dependable" in TikTok. Android results last updated 2024-11-07. — [shalanah/inapp-debugger](https://github.com/shalanah/inapp-debugger)
- iOS escape: there is no Apple-approved method. `x-safari-https://` works in Telegram, Line, Messenger, LinkedIn and the Google app; in Facebook and Threads only via `window.open`; it fails in Instagram (use `instagram://extbrowser/?url=`), and fails in TikTok, Twitter/X and WeChat. iOS results last updated 2026-03-07. — [shalanah/inapp-debugger](https://github.com/shalanah/inapp-debugger)
- Blob-URL downloads fail in all eight Android in-app browsers tested. — [shalanah/inapp-debugger](https://github.com/shalanah/inapp-debugger)
- Detection libraries: `inapp-spy` (used by the debugger project; SFSafariViewController detection is experimental) and `browser-switcher` (detects Facebook/Instagram/TikTok; uses `intent://` on Android and `googlechrome://` on iOS). — [shalanah/inapp-debugger](https://github.com/shalanah/inapp-debugger); [dev.to: browser-switcher](https://dev.to/jakkimcfly/how-to-seamlessly-switch-between-browsers-in-your-web-app-with-browser-switcher-54lo)

### Inferences
- Shared links opened inside Facebook, TikTok or Zalo should render a view-only experience (watch the clip, see the profile) and gate "record", "install" and "enable notifications" behind an "Open in browser" step: automatic `intent://` on Android, a `x-safari-https://` attempt on iOS, and a manual "tap ... then Open in Safari/Chrome" illustration as the fallback (the only option in TikTok on iOS).
- Cookies in an in-app webview are separate from the system browser, so a user who logs in inside Facebook's browser is logged out after escaping. Escape before login, or carry a short-lived one-time token in the escape URL.
- On iOS, show install instructions only in real Safari (and after the user has done something worth returning for); in-app webviews generally cannot add to the Home Screen.

### Gaps
- No source found on Zalo's in-app browser (engine, camera permission, escape behaviour). This matters for a Vietnamese audience and needs device testing.
- No measured conversion data for iOS "Add to Home Screen" instruction patterns. Widely repeated figures (Lancome +17%, "5-6x") could not be traced to primary sources.
- TikTok/Facebook webview camera and MediaRecorder behaviour in current app versions was not verified; the sources above are general WKWebView statements.

## A3. Other web APIs in 2026: share, badging, background sync, wake lock, storage, MediaRecorder, WebCodecs

### Takeaway
Android/Chrome supports almost everything SkillVerse might want; iOS lacks Web Share Target, Background Sync and install prompts. For recording, Safari produces MP4/H.264/AAC (WebM only since 18.4), so codec choice must be feature-detected and playback normalised on MP4/H.264.

### Cited Findings
- Web Share: iOS since 12.1; Web Share level 2 (files) since 15.0. Web Share Target (manifest `share_target`): not supported on iOS. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- Web Share Target: Chrome for Android 76+ (desktop 89+); the app must be installed first; not supported in Firefox for Android or Safari; MDN marks it experimental and not Baseline. — [Chrome for Developers: Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target.md.txt); [MDN: share_target](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target)
- Background Sync, Periodic Background Sync, Background Fetch: not supported on iOS. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- Screen Wake Lock: iOS since 16.4 in Safari, since 18.4 in installed PWAs. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- Storage on iOS: persistent storage since 15.2, quota estimation since 17; origin private file system since 15.2 with writable streams added in 26.0; the user-visible File System Access API is not supported. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- `getUserMedia` on iOS since 13.0; MediaRecorder since 14.5; advanced camera controls not supported. — [firt.dev](https://firt.dev/notes/pwa-ios/)
- Safari's MediaRecorder wrote only `video/mp4` / `audio/mp4` (H.264 + AAC) until Safari 18.4, which added WebM (Opus, VP8, VP9), fragmented MP4, and HEVC/AV1 video. (Secondary source; original announcement is the WebKit post.) — [TestMu: MediaRecorder browser support](https://www.testmuai.com/learning-hub/mediarecorder-browser-support/); [WebKit: MediaRecorder API](https://webkit.org/blog/11353/mediarecorder-api/)
- WebKit guidance: detect container/codec with `MediaRecorder.isTypeSupported()` instead of assuming. — [WebKit: MediaRecorder API](https://webkit.org/blog/11353/mediarecorder-api/)
- WebCodecs: Firefox for Android has no support in any version (desktop Firefox since 130). Safari reports conflict: core video since 16.4, "full parity including audio" in Safari 26, and one source says Baseline only from Safari 26.4 (March 2026). (Secondary sources.) — [TestMu: WebCodecs browser support](https://www.testmuai.com/learning-hub/webcodecs-browser-support/); [openpwa.net: WebCodecs](https://openpwa.net/reference/capabilities/webcodecs/)

### Inferences
- Receiving shared videos from the gallery (Web Share Target) is an Android-only, installed-only enhancement. iOS users need a file picker (`<input type="file" accept="video/*">`).
- Without Background Sync on iOS, uploads must complete while the app is in the foreground. Hold a Screen Wake Lock during upload, persist the blob in OPFS/IndexedDB, and resume on next open.
- Recording MIME preference: try `video/mp4;codecs=avc1...` first, then `video/webm;codecs=vp9/vp8`. WebM recordings will not play on iOS versions that lack WebM playback, so either transcode client-side to MP4/H.264 before upload or accept reduced reach.
- WebCodecs transcoding must be an optional step with a "upload the raw MediaRecorder file" fallback (Firefox Android, older iOS).

### Gaps
- View Transitions (same-document and cross-document) support by browser version was not verified in this pass.
- Chrome for Android MP4 output from MediaRecorder (version and codec strings) and Safari support for `videoBitsPerSecond` were not confirmed from a primary source.
- Badging API support on Android (Chrome shows a notification dot rather than a number) was not sourced.
- The iOS 7-day script-writable storage eviction rule and its exemption for Home Screen web apps was not covered by the sources read.
- `getUserMedia` constraint behaviour (e.g. requesting 480p `ideal` versus `exact`, `facingMode`) on low-end Android was not researched.
- Offline feed caching strategy guidance (stale-while-revalidate for feed JSON, cache-first for posters, no caching of video in Cache Storage) is standard practice but was not sourced here.

## A4. Free-tier limits: Vercel Hobby, Neon Free, GitHub Actions cron, and exits

### Takeaway
The binding constraints are Vercel Hobby's non-commercial-use rule and its 30-day feature pause when a quota is exceeded, Neon's 100 CU-hours and 5-minute scale-to-zero, and best-effort GitHub cron timing. Keeping video bytes off Vercel (direct R2 upload and delivery) is what makes Hobby viable.

### Cited Findings
- Vercel Hobby included usage per month: 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1,000,000 CDN requests, 1,000,000 function invocations, 4 CPU-hours Active CPU, 360 GB-hours provisioned memory, 5,000 image transformations, 300,000 image cache reads, 100,000 image cache writes, 50,000 Web Analytics events. Page last updated 2026-11-12. — [Vercel: Hobby plan](https://vercel.com/docs/plans/hobby)
- Hobby: function maximum duration 300 s; 100 deployments per day; runtime logs kept 1 hour; 200 projects. — [Vercel: Hobby plan](https://vercel.com/docs/plans/hobby)
- Exceeding a Hobby limit: "you will have to wait until 30 days have passed before you can use the feature again"; Vercel can pause a Hobby team, and a paused team does not resume automatically. — [Vercel: Hobby plan](https://vercel.com/docs/plans/hobby); [Vercel: Fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)
- Commercial use: Hobby is limited to personal or non-commercial purposes; all commercial usage requires Pro or Enterprise. Pro developer seats are $20 per user per month. — [Vercel Terms of Service](https://vercel.com/terms); [Vercel: Fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines); [Vercel: Hobby plan](https://vercel.com/docs/plans/hobby)
- Vercel Cron on Hobby: 100 jobs per project, but each may run only once per day with ±59 minutes precision; more frequent expressions fail deployment. Cron Jobs are labelled a legacy feature being migrated to "Schedules". — [Vercel: Cron usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- Pro overage rates for reference: $0.60 per 1M invocations; image transformations $0.05 per 1K; Active CPU from $0.128 per hour. — [Vercel: Fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)
- Neon Free: 100 CU-hours per project per month; 1 GB Postgres storage per project (20 GB across projects); 100 projects; 10 branches per project; autoscaling up to 2 CU; scale to zero after 5 minutes, not configurable; 5 GB egress per project per month; 6-hour restore window. Launch plan: $0.106 per CU-hour, $0.35 per GB-month. Likely to change (Neon has revised its plans repeatedly). — [Neon pricing](https://neon.com/pricing)
- Neon pooling: PgBouncer in transaction mode, up to 10,000 client connections; a 0.25 CU compute has `max_connections` 112 (105 usable). Transaction mode rules out `SET`, `LISTEN/NOTIFY`, SQL-level `PREPARE` and session advisory locks; protocol-level prepared statements are supported. — [Neon: Connection pooling](https://neon.com/docs/connect/connection-pooling)
- Neon cold start after scale to zero: "a few hundred milliseconds"; Neon's performance page cites about 500 ms. — [Neon: Scale to zero](https://neon.tech/docs/introduction/scale-to-zero); [Neon: faster](https://neon.com/faster)
- GitHub Actions `schedule`: minimum interval 5 minutes; "can be delayed during periods of high loads", including the start of every hour; "some queued jobs may be dropped"; runs only on the default branch; in public repositories scheduled workflows are disabled after 60 days without repository activity. — [GitHub Docs: Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

### Inferences
- A 10-minute cron pinging the app would keep Neon awake around the clock if every run touches the database: at the 0.25 CU minimum that is about 0.25 x 730 = 183 CU-hours per month, above the 100 CU-hour allowance. Either make most cron runs avoid the database (check a cheap flag first), lengthen the interval, or accept that the compute must be allowed to sleep. This arithmetic assumes a 0.25 CU minimum, which the pricing page did not state explicitly.
- Schedule the GitHub cron at off-minutes (for example `7-59/10 * * * *`) to avoid top-of-hour congestion, and make every job idempotent and catch-up capable, because runs can be late or dropped.
- Never route video through `next/image` or a Vercel function. With clips and posters served from an R2 custom domain, Vercel traffic is HTML/JSON only and 100 GB goes a long way. Serve posters as pre-sized files from R2 (`unoptimized`) to avoid the 5,000 transformation cap.
- Any monetisation (ads, paid features, sponsorship) most likely moves SkillVerse off Hobby under the terms; budget $20 per month for Pro at that point or plan a move to Cloudflare Workers/Pages (OpenNext), which also sits next to R2.

### Gaps
- Vercel's detailed list of what counts as "commercial" (ads, donations, affiliate links) did not render in the fetched page; confirm in the Terms before any monetisation.
- Vercel's function request body limit (commonly cited as 4.5 MB) was not found in the pages read.
- GitHub Actions free minutes for private repositories were not verified; if the repository is private, a job every 10 minutes (about 4,320 runs per month, each billed as at least one minute) may exceed the free allowance. Verify, or keep the repo public, or use another free scheduler.
- Cloudflare Workers/Pages free limits and Supabase free-tier limits were not researched in this pass.

## B1. Cloudflare R2 cost model versus Stream, Bunny, Mux

### Takeaway
Raw progressive MP4 on R2 behind a custom domain is by far the cheapest option: 10 GB free, zero egress, and operations allowances that will not bind at early scale. Managed video platforms charge per minute stored and delivered and have no meaningful free tier for UGC. R2's storage price rises on 2027-01-01.

### Cited Findings
- R2 Standard: storage $0.0185 per GB-month "rising from $0.015 on January 1, 2027" (existing pay-as-you-go subscriptions keep $0.015 until 2027-03-15); Class A $4.50 per million; Class B $0.36 per million; no egress charges. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- R2 free tier (Standard only): 10 GB-month storage, 1 million Class A, 10 million Class B per month. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- Class A includes PutObject, CopyObject, ListObjects, CreateMultipartUpload, UploadPart, CompleteMultipartUpload; Class B includes GetObject and HeadObject; DeleteObject and AbortMultipartUpload are free. Usage is rounded up to the next billing unit. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- Infrequent Access: $0.01 per GB-month, $0.01 per GB retrieval, 30-day minimum storage duration, Class A $9.00 and Class B $0.90 per million. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- `r2.dev` public URLs are rate-limited, uncached, and "should only be used for development purposes". A custom domain enables Cloudflare Cache (including Smart Tiered Cache), WAF rules and token authentication. Only certain file extensions are cached by default; caching everything needs a "Cache Everything" rule. Public buckets do not expose listing. — [Cloudflare R2: Public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)
- Cloudflare Stream: $5 per 1,000 minutes stored (prepaid), $1 per 1,000 minutes delivered; encoding and ingress free; no free allotment listed. — [Cloudflare Stream pricing](https://developers.cloudflare.com/stream/pricing/)
- Bunny Stream: encoding free; storage from $0.01 per GB; CDN from $0.005 per GB; $1 monthly minimum; 14-day trial. — [bunny.net Stream pricing](https://bunny.net/pricing/stream/)
- Mux: 100,000 delivery minutes free per month; pay-as-you-go 1080p basic encoding free, storage $0.003 per minute per month, delivery $0.001 per minute beyond the free minutes; PAYG includes a $20 monthly usage credit. — [Mux pricing](https://www.mux.com/pricing)
- Mux free plan is reported to cap stored videos at 10 (third-party aggregator; not confirmed on Mux's page). — [outmano: Mux pricing](https://outmano.com/tools/mux/pricing)

### Inferences
- Storage capacity of the free 10 GB: 500 clips at the 20 MB cap; about 1,250 clips at 8 MB (60 s at roughly 1 Mbps total); about 2,500 clips at 4 MB (30 s). These sizes are arithmetic from bitrate, not measurements.
- Cost beyond free, at the 2027 price: 100 GB stored costs (100 - 10) x $0.0185 = about $1.67 per month; 1 TB about $18.76 per month. Storage, not traffic, is the only cost that grows, so retention rules (B4) are the main lever.
- Operations: one clip is about 2 Class A operations (video PUT + poster PUT), so 1 million free Class A covers roughly 500,000 uploads per month. Each uncached playback generates several GetObject (range) requests; with a custom domain and caching, most views should not reach R2, so the 10 million Class B allowance is unlikely to bind early. Cache-hit behaviour for large ranged video was not verified.
- Same 1,000 one-minute clips: R2 about 8 GB, free. Stream $5 per month stored plus $1 per 1,000 minutes watched. Mux $3 per month stored (covered by the $20 credit up to about 6,600 stored minutes if the credit applies as stated). Stream or Mux only make sense once adaptive bitrate is needed, which 480p clips under 60 s do not require.
- Use a public bucket on a custom domain with unguessable keys for approved clips (cacheable), and presigned GET or a private prefix only for clips pending review; presigned URLs vary per request and defeat caching.

### Gaps
- Whether Cloudflare's default cache rules cache `.mp4` on the free plan, the maximum cacheable object size, and range-request behaviour on cache miss were not confirmed; Cloudflare's terms on serving video through the CDN from R2 should also be read.
- YouTube unlisted embedding (API upload quota, ToS for app-uploaded user content, player branding) was not researched.
- Bunny per-region storage and Asia delivery rates were not on the page read.

## B2. Client-side compression, file sizes, posters, faststart

### Takeaway
WebCodecs-based transcoding with Mediabunny is the practical 2026 choice for shrinking clips and producing faststart MP4 in the browser; ffmpeg.wasm is roughly an order of magnitude slower with a much larger download. Keep it optional, with a raw-upload fallback.

### Cited Findings
- Mediabunny is the successor to `mp4-muxer` and `webm-muxer`, which are deprecated. — [ryusei.io: in-browser conversion with WebCodecs](https://ryusei.io/en/article/browser-video-webcodecs); [midee.app](https://midee.app/blog/why-i-replaced-ffmpeg-wasm-with-webcodecs/)
- Measured speed (third-party blogs, desktop hardware): a 20-second video took 20.1 s with ffmpeg.wasm versus 0.82 s with WebCodecs + Mediabunny; another test found WebCodecs 7.5x–10.1x faster in Chromium 145 and noted ffmpeg.wasm sometimes produced smaller files; a third reports 95 s reduced to 9 s. — [ryusei.io](https://ryusei.io/en/article/browser-video-webcodecs); [videocompress.dev](https://videocompress.dev/webcodecs-vs-ffmpeg-wasm); [clearpix.org](https://clearpix.org/blog/webcodecs-mediabunny-vs-ffmpeg-wasm/)
- ffmpeg.wasm core download is put at about 33 MB by one source and it cannot use hardware encoders. — [clearpix.org](https://clearpix.org/blog/webcodecs-mediabunny-vs-ffmpeg-wasm/); [dayverse.id](https://dayverse.id/en/articles/why-ffmpeg-wasm-fails-leverage-gpu-acceleration/)
- Mediabunny Conversion API: video options `width`, `height`, `fit` (`fill`/`contain`/`cover`), `frameRate`, `codec`, `quality`, `keyFrameInterval`, `rotate`, `crop`; audio `codec`, `quality`, `numberOfChannels`, `sampleRate`; `trim: {start, end}` in seconds; `conversion.onProgress` reports 0–1. — [Mediabunny: Converting media files](https://mediabunny.dev/guide/converting-media-files)
- Mediabunny MP4 `fastStart`: `false` puts metadata at the end; `'in-memory'` buffers all chunks and writes metadata at the start (the default with `BufferTarget`); `'reserve'` pre-allocates space and needs `maximumPacketCount`; `'fragmented'` produces fMP4, which is less widely supported and not seekable in some players. Fast Start lets a file "stream over the web without range requests". — [Mediabunny: Output formats](https://mediabunny.dev/guide/output-formats)

### Inferences
- Pipeline: record with MediaRecorder at a capped bitrate; if `VideoEncoder` exists, convert with Mediabunny to H.264/AAC MP4, 480p `contain`, 30 fps, `fastStart: 'in-memory'` (clips under 20 MB fit in memory comfortably); otherwise upload the recording as is.
- MediaRecorder output is often fragmented or has metadata at the end and may lack a duration, so a remux through Mediabunny is worthwhile even without re-encoding, to get seekable, instantly starting playback.
- Size targets (arithmetic): 800 kbps video + 64 kbps audio gives about 6.5 MB per 60 s and 3.2 MB per 30 s; 1.2 Mbps + 96 kbps gives about 9.7 MB per 60 s. A 20 MB cap is generous; a 10 MB target would double free-tier capacity.
- Poster: draw a frame from a `<video>` element (or Mediabunny's decoded frame) to a canvas and export WebP/JPEG at about 480 px wide, 20–40 KB, uploaded alongside the clip. Feeds then load posters only and fetch video on tap or when in view.

### Gaps
- No measurements found for WebCodecs or ffmpeg.wasm encode speed on low-end Android phones; all benchmarks above are desktop. Test on a real entry-level device before making transcoding mandatory.
- Mediabunny bundle size, licence and exact browser-support matrix were not on the pages read.
- Hardware H.264 encoder availability and quality quirks on cheap Android chipsets were not researched.

## B3. Upload reliability on mobile networks

### Takeaway
At a 20 MB cap, a single presigned PUT with retry is adequate, and R2's own guidance reserves multipart for files above roughly 100 MB. Multipart buys resumability only at the cost of extra Class A operations and a 5 MiB minimum part size.

### Cited Findings
- R2 multipart: minimum part 5 MiB (except the last), maximum part 5 GiB, up to 10,000 parts, object up to 5 TiB; all parts except the last must be the same size; incomplete uploads are aborted after 7 days by default. Single-PUT maximum is 5 GiB, and single uploads are recommended for files under about 100 MB. — [Cloudflare R2: Multipart upload](https://developers.cloudflare.com/r2/objects/multipart-objects/)
- CreateMultipartUpload, UploadPart and CompleteMultipartUpload are each Class A operations; AbortMultipartUpload is free. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- Failed requests that pass authentication (for example a PutObject returning 412 or 400 BadDigest) are still billed as Class A. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)

### Inferences
- A 20 MB file split into 5 MiB parts is 4 parts plus create and complete: 6 Class A operations instead of 1. Still negligible against 1 million free, but the added complexity only pays off for users on poor connections.
- Recommended pattern: keep the recorded blob in OPFS/IndexedDB until the server confirms the object; upload with `XMLHttpRequest` for progress; retry with exponential backoff and a fresh presigned URL (short expiry, content-type and content-length-range constrained); confirm server-side with a HeadObject before marking the proof submitted.
- If telemetry shows frequent failures above about 8 MB, add presigned multipart (one presigned URL per part, retry per part) rather than tus, which would need a server component that Vercel Hobby functions are poorly suited to.

### Gaps
- R2's documentation page did not state whether presigned URLs work for UploadPart (they do in the S3 model, but this was not confirmed for R2 here).
- No data found on mobile upload failure rates in Vietnam or on typical uplink speeds.
- tus-on-R2 options were not researched.

## B4. Retention and lifecycle to cap storage

### Takeaway
R2 lifecycle rules can expire objects by key prefix after N days, at no charge for the deletes, so storage can be capped by designing key prefixes around retention classes.

### Cited Findings
- Lifecycle rules can expire objects after a number of days or on a date, transition Standard to Infrequent Access (each transition is a Class A operation), filter by prefix, and abort incomplete multipart uploads (default rule: 7 days). Up to 1,000 rules per bucket. — [Cloudflare R2: Object lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
- Objects are "typically removed within 24 hours" of expiry. Only prefix filtering is documented (no tag or size filters). Rules can be set in the dashboard, with Wrangler (`wrangler r2 bucket lifecycle add`) or through the S3 API. — [Cloudflare R2: Object lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
- DeleteObject is free. — [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)

### Inferences
- Because rules filter only by prefix and count age from upload, retention class must be encoded in the key: for example `tmp/` (unconfirmed uploads, expire in 1 day), `pending/` (awaiting review, expire in 14–30 days), `clips/` (approved, kept or expired after N months), `posters/` (kept indefinitely). Moving a clip between classes is a CopyObject (Class A) plus a free delete.
- "Keep only the poster" for old or rejected proofs is cheap: delete the video explicitly from the cron job and leave the 20–40 KB poster, which preserves feed history at about 1/200 of the storage.
- Infrequent Access is not worth it at this scale: the 30-day minimum, retrieval fee and exclusion from the free tier outweigh the saving.

### Gaps
- How lifecycle expiration deletes are billed is not stated on the pricing page (DeleteObject is free; lifecycle expiry is presumably the same).
- Legal retention needs (keeping evidence of reported content for a period) were not researched.

## B5. Low-cost moderation: text, image, video, CSAM, duplicates

### Takeaway
Free building blocks exist for text and still images (OpenAI's moderation endpoint), and frame sampling makes them usable for short clips; purpose-built video moderation is priced per minute and is not free-tier friendly. Perspective API is shutting down on 2026-12-31 and should not be adopted.

### Cited Findings
- Perspective API stops working on 2026-12-31; new usage and quota requests closed around February 2026. Sources are vendor pages promoting replacements; no official Google/Jigsaw page was read. — [GetStream: Perspective API alternative](https://getstream.io/blog/perspective-api-alternative/); [Lasso Moderation](https://www.lassomoderation.com/blog/perspective-api/)
- OpenAI moderation endpoint is free to use; `omni-moderation-latest` accepts text and images (not audio); image files up to 20 MB; some categories are text-only and score 0 for image-only input; lowest-tier rate limits listed as 250 RPM, 5,000 RPD, 10,000 TPM. — [OpenAI: Moderation guide](https://developers.openai.com/api/docs/guides/moderation); [OpenAI: omni-moderation-latest](https://developers.openai.com/api/docs/models/omni-moderation-latest)
- OpenAI states suspected CSAM should not be sent to this model; a separate CSAM image classifier is available to approved organisations. — [OpenAI: Moderation guide](https://developers.openai.com/api/docs/guides/moderation)
- Amazon Rekognition content moderation: about $0.001 per image (first million) and $0.10 per minute of stored video (third-party aggregators, not AWS's page). — [Activepieces: Rekognition pricing 2026](https://www.activepieces.com/blog/aws-rekognition-pricing-cost-per-feature-2026)
- Cloudflare CSAM Scanning Tool: compares content served through the Cloudflare cache against lists from child-safety organisations such as NCMEC; enabled under Caching > Configuration with a notification email; on a match Cloudflare blocks the content where possible and sends a daily email with file paths. The page refers to images and does not state cost, plan, video coverage or R2 specifics. — [Cloudflare: CSAM Scanning Tool](https://developers.cloudflare.com/cache/reference/csam-scanning/)
- Self-hosted text options exist (openspective, a Perspective-compatible server; Llama Guard) but need a host. — [openspective on GitHub](https://github.com/aryan-tah/openspective); [Lasso Moderation](https://www.lassomoderation.com/blog/perspective-api/)

### Inferences
- A zero-cost baseline: (1) text (captions, comments, names) through OpenAI moderation at write time; (2) for each clip, the client-generated poster plus 2–4 extra frames sent as images to the same endpoint from the cron job or upload-confirm handler; (3) user reports and a small admin queue; (4) new accounts' clips held in `pending/` until checks pass. At 5,000 requests per day and about 4 images per clip, that covers on the order of 1,000 clips per day, if the listed limits apply to the account.
- Client-side classifiers such as NSFWJS can only be a pre-filter that saves an upload, never the control, because the client is untrusted. Frames used for moderation should ideally be extracted server-side or cross-checked, since a malicious client can submit innocuous frames; with no server-side video decoding on Vercel Hobby, reports and reviewer sampling must cover this hole.
- Vietnamese-language toxicity accuracy of any free model is unproven; keep a local blocklist and report flow alongside.
- Serving approved media through a Cloudflare custom domain with the CSAM Scanning Tool enabled adds a hash-matching layer at no engineering cost, but its coverage of video is unconfirmed, so it does not discharge reporting obligations by itself.
- An LLM with vision could review sampled frames for "does this clip plausibly show the claimed skill" as well as safety, but that is a paid per-call cost and was not priced here.

### Gaps
- NSFWJS model size, accuracy and mobile performance were not sourced.
- PhotoDNA access terms, and the legal CSAM reporting obligations that apply to a Vietnam-based operator with international users, were not researched; this needs legal input before public launch of UGC video.
- Google Cloud Vision SafeSearch pricing and free units, and Cloudflare Workers AI moderation models, were not checked.
- Perceptual hashing for duplicate video detection in JavaScript (per-frame pHash/dHash libraries, thresholds) was not researched. A cheap first step that needs no library is an exact-duplicate check using a SHA-256 of the file computed client-side with Web Crypto and re-verified against the R2 ETag/size, which catches re-uploads but not re-encodes.
- LLM-based moderation cost per clip was not computed.
