# Onboarding/activation and cold-start/community-seeding for new consumer social apps (as of Dec 2026)

Reading notes for the writer:
- Evidence quality is uneven. The strongest items are first-party interviews (Duolingo via First Round, Pinterest via Reforge, Discord's own blog, Chris Dixon's essay, Lenny Rachitsky's research). Benchmarks (retention, push opt-in, K-factor, auth success) come mostly from vendor blogs with undisclosed methodology and they conflict with each other.
- Almost every benchmark is for native apps. I found no reliable benchmark specific to PWAs or to Vietnam.
- Several famous case-study numbers are old (2012-2017). Years are flagged.
- Items marked "search summary only" were seen only in a search-result summary; I did not open the underlying page.

## 1. Activation: time-to-value, deferred signup, guest browsing, onboarding steps, retention benchmarks

### Takeaway
The best-documented evidence (Duolingo, Pinterest) says to let people experience the product before asking for an account, then place the signup prompt at a moment of earned value; a mandatory login before any content, as SkillVerse has today, is the pattern those teams moved away from. Retention benchmarks are low and inconsistent (D30 commonly single digits), so SkillVerse should measure against its own cohorts rather than a published number.

### Cited Findings
- Duolingo: moving the signup screen back a few steps (letting users try a lesson first) raised DAU by about 20%, per then-VP Growth Gina Gotthilf. Roughly three years later, re-tuning the optional "soft walls" and the required "hard wall" added a further 8.2% DAU. Single interview, self-reported, published 2017. — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- Duolingo: replacing a prominent "Discard my progress" button with a subtle "Later" button on the signup prompt improved results (no figure given). Advice quoted: "Think of soft walls as lining up dominoes." — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- Duolingo: a badge awarded just for signing up had no effect and was killed: "Signing up is rarely an achievement that instills pride." A later badges system gave +2.4% DAU and +116% friends added. — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- Duolingo currently lets new users finish a full lesson before any account prompt (search summary only). — [Appcues](https://appcues.com/blog/gradual-engagement-mobile-app-first-screen)
- Trade-off noted in a 2015 breakdown: with deferred signup, Duolingo does not get some users' emails, which it could otherwise use to bring them back (search summary only). — [Product Breakdown, Medium](https://medium.com/product-breakdown/product-breakdown-3-learnings-from-the-duolingo-app-7cb4a2e15cb3)
- Pinterest (Casey Winters): search visitors were browsing but not signing up, so the team stopped the infinite scroll after a while and showed a banner "Sign up to see more of this content." That one change raised conversion by 50% and "every graph in the company kinked upward." Note this is a partial wall after free browsing, not a wall before any content. — [Reforge](https://www.reforge.com/blog/casey-winters-pinterest-retention-seo)
- Pinterest: a secondary newsletter, citing an ABtest.design case study, claims that allowing content exploration before signup raised signups by 20%, and that Pinterest lets people scroll about three pages before prompting. Not verified against a Pinterest primary source (search summary only). — [Growth Designers newsletter](https://growth-designers.beehiiv.com/p/newsletter-a-b-test-examples)
- Pinterest: an email onboarding series explaining how the product works did not improve activation; the email promoting the app "had more unsubscribes than app downloads." Lesson stated: content relevant to why the user joined matters more than how-to education. — [Reforge](https://www.reforge.com/blog/casey-winters-pinterest-retention-seo)
- Pinterest: renaming "Pin It" to the localized word for "Save" in new non-US markets made activation rates rise immediately. — [Reforge](https://www.reforge.com/blog/casey-winters-pinterest-retention-seo)
- Activation rate benchmark (Lenny Rachitsky survey, 2022): average 34%, median 25% across products; SaaS-only average 36%, median 30%. "Good" is defined as 60th percentile, "great" as 80th (search summary only; per-category tables not read). — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/what-is-a-good-activation-rate)
- PostHog's caveat on the same benchmarks: the ranges are extremely wide (search summary only). — [PostHog newsletter](https://newsletter.posthog.com/p/wtf-is-activation-and-why-should)
- Retention benchmarks conflict by source (all search summary only, native apps):
  - One vendor table lists social at 40% D1 / 18% D7 / 12% D30 median. Attribution between the two sources below was ambiguous in the summary. — [UXCam](https://uxcam.com/blog/mobile-app-retention-benchmarks.md)
  - Another guide puts social at roughly D1 25-29%, D7 9-10%, D30 about 5% (attributed to Adjust and Sendbird), education D30 often below 3% (attributed to Plotline), and the all-category D30 average at 7%. — [Lovable guide](https://lovable.dev/guides/what-is-a-good-retention-rate-for-an-app)
  - Pushwoosh 2025 study: iOS D7 6.89%, D30 3.10%. — [Pushwoosh](https://www.pushwoosh.com/blog/increase-user-retention-rate.md)
  - Braze lists social media D30 at about 3.0% / 1.6% and education at 2.7% / 2.2% (two columns whose labels did not come through). — [Braze](https://www.braze.com/resources/articles/mobile-app-retention.md)
- Duolingo's guidance on testing for small apps: "you should have at least 100,000 DAUs to run an A/B test"; "For new apps, you should focus on A/B tests that bring a 20-30% increase in your metrics." — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)

### Inferences
- SkillVerse's login-before-anything wall is the highest-leverage thing to change. The pattern supported by evidence is: public skill pages, milestones and tips readable without an account; let a guest pick a skill and tick the first milestone locally; ask for the account at the moment they want to keep progress, save a tip, or submit a verification video.
- The Pinterest result is often quoted as "walls work." Read carefully, it says a wall placed after the visitor has seen value converts well. Both cases point to the same design: free value first, then a clearly justified prompt.
- The "signup badge had no effect" result suggests SkillVerse should celebrate the first ticked milestone, not account creation.
- Pinterest's failed how-to emails suggest onboarding should show content for the skill the user picked rather than explain how SkillVerse works.
- With far fewer than 100k DAU, SkillVerse cannot A/B test small changes. It should make large, opinionated changes and compare weekly cohorts before and after.
- Deferred signup costs re-engagement reach (no email). For a PWA with weak push on iOS (section 5), capturing an email or Google account soon after the first value moment matters more than it does for a native app.

### Gaps
- No reliable data found on TikTok's no-login feed or Reddit's logged-out experience and their measured effect on signup or retention.
- No evidence found on the optimal number of onboarding steps or personalization questions, on permission priming lift, or on empty-state design. These are widely asserted in growth blogs, but I did not find a sourced experiment.
- No D1/D7/D30 benchmarks for PWAs or for Vietnamese consumer apps. Published benchmarks disagree by a factor of 2-4 for the same category.
- The Duolingo figures are DAU lifts, not retention lifts, and are from before 2017.

## 2. Signup friction: social login, one-tap, magic link vs OTP vs passkeys on mobile web

### Takeaway
Google One Tap has the largest reported effect on mobile-web signups of anything I found, though all figures are Google-published case studies. There is no vendor-neutral comparison of magic links against OTP; the only hard comparisons favor passkeys over other methods.

### Cited Findings
- Reddit: Google One Tap lifted new sign-ups by 90% and returning-visitor sign-ins by 100% on mobile web; button plus One Tap together roughly doubled conversion. Google-published, self-reported (search summary only). — [Google Identity case study: Reddit](https://developers.google.com/identity/sign-in/case-studies/reddit)
- Pinterest: One Tap gave +47% sign-ups and +16% sign-ins on web and mobile web; +126% and +34% on Android (search summary only). — [Google Identity case study: Pinterest](https://developers.google.com/identity/sign-in/case-studies/pinterest)
- eBay: sign-in completion rose 5% on desktop and 12% on mobile web among users shown the prompt (search summary only). — [Google Identity case study: eBay](https://developers.google.com/identity/sign-in/case-studies/ebay)
- Pinterest (Casey Winters): allowing signup with only a phone number produced the same activation rate as email signup while bringing in "a lot more users." — [Reforge](https://www.reforge.com/blog/casey-winters-pinterest-retention-seo)
- Passkeys: the FIDO Passkey Index (Oct 2025) reports a 93% sign-in success rate for passkeys versus 63% for other methods (search summary only). — [FIDO Alliance](https://fidoalliance.org/wp-content/uploads/2025/10/FIDO-Passkey-Index-October-2025.pdf)
- Mercari: passkeys reached 82.5% sign-in success versus 67.7% for SMS OTP, as cited by a passkey vendor (search summary only). — [Corbado](https://www.corbado.com/blog/passkeys-passwordless-phishing-resistant-mfa.md)
- A vendor study (2024) reported 58% of users opted in to passkey enrollment when it was offered right after a successful magic-link sign-in (search summary only). — [Corbado](https://corbado.com/blog/3-authentication-factors-sign-up-conversion)
- One auth vendor states that public figures for magic links and email OTP measure delivery or signup rather than login success, so no cross-industry success rate exists (search summary only). — [MojoAuth](https://mojoauth.com/blog/login-success-rates-passkeys-otp-magic-links-passwords)

### Inferences
- SkillVerse already offers Google sign-in; adding One Tap on mobile web is a small change with the best-supported upside, especially for Android Chrome users who are already signed in to Google.
- Magic links have a known weak point on mobile web that the data above does not quantify: the link opens in the mail app's browser or a different browser from the one where the session started, and inside in-app browsers (Facebook, Zalo, TikTok) Google sign-in is often blocked. A 6-digit email code typed into the same tab avoids the context switch. This is reasoning, not a sourced measurement; SkillVerse should instrument magic-link start versus completion to find out.
- Since SkillVerse growth will likely come through links shared in Facebook groups and Zalo, sign-in must be tested inside those in-app browsers specifically.
- Passkeys look best as a returning-user convenience offered after first sign-in, not as the first-time signup method.

### Gaps
- No independent (non-Google) measurement of One Tap lift.
- No head-to-head data for magic link versus email OTP completion rates.
- Nothing found on Zalo or Facebook login conversion in Vietnam, or on in-app browser sign-in failure rates.

## 3. Cold start: how networks seeded content and density, and what applies to a hobby/skill app

### Takeaway
Successful networks started with one small, dense group reached by hand, and many began as a tool that was useful alone. Early growth came from one to three channels, mostly founders' own networks, direct outreach and existing communities, none of which need a budget.

### Cited Findings
- Lenny Rachitsky's research on early consumer growth: seven strategies cover how the big consumer apps got their first 1,000 users; most startups found early users through a single strategy and none succeeded with more than three; direct outreach (email, DMs, calls) mattered for about 30% of consumer startups (2020, updated later; partly search summary). — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-the-biggest-consumer-apps-got); [updated guide](https://www.lennysnewsletter.com/p/consumer-business-find-first-users)
- The seven strategies with examples: go where users are offline (Tinder at USC sororities and fraternities; Nextdoor pitching one neighborhood's HOA board, Lorelei; Etsy at craft fairs; Pinterest set on Apple Store demo machines); go where users are online (Dropbox demo video on Hacker News; Netflix staff participating in DVD enthusiast forums; Buffer about 150 guest posts in nine months reaching about 100,000 users); invite friends (Facebook: one post to a roughly 300-person house mailing list gave 1,200-1,500 registrants in 24 hours; Yelp and Quora seeded from founders' networks); create FOMO (Pinterest invite-only with design bloggers; Spotify 5 invites per user; Clubhouse private TestFlight); leverage influencers (Twitter got 250+ signups in a day from one blog post when it had under 600 users); get press; build a community pre-launch (Product Hunt: 30 users on day one, 100 by end of week one; Stack Overflow seeded with content in private beta from the founders' blog audiences). — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-the-biggest-consumer-apps-got)
- Reddit: co-founder Steve Huffman said he and Alexis Ohanian submitted content under many fake accounts so the site looked alive and to set the tone with material they wanted to see; the practice faded as real users arrived (reported 2012). — [Daily Dot](https://dailydot.com/parsec/steve-huffman-built-reddit-fake-accounts); [Vice](https://www.vice.com/en/article/how-reddit-got-huge-tons-of-fake-accounts-2/)
- Chris Dixon, "Come for the tool, stay for the network" (2015): attract users with a single-player tool, then move them into a network. "The tool helps get to initial critical mass. The network creates the long term value for users, and defensibility for the company." Examples: Delicious (bookmark storage, then tagging network) and Instagram (free filters and easy posting to Facebook/Twitter, then its own network). He notes Facebook and Twitter succeeded without a single-player mode. — [cdixon.org](https://cdixon.org/2015/01/31/come-for-the-tool-stay-for-the-network)
- Andrew Chen's "atomic network": the smallest network that can sustain itself, with enough of the right people that the product delivers its core value and the group keeps returning; he argues many dominant networks began in niche markets, and that attracting the "hard side" is the central problem (search summary only). — [Lenny's Newsletter on the atomic network](https://www.lennysnewsletter.com/p/the-atomic-network); [a16z book page](https://a16z.com/books/the-cold-start-problem/)
- Discord: the team shared the app with friends in the Final Fantasy XIV community and it spread guild to guild; the turning point was a user posting about it in the FFXIV subreddit. Early usage was tiny (accounts range from 10-20 daily users to a couple of hundred signups) (search summary only). — [Discord blog](https://discord.com/blog/whats-going-down-in-discord-town)
- Strava: early adoption was driven by a single-player tool, desktop analytics that visualized performance data from hardware devices; the founders bootstrapped until 2011 and raised after reaching about 20 thousand users (secondary newsletter, search summary only). — [Tech Stadium](https://techstadium.substack.com/p/strava-analyzing-the-growth-playbook)
- Letterboxd: aimed at cinephiles rather than casual moviegoers; about 30k members in its first year (secondary profile, search summary only). — [Seeking Solutions](https://seekingsolutions.substack.com/p/how-they-bootstrapped-ep-2-letterboxd)
- Niche interest networks were growing as of 2024-2025: Bloomberg and the Boston Globe reported users moving to Strava, Letterboxd and similar niche social apps (headlines only; articles not read). — [Bloomberg, Aug 2024](https://www.bloomberg.com/news/articles/2024-08-31/strava-and-letterboxd-surge-as-users-crave-social-media-refuge); [Boston Globe, Nov 2025](https://www.bostonglobe.com/2025/11/01/business/strava-letterboxd-niche-social-media/)
- BeReal: founders started with their own network and app directories. The campus ambassador program (from June 2021) recruited ambassadors by Instagram DM and paid $30, later $50, per referred download; a 2022 version used parties (free entry for downloading and adding five friends at Harvard; join and invite two friends at Stanford), Greek houses and student newspapers. Downloads went from 6 million (April 2022) to 30 million (Sept 2022); the source does not attribute this to the program and has some date inconsistencies. — [First 1000](https://read.first1000.co/p/bereal)
- BeReal's daily actives reportedly fell from about 20 million to about 6 million within months in early 2023 (search summary only; source attribution unclear between two newsletters). — [First 1000](https://read.first1000.co/p/bereal)

### Inferences
- SkillVerse has a natural single-player mode: a personal tracker of 5 milestones per skill plus saved tips. It should be satisfying with zero other users, since that is what a new visitor gets on day one. Verification by video and tips are the network layer added on top.
- The atomic network for SkillVerse is probably one skill in one community (for example one hobby with an active Vietnamese Facebook group), not "all hobbies." Density in 2-3 skills beats thin coverage of 50. Skill pages with no tips and no verified milestones should not be launched broadly.
- Seeding content is legitimate and expected: the team can write the first tips and record the first verification videos for the launch skills under their real accounts. Reddit-style fake personas carry a trust risk in a small community and clash with a verification feature; clearly labeled team or "founding member" accounts give the same liveliness without the deception.
- The applicable zero-budget channels are direct recruitment in existing Vietnamese Facebook groups, Zalo groups and Discord servers for the chosen hobbies, recruiting a handful of group admins or hobby creators as founding members, and the founders' own networks. BeReal's paid ambassadors and parties are a budget tactic; the no-cost equivalent is giving club organizers or group admins a reason to bring their group (a group challenge, a visible "verifier" role).
- BeReal is also a warning: an acquisition spike driven by incentives and a notification gimmick did not hold. Retention of the first dense group matters more than the size of the spike.
- The "hard side" for SkillVerse is likely people willing to post tips and verification videos. They need the most attention and recognition.

### Gaps
- No primary account found of how Strava, Letterboxd or Nextdoor recruited their very first users beyond what is listed.
- No evidence found on importing or bridging from Facebook groups or Discord as a deliberate seeding tactic, or on hobby/skill apps specifically.
- No evidence found about collaborative challenges as a cold-start mechanism.
- Chen's book was not read directly; the atomic-network points are from summaries.

## 4. Virality: share cards, invites, referrals, public pages and SEO

### Takeaway
For most consumer products a realistic viral factor is 0.15-0.25, so virality amplifies other channels rather than replacing them. The best-supported compounding channel for a content network is public, indexable pages (which again requires removing the login wall); evidence for share cards is mostly anecdotal.

### Cited Findings
- K-factor benchmarks from a practitioner compilation: for consumer internet products a sustainable viral factor of 0.15-0.25 is good, 0.4 great, about 0.7 outstanding (search summary only). — [Saxifrage](https://www.saxifrage.xyz/post/k-factor-benchmarks)
- A K above 1 is rare and hard to sustain, and mostly limited to products where inviting others is core to the value (search summary only). — [Tenjin glossary](https://tenjin.com/glossary/k-factor/)
- Amplitude argues virality is overrated relative to retention (title and summary only). — [Amplitude](https://www.amplitude.com/blog/going-viral-is-overrated)
- Pinterest built an SEO experiment framework, added descriptive text around images so search engines could understand pages, and found many commonly cited SEO best practices did not help; traffic impact is described as "dramatic" with no figures. — [Reforge](https://www.reforge.com/blog/casey-winters-pinterest-retention-seo)
- A secondary source notes that search engines cannot crawl behind signup walls, so opening the logged-out product let more Pinterest content get indexed (search summary only). — [Growth Designers newsletter](https://growth-designers.beehiiv.com/p/newsletter-a-b-test-examples)
- Pinterest generates topic pages at scale from user-generated pins, per secondary SEO write-ups, with no traffic figures (search summary only). — [HubSpot](https://blog.hubspot.com/marketing/programmatic-seo)
- Duolingo badges: +116% friends added, showing that an achievement system can increase social connections inside the product (2017). — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- Loom added a referral program only after about 21k users ($5 per coworker, up to $50), having first grown through a Product Hunt launch (about 3k users) and internal champions. — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-the-biggest-consumer-apps-got)
- Spotify limited early users to 5 invites each; Pinterest was invite-only until 2012. — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-the-biggest-consumer-apps-got)

### Inferences
- Public pages are the prerequisite for every loop in this section: a shared milestone link, an OG image preview in Zalo or Facebook, a public profile, and search traffic all dead-end at a login wall today.
- A verified milestone is SkillVerse's natural shareable object. The share should link to a public page that shows the achievement and invites the viewer to start the same skill, so the recipient gets value before signing up.
- Programmatic skill pages ("how to learn X: 5 milestones plus community tips") fit the Pinterest pattern: structured pages whose unique text comes from user tips. They are only worth indexing where real tips exist; thin pages are unlikely to rank.
- Paid referral incentives are out of budget and, per the Loom sequence, came after product pull existed. Non-monetary mechanics that fit SkillVerse: asking a friend to be the verifier of a milestone (the invite is part of the core action), and group challenges where a skill is done together.
- Expect K well below 1. Plan for virality to add perhaps 15-25% on top of whatever outreach and SEO bring in, not to carry growth.

### Gaps
- No verified numbers found for share cards (Strava, Spotify Wrapped, Duolingo streak sharing) driving signups. Figures circulating in marketing blogs (for example "80% organic acquisition" for Duolingo, "100M+ Wrapped shares") had no primary citation and are omitted as unverified.
- No evidence found on embeddable badges, OG image impact on click-through, or collaborative challenges as measured growth loops.
- No sourced share of traffic from programmatic or UGC SEO for Quora, Pinterest or similar networks. The effect of AI search answers on "how to" query traffic in 2025-2026 was not researched and is a real risk to an SEO-led plan.
- A median app K-factor of 0.45 attributed to Adjust appeared in a search summary without a clear source page; treated as unverified.

## 5. Notifications and re-engagement without spam (web push, email)

### Takeaway
On iPhone, web push only works after the user adds the PWA to the Home Screen, so push cannot be SkillVerse's main re-engagement channel; email is the dependable one. What worked for Duolingo was a small number of personal, well-timed reminders tied to the user's own progress.

### Cited Findings
- iOS/iPadOS support web push from 16.4, but only for web apps added to the Home Screen, and the permission prompt can only appear after a user gesture inside that installed app. — [WebKit](https://webkit.org/?p=13878); [Apple developer docs](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers.md)
- Declarative Web Push shipped in iOS 18.4 (March 2025) for Home Screen web apps; one 2026 source says Chrome, Edge and Firefox did not support it as of October 2026, so a service worker is still needed (search summary only). — [WebKit](https://webkit.org/?p=16535); [Aimtell](https://aimtell.com/blog/state-of-declarative-web-push-2026)
- On iOS 26 and later, every site added to the Home Screen opens as a web app by default, but there is still no automatic install prompt on iOS (search summary only). — [MagicBell](https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide)
- Native app push opt-in medians for comparison: iOS 48.85%, Android 53.3% (Airship, 2025 data; search summary only). — [Airship](https://www.airship.com/mobile-app-push-notification-benchmarks-for-2026/)
- Duolingo: reminders are sent 23.5 hours after the user's last session; the personal "Hi, it's Duo" copy lifted DAU by 5%; a red dot on the app icon gave +6% DAU. — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- Duolingo: streak forgiveness ("Weekend Amulet") raised D7 retention by 2.1% and D14 by 4%; growth-mindset coaching copy raised D14 retention by 7.2%. — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- Pinterest: generic educational emails did not improve activation and the app-promotion email drew more unsubscribes than downloads. — [Reforge](https://www.reforge.com/blog/casey-winters-pinterest-retention-seo)
- BeReal's whole product was a single daily notification; it drove a spike and then a sharp decline in daily actives (search summary only). — [First 1000](https://read.first1000.co/p/bereal)

### Inferences
- Channel order for a PWA: email first (available for every signed-in user since login is Google or email), web push on Android Chrome second, iOS push only for the minority who install.
- Ask for push permission and Home Screen install after a value moment (for example right after a first verified milestone: "want to know when someone verifies your next one?"), never on first load. This is standard reasoning; I found no sourced lift figure.
- Triggers should be about the user's own activity: someone verified your video, someone saved or replied to your tip, your next milestone is waiting. Following Duolingo, time reminders relative to the user's last session rather than a fixed broadcast hour.
- A weekly digest should contain content from the skills the user picked, following the Pinterest finding that relevance beats product education.
- Forgiving mechanics (Duolingo's amulet) suggest avoiding punishing streaks in a hobby app that is meant to be fun.

### Gaps
- No benchmark found for web push opt-in on mobile web or installed PWAs; a figure that desktop users accept only about 6% of PWA notification prompts (attributed to Web Almanac 2025) appeared in a search summary without a verifiable link.
- No data found on PWA install (add to Home Screen) rates, on email digest performance for community apps, or on Zalo notification channels (ZNS/OA), which are probably relevant in Vietnam and were not researched.

## 6. Metrics a tiny team should track

### Takeaway
Pick one activation event that reflects delivered value and one north-star count of value-creating actions, then follow weekly cohorts. Sourced guidance on this was thin; most of this section is inference.

### Cited Findings
- Amplitude's North Star guidance: the metric should represent what customers value; ARR, DAU and registered users are lagging or weak candidates; the metric should come with a small set of input metrics (search summary only). — [Amplitude](https://www.amplitude.com/blog/good-bad-north-star-metric)
- Activation rate medians: 25% overall, 30% SaaS, with "good" at the 60th percentile and "great" at the 80th (2022 survey; search summary only). — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/what-is-a-good-activation-rate)
- Lenny's Newsletter has a companion guide on how to determine an activation metric (listed in results, not read). — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-to-determine-your-activation)
- Duolingo's growth team measured experiments primarily on DAU and D1/D7/D14 retention and shipped on roughly a 1% threshold, but advises that small apps cannot run such tests. — [First Round Review](https://review.firstround.com/the-tenets-of-a-b-testing-from-duolingos-master-growth-hacker/)
- "A high viral coefficient means nothing if users churn immediately" (search summary only). — [Amplitude](https://www.amplitude.com/blog/going-viral-is-overrated)

### Inferences
- Candidate activation event: a new visitor picks a skill and ticks (or submits for verification) their first milestone within the first session or first 24 hours. Validate it by checking whether activated users retain better at week 1 and week 4 than non-activated ones, and adjust the definition if they do not.
- Candidate north star: weekly count of milestones completed (ticked or verified), or weekly users who completed at least one milestone. It reflects user value better than signups or DAU.
- Input metrics worth a simple dashboard: visitor-to-first-milestone rate (works for guests once the wall is removed), guest-to-account conversion, sign-in start versus completion by method, W1 and W4 retention by signup week and by skill, share of active users who contribute a tip or verification video (supply side), tips and verifications per skill page (density), shares per achiever and signups per share (K), and Home Screen installs and push opt-ins.
- Measuring density per skill tells the team whether the atomic network exists anywhere yet; a platform-wide average would hide it.

### Gaps
- No published north-star or activation definitions found for Duolingo, Strava or comparable community/learning apps in this research.
- No source found on minimum viable analytics for teams of this size; recommendations above are inference.
