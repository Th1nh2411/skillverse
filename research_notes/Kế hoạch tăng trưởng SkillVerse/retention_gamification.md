# Retention, social loops and gamification mechanics in hobby / learning / progress-tracking apps (as of Dec 2026)

Reading notes on evidence quality:
- **[P-read]** = primary source that I opened and read. **[P-snip]** = primary source seen only through a search-result summary (not opened; verify before quoting in anything external). **[S]** = secondary / press / blog. **[Anecdotal]** = opinion or unsourced claim.
- Almost all company-published numbers are either A/B lifts (causal, but small) or correlations between a behaviour and retention (large, but confounded by self-selection). I label which is which.
- Product context assumed: SkillVerse = Vietnamese mobile-first PWA, 5 named milestones per skill, self-tick or community video verification, tips, saves; owner wants fun, low-friction, social, not strict.

## 1. Which specific mechanics drove retention at Duolingo, Strava, Letterboxd, Goodreads, BeReal, Habitica, Finch, Untappd, Chess.com, Khan Academy, Skillshare? What published metrics exist?

### Takeaway
The best-documented case is Duolingo: it made retention of *current* users (not acquisition or new-user retention) its north star and won with three compounding mechanics: leagues, protected push notifications and a forgiving streak. Each individual A/B win was small (0.4% to 14%), and the 4.5x DAU growth came from stacking many of them over four years. For Strava, Letterboxd and Chess.com the public evidence is scale and correlation rather than feature-level experiments; for Habitica, Finch, Untappd, Khan Academy and Skillshare I found no reliable published retention metrics.

### Cited Findings

**Duolingo: strategy and overall results**
- By mid-2018 DAU growth had slowed to single-digit % year over year. Over the next four years DAU grew 4.5x, CURR (current user retention rate) rose 21%, daily churn of the best users fell by over 40%, and the share of DAU with a 7+ day streak rose almost 3x to more than half of DAU. [P-read, written 2023 by ex-CPO Jorge Mazal] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- CURR = chance a user who was active today and at least once in the prior 6 days returns. In Duolingo's growth model (each lever moved 2% per quarter for three years), CURR had about 5x the DAU impact of the second-best lever, so the team deprioritised new-user retention in favour of keeping existing users. [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- Scale as of Q3 2026: 64.9M DAU (up 29% YoY from 50.5M), 13.1M paid subscribers. [P-snip, shareholder letter 3 Nov 2026] — [Duolingo Q3 FY26 shareholder letter, SEC](https://www.sec.gov/Archives/edgar/data/0001562088/000162828026069474/q3fy26duolingo9-30x26share.htm)

**Duolingo: leagues / leaderboards**
- Launching leagues (weekly cohorts, auto opt-in, progress earned only by doing lessons) raised overall learning time by 17% and tripled the number of highly engaged learners (1+ hour a day, 5 days a week); D1 and D7 retention improved with statistical significance. It was the retention team's first breakthrough. [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- The idea was copied from Zynga's FarmVille 2; the earlier friends-only leaderboard was replaced by one against strangers of similar engagement. [P-snip] — [Lenny's Newsletter, leaderboards section](https://www.lennysnewsletter.com/i/104096876/leaderboards-vector)

**Duolingo: failed gamification (useful counter-examples)**
- A "moves counter" copied from Gardenscapes (limited mistakes per lesson) took a couple of months and was completely neutral on retention and DAU; the mechanic added strategy in the source game but nothing in a lesson. [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- A referral programme rewarding a free month of the paid tier increased new users by only 3%; the best users already had the paid tier so the reward meant nothing to them. [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)

**Duolingo: streaks**
- Users who reach a 10-day streak drop off far less, which Duolingo itself flags as partly correlation and selection bias. The first big causal win was the streak-saver notification (late-evening alert before a streak is lost); later calendar views, animations, streak-freeze changes and streak rewards each improved retention (no figures published). [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- Allowing two equipped Streak Freezes instead of one raised daily active learners by 0.38% (relative). A new streak animation raised the chance that a brand-new learner was still active 7 days later by 1.7%. Learners who reach a 7-day streak are 3.6x more likely to complete their course (correlation). Over 6 million learners had a 7+ day streak. [P-read, Jan 2022] — [Duolingo blog](https://blog.duolingo.com/how-duolingo-streak-builds-habit)
- Separating the streak from the daily XP goal (one lesson of any size keeps the streak) gave +3.3% D14 retention, +1% daily active learners and +10.5% in the share of daily learners with a streak. A "streak wager" gave significant D1/D7/D14 gains, largest at D7 (+14%). Learners at a 7-day streak are 2.4x more likely to return the next day (correlation). [P-snip] — [Duolingo blog: improving the streak](https://blog.duolingo.com/improving-the-streak); [Making Duolingo](https://making.duolingo.com/how-streaks-keep-duolingo-learners-committed-to-their-language-goals)
- Changing a button label from "continue" to "commit to my goal" increased retention (commitment framing). [P-snip] — [Lenny's Newsletter](https://www.lennysnewsletter.com/i/143086355/3-copy-first-then-innovate)
- Duolingo's retention PM calls streaks its single most impactful feature. [S, podcast 2024] — [Lenny's Podcast](https://www.lennysnewsletter.com/p/behind-the-product-duolingo-streaks)

**Duolingo: notifications and widgets**
- Rule: "protect the channel". Teams could freely test timing, copy, templates and localisation, but raising notification volume needed CEO approval, because users who opt out never come back (Groupon's email channel is the cautionary case). Dozens of small wins via A/B tests and a bandit algorithm added up to substantial DAU gains year after year. [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- Home-screen widget users retain better, which Duolingo says holds after controlling for widget adopters being more committed; half of learners who installed the widget have a streak of 6+ months (descriptive). [P-snip] — [Duolingo blog](https://blog.duolingo.com/widget-feature)

**Duolingo: social**
- 57% of users have at least one friend. Learners with at least one Friend Streak are 22% more likely to complete their daily lesson, rising with more Friend Streaks (correlation). Friend Streak is capped at 5 friends, justified by retention analysis per slot. The main funnel obstacle was sending the first invite, so that step got the optimisation effort. [P-read, Sep 2024] — [Duolingo blog](https://blog.duolingo.com/product-lessons-friend-streak/)

**Strava**
- Year in Sport 2025 (Sep 2024 to Aug 2025): 180M+ users; 14B+ kudos given, up 20% YoY; new clubs roughly quadrupled to 1M total, hiking clubs up 5.8x and running clubs 3.5x; club events up about 1.5x; 7.6M course records set. Users with a year-long streak were 4x more likely to log 3+ sport types than users with a streak under a month (correlation). [S, press coverage of Strava's report] — [BikeRadar](https://www.bikeradar.com/news/strava-year-in-sport-2025); [Endurance Sportswire](https://www.endurancesportswire.com/strava-releases-12th-annual-year-in-sport-trend-report-revealing-that-doomscrolling-is-out-movement-is-in/)
- Strava finding reported in press: users who gave kudos, rode with others or joined a club in their first weeks were more than twice as likely to still be active six months later (correlation; bundles three behaviours). [S, undated, older] — [Bicycling](https://www.bicycling.co.za/training/social-secret-maintaining-fitness-habit/?amp=1)
- A study of Strava runners found those who received more kudos ran more, and many changed behaviour toward "kudos-worthy" activities; sample is biased toward active users. [S, underlying paper not identified] — [Running Magazine](https://runningmagazine.ca/?p=91520)
- Baseline to beat: fitness apps average about 31% 90-day and 19% annual retention. [S, 2021 benchmark] — [Alchemer](https://www.alchemer.com/resources/blog/tough-love-tuesday-stravas-missed-opportunity-to-drive-mobile-app-retention-and-gain-actionable-product-feedback/)

**Letterboxd (logging + lists + reviews, no streaks/XP)**
- About 17M members at end of 2024, 30M+ by mid-2025 (10M added in 2025), 35M+ by Dec 2026 when the New York Times was reported to be acquiring it for $330M. In 2024 members wrote 96.4M reviews and logged 701M films. Growth took off in the pandemic and did not fade after. [S; member counts differ slightly between sources] — [TechCrunch, 7 Dec 2026](https://techcrunch.com/2026/12/07/the-new-york-times-is-acquiring-letterboxd-for-330m/); [Yahoo/IndieWire](https://au.lifestyle.yahoo.com/letterboxd-indie-cinema-secret-weapon-171115178.html); [TheWrap](https://www.thewrap.com/letterboxd-social-media-platform-film-fans)
- Year in Review needs at least 10 diary entries in the year. [P-snip] — [Letterboxd about/help](https://letterboxd.com/about/)

**Chess.com**
- Q2 2026: 10.2M average DAU (up 25.7% YoY), 267M+ members. Q1 2026: launched a Streaks feature and a streak widget; about 90% next-day return rate for users who start a session from a widget (self-selected group). [P-snip] — [Chess.com Q2 2026 report](https://www.chess.com/board-reports/2026-q2); [Chess.com Q1 2026 report](https://www.chess.com/board-reports/2026-q1)

**BeReal (cautionary)**
- Downloads collapsed after the 2022 peak while DAU declined more slowly (about 20M daily per one analysis); BeReal claimed 25M DAU in Sept 2023 against Similarweb's lower estimates. Commonly cited causes: daily content is repetitive compared with curated feeds, and value depends on many friends participating. [S; figures conflict] — [TechCrunch 2023](https://techcrunch.com/2023/09/29/bereal-pushes-back-at-report-that-its-losing-steam-says-it-now-has-25m-daily-users); [Contrary Research](https://research.contrary.com/report/why-consumer-social-stopped-working)

**Goodreads**
- Annual Reading Challenge pages show millions of participants (one page: 7.5M participants, 281M books pledged); no completion rate published there. [P-snip] — [Goodreads challenge page](https://www.goodreads.com/user_challenges/67946910)
- An academic analysis of the challenge exists (Jafari et al. 2020) covering pledge sizes and success rates; I did not retrieve its figures. — [arXiv 2012.03932](https://ar5iv.labs.arxiv.org/html/2012.03932)

**Habitica**
- A 2024 JMIR Serious Games paper states that a recent study found Habitica's point system "actively harmful" (underlying study not located). [P-snip] — [JMIR Serious Games 2024](https://games.jmir.org/2024/1/e43078/PDF)

### Inferences
- The transferable Duolingo lesson is the metric choice: optimise the return rate of people already active this week. For SkillVerse the equivalent is "users who ticked/posted last week and came back this week".
- Duolingo's wins are small percentages on a base of tens of millions. A tiny app cannot detect a 0.4% or 1.7% lift, so SkillVerse should copy the *direction* of proven mechanics rather than try to A/B test them.
- Mechanics copied from another product only worked when the underlying behaviour matched (leagues yes, moves counter no). A daily streak fits a daily-lesson product; hobby practice (knitting, fire-making) is naturally a few times a week, so a weekly rhythm is the closer match.
- Letterboxd and Strava show that a log plus light social reactions plus a yearly recap can carry a hobby community without points or levels. That is close to SkillVerse's milestones + tips + saves.
- BeReal shows the risk of a product whose value needs your friends to be present every day; SkillVerse content (tips, milestone videos) should be worth opening with zero friends.

### Gaps
- No reliable retention or DAU/MAU figures found for Finch, Habitica, Untappd, Khan Academy or Skillshare (searches returned only store listings or unsourced blogs).
- No published experiment result found for Duolingo Friends Quests, and no Duolingo DAU/MAU ratio for 2026 in what I retrieved.
- A widely repeated "Streak Freeze cut churn of at-risk users by 21%" appears only in a portfolio case study, not a Duolingo source; treat as unverified. — [portfolio page](https://jiwonvyoo.github.io/portfolio/case/duolingo/duo.html)
- No source isolates the effect of Letterboxd's Year in Review or Strava challenges on retention.
- Nothing found on TikTok-style tip video retention specific to hobby apps.

## 2. What does research say about streaks, badges, leaderboards, XP: when do they help, when do they backfire, and which mitigations work?

### Takeaway
Gamification has a small-to-moderate positive average effect, but the downside cases are consistent: a broken streak lowers engagement more than an intact one raises it, reward-heavy designs can erode intrinsic motivation, and absolute leaderboards discourage the bottom. The mitigations with evidence are forgiveness (freezes, repair, slack), small relative cohorts instead of global rankings, and mixing collaboration with competition.

### Cited Findings

**Overall effect**
- Meta-analysis of gamified learning (Sailer & Homner 2020, Educational Psychology Review): small significant positive effects on cognitive (g = .49, k = 19, N = 1,686), motivational (g = .36, k = 16, N = 2,246) and behavioural outcomes; game fiction and combining competition with collaboration were particularly effective for behavioural outcomes. [P-snip] — [Springer](https://link.springer.com/article/10.1007/s10648-019-09498-w)

**Streaks**
- Silverman & Barasch, Journal of Consumer Research 2023, seven studies: an intact streak shown in a log raises later engagement relative to a broken one; the damage of a break is larger when the user blames themselves and smaller when they can repair the streak. In one study about 66% continued the activity with an intact streak versus about 58% after a broken one. The author advises apps not to draw attention to broken streaks. [S summaries of the paper, 2023] — [CU Boulder](https://www.colorado.edu/business/faculty-research/2023/04/19/or-track-how-broken-streaks-affect-consumer-decisions); [Psychology Today](https://www.psychologytoday.com/us/blog/ulterior-motives/202306/how-broken-streaks-sap-motivation)
- Streaks can become the goal in place of the activity, and users who break one are more likely to quit the platform entirely. [S, commentary citing the JCR paper] — [The Decision Lab](https://thedecisionlab.com/insights/consumer-insights/streak-creep-the-perils-of-too-much-gamification)
- Natural experiment: when GitHub removed its public streak counter, long streaks became less common and some developers abandoned 100-day goals, showing the counter itself was driving the behaviour. [P-snip, 2020] — [arXiv 2006.02371](https://arxiv.org/abs/2006.02371)
- Duolingo cites UPenn/UCLA research that offering "slack" is more motivating than rigid rules, and its own data shows more freezes raise activity (+0.38% DAU for two freezes). [P-read, 2022] — [Duolingo blog](https://blog.duolingo.com/how-duolingo-streak-builds-habit)
- Survey of Indian Gen Z fitness-app users: after missing a streak or goal, 44.4% felt mild disappointment. [S, small survey, weak] — [Medium](https://medium.com/@ranagha2445/gamification-in-fitness-apps-effects-on-gen-z-behaviour-b34c48c9bbad)

**Badges, coins, rewards (overjustification)**
- Hanus & Fox 2015 (Computers & Education): 71 students over a semester; the section with badges, a leaderboard and coins ended with lower intrinsic motivation, satisfaction and empowerment, and lower final exam scores, mediated by intrinsic motivation. Single course, small sample. [S summaries, 2015] — [PMC review citing it](https://pmc.ncbi.nlm.nih.gov/articles/PMC8916940); [dblp record](https://dblp.org/rec/journals/ce/HanusF15)
- Qualitative study of Duolingo users (15 interviews plus forum analysis, 2022): "gamification misuse", where learners chase streaks, XP and league rank in ways that displace actual learning. [P-snip] — [arXiv 2203.16175](https://arxiv.org/pdf/2203.16175.pdf)
- A 2026 Frontiers study notes gamification can raise anxiety, task demands and stress, and that male learners rated competition as more relevant. [P-snip] — [Frontiers in Computer Science 2026](https://www.frontiersin.org/articles/10.3389/fcomp.2026.1694621/full)

**Leaderboards**
- Evidence on rank position is mixed: users generally prefer high ranks; low rank demotivates many, but extroverted and agreeable people show no significant drop. Effects change with repeated exposure. [P-snip] — [Internet Research (Emerald)](https://www.emerald.com/insight/content/doi/10.1108/intr-12-2021-0897/full/html)
- Relative leaderboards (showing only nearby competitors) produced higher engagement and performance than absolute ones, which risk discouraging lower-ranked students. [P-snip] — [HKU study](https://hub.hku.hk/bitstream/10722/368255/1/content.pdf)
- Duolingo's leagues are the applied version: small weekly cohorts, promotion/demotion, +17% learning time. [P-read] — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)

**Cheating**
- Duolingo leagues are the main target of XP farming (repeating easy exercises, boost stacking, bots); Duolingo says it takes steps against exploitation. [S, 2023] — [Kotaku](https://kotaku.com/duolingo-app-cheats-hacks-leagues-xp-why-duohacker-1850506482)
- Strava relies on community flagging and periodic cleanups; it removed about 4.45M activities from leaderboards in one sweep (vehicle and e-bike rides logged as workouts), and people have paid "Strava mules" to record activities for them. [S] — [Cycling Weekly](https://www.cyclingweekly.com/news/strava-wipes-4-45-million-activities-in-hunt-against-cheats); [ITV 2024](https://www.itv.com/news/2024-09-09/strava-users-are-paying-mules-to-fake-their-workouts-and-impress-followers)

### Inferences
- Cheating clusters where there is a competitive ranking with status at stake (leagues, segment crowns). A self-tick with no rank attached gives little reason to lie, so SkillVerse's honour-system ticks are low risk as long as rankings and scarce rewards attach only to video-verified milestones.
- If SkillVerse adds a streak, the evidence favours a forgiving weekly one ("practised this week"), with automatic slack and no prominent "you lost it" screen; the loss moment is where churn is created.
- SkillVerse's five named milestones already function as badges tied to real competence, which is the form least exposed to the overjustification problem (the reward is the skill evidence itself). Adding a separate XP/coin economy on top carries the Hanus & Fox risk and Duolingo's "neutral result" risk for little gain.
- If a ranking is ever added, make it small, relative and per-skill (e.g. "people who started knots the same month"), not a global board.

### Gaps
- I did not open the Silverman & Barasch, Hanus & Fox or Sailer & Homner papers themselves; figures above come from abstracts and summaries.
- No direct study found that measures "streak anxiety" as a clinical or survey outcome at scale.
- The claim that streak repair *reduces* motivation to maintain streaks (Decision Lab) conflicts in emphasis with the JCR summary that repair attenuates the damage of a break; I could not resolve this without the full paper.
- No quantified evidence found on personal-best framing versus social ranking.

## 3. Which social loops create return visits, and what do "magic number" findings say?

### Takeaway
Lightweight reactions, a friend or club connection in the first weeks and shared goals all correlate strongly with long-term retention (roughly 2x at Strava, +22% daily completion at Duolingo), but these are correlations. "Magic numbers" are useful as an onboarding target, not as a law; the exact threshold is arbitrary.

### Cited Findings
- Strava: early kudos-giving, activity with others or club joining is associated with more than 2x six-month retention. [S, correlation] — [Bicycling](https://www.bicycling.co.za/training/social-secret-maintaining-fitness-habit/?amp=1)
- Strava: 14B+ kudos a year and clubs quadrupling in 2025 show the reaction and club loops are where usage is growing. [S] — [BikeRadar](https://www.bikeradar.com/news/strava-year-in-sport-2025)
- Duolingo: at least one Friend Streak is associated with 22% higher daily lesson completion; cap of 5; the first invite is the bottleneck step. 57% of users have a friend. [P-read, 2024] — [Duolingo blog](https://blog.duolingo.com/product-lessons-friend-streak/)
- Facebook's "7 friends in 10 days" and Twitter's "follow 30 people" are the classic activation thresholds. [S; no primary Twitter source found] — [Mode](https://mode.com/blog/facebook-aha-moment-simpler-than-you-think/); [UX Collective](https://uxdesign.cc/magic-numbers-a-useful-illusion-391baa8751d3)
- Critique: a magic number is a correlation chosen for memorability; a nearby threshold (e.g. 10 friends in 12 days) would have worked as well, and pushing users to the number only helps if tested causally. [S] — [Mixpanel](https://mixpanel.com/blog/magic-numbers-are-an-illusion/)
- Team/accountability trials in physical activity: a team-based incentive raised the share of days meeting step goals to 35% versus 18% for control over 13 weeks. [S summary of Patel et al. 2016, J Gen Intern Med] — [ScienceDaily](https://www.sciencedaily.com/releases/2016/03/160315120936.htm)
- The STEP UP trial (reported as JAMA Internal Medicine, n = 602) compared support, collaboration and competition arms of a gamified step programme. [S only; details unverified] — [FitCraft summary](https://getfitcraft.com/science/social-accountability-exercise)
- Programmes relying on social-network support tend to see disengagement over time; a pilot of gamified teams did not produce lasting activity gains. [P-snip] — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC9669192)
- Combining competition with collaboration beats either alone for behavioural outcomes in the gamification meta-analysis. [P-snip] — [Sailer & Homner 2020](https://link.springer.com/article/10.1007/s10648-019-09498-w)

### Inferences
- The cheapest high-value social loop is a one-tap reaction on a milestone or tip that generates a notification to the author: it gives the giver something to do with no content to create and gives the receiver a reason to return. Strava's kudos volume is the proof of appetite.
- SkillVerse's video verification is itself a social loop (someone must watch and confirm). Framing it as "cheer + confirm" rather than as judging keeps it on the fun side and makes verification requests a return trigger for both parties.
- A practical activation target for SkillVerse onboarding: follow a few people or join one skill group, and receive one reaction, within the first week. Treat the number as a hypothesis to check against its own cohorts.
- Small capped groups (Duolingo caps at 5) fit a tiny community better than open follower graphs, since a new user in an empty network sees nothing.

### Gaps
- No primary Strava source for the 2x figure; no Strava follow-count threshold published.
- No evidence found on comment threads versus reactions as retention drivers.
- No hobby-app-specific magic number exists in public sources.

## 4. What content formats work for skill tips, and what is known about self-reported versus verified progress?

### Takeaway
Short video improves engagement and satisfaction but has not been shown to improve retention of what is learned; widely quoted microlearning percentages are vendor claims. Direct research comparing honour-system and verified progress in consumer apps was not found; the available evidence is that dishonesty concentrates around competitive rankings and that large platforms police it with community flagging rather than up-front verification.

### Cited Findings
- Randomised comparison (68 students, 2026): four 1-minute videos versus one 8-minute video gave higher engagement and satisfaction, with no significant difference in retention of content. [P-snip] — [INTED2026](https://library.iated.org/view/MCKEOWN2026DES)
- A 2025 study compared AI-generated short reels with long lecture videos (62 students) on learning, engagement and trust; outcome figures not retrieved. [P-snip] — [arXiv 2509.05962](https://arxiv.org/html/2509.05962v1)
- Popular claims that microlearning lifts retention 25 to 60% and reaches 80% completion versus 20% for long modules come from vendor roundups without traceable studies. [Anecdotal] — [Engageli](https://www.engageli.com/blog/20-microlearning-statistics-in-2025); [eLearning Industry](https://elearningindustry.com/microlearning-statistics-facts-and-trends)
- Strava's integrity model is community flagging plus bulk cleanups after the fact (millions of activities removed), i.e. trust first, correct later. [S] — [Cycling Weekly](https://www.cyclingweekly.com/news/strava-wipes-4-45-million-activities-in-hunt-against-cheats)
- Self-entered inputs get gamed when they feed a competitive result (e.g. self-reported rider weight inflating power-to-weight in virtual cycling). [Anecdotal] — [The Hustle](https://thehustle.co/originals/one-mans-quest-to-end-cheating-in-virtual-cycling)
- Letterboxd, Goodreads and Untappd-style logging runs entirely on self-report at tens of millions of members. [S, scale only] — [TechCrunch](https://techcrunch.com/2026/12/07/the-new-york-times-is-acquiring-letterboxd-for-330m/)

### Inferences
- For physical skills, short clips are best treated as the hook and the proof (milestone video), with a step card or checklist beside them for the actual doing; the research does not support video alone as better for learning.
- SkillVerse's two-tier model (self-tick is private-ish and free; "verified" is a visibly different, earned state) matches how large platforms handle trust: do not block the honour system, just make sure anything comparative or prestigious rests on the verified tier.
- Milestone verification videos double as the tip-content supply (before/after and "how I got it" clips), so one creation act feeds both progress and feed.

### Gaps
- No controlled study found on honour-system versus verified progress and its effect on retention or honesty in consumer hobby apps.
- No evidence found comparing step cards, checklists and before/after formats for motor-skill learning.
- No Skillshare or Khan Academy completion data retrieved.

## 5. Which mechanics are cheap to build for a tiny team?

### Takeaway
No source ranks mechanics by build cost, so this section is mainly inference from the evidence above: the mechanics with the best evidence-to-effort ratio are reactions with notifications, a forgiving weekly streak, a "streak-saver" style reminder, celebratory milestone moments, small capped groups and a periodic recap. Leagues, XP economies and referral rewards are costlier and carry documented failure cases.

### Cited Findings
- Duolingo's streak-saver notification was its first big streak win, and copy/timing changes to notifications delivered gains year after year without adding volume. — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- A button copy change ("commit to my goal") increased retention. — [Lenny's Newsletter](https://www.lennysnewsletter.com/i/143086355/3-copy-first-then-innovate)
- A celebration animation alone lifted new-learner D7 activity by 1.7%. — [Duolingo blog](https://blog.duolingo.com/how-duolingo-streak-builds-habit)
- Loosening the streak rule (any single lesson counts) lifted D14 retention 3.3%. — [Duolingo blog](https://blog.duolingo.com/improving-the-streak)
- Duolingo prototyped Friend Streak with local-only fake data to test appeal before building a backend, and found the first invite was the step worth optimising. — [Duolingo blog](https://blog.duolingo.com/product-lessons-friend-streak/)
- Two months of work on a borrowed game mechanic produced zero effect; a referral reward produced +3% new users. — [Lenny's Newsletter](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth)
- Letterboxd's recap needs only 10 logged entries of existing data. — [Letterboxd](https://letterboxd.com/about/)
- Widgets correlate with strong return rates at Duolingo and Chess.com (about 90% next-day return for widget-started sessions at Chess.com, self-selected). — [Duolingo blog](https://blog.duolingo.com/widget-feature); [Chess.com Q1 2026](https://www.chess.com/board-reports/2026-q1)

### Inferences
Rough ordering for SkillVerse by evidence versus effort (my judgement, not a sourced ranking):

| Mechanic | Effort | Evidence | Note for SkillVerse |
|---|---|---|---|
| One-tap reaction on milestones/tips + notification to author | Low | Strava kudos scale; 2x retention correlation | Likely the best first social loop |
| Milestone celebration moment + shareable card | Low | +1.7% D7 from an animation at Duolingo | Five milestones give five natural moments |
| Forgiving weekly streak ("practised this week"), auto-slack, no loss screen | Low-medium | Streak evidence strong; break damage documented | Weekly cadence suits hobbies |
| Reminder before the week lapses; commitment-style copy | Low | Streak-saver was Duolingo's first big streak win | Web push in a PWA is limited on iOS (must be installed to home screen); few, well-timed messages |
| Small capped skill groups / buddy pairs (2 to 5) | Medium | Friend Streak +22% correlation; cap of 5 | Solves the empty-network problem |
| "Cheer + confirm" verification requests | Already built | Turns existing feature into a return trigger | Keep verified visibly distinct from self-tick |
| Monthly or yearly recap from existing data | Low-medium | Letterboxd / Strava recaps; no causal data | Also an acquisition/share surface |
| Weekly per-skill relative cohort board | Medium-high | +17% learning time at Duolingo; cheating and demotivation risks | Defer; verified-only if ever built |
| XP / coins / shop economy | High | Neutral or negative cases documented | Avoid |
| Referral rewards | Medium | +3% at Duolingo | Low priority |
| Native home-screen widget | Not available to a PWA | Good correlation | Revisit only if a native shell is built |

- Because the user base is small, measure with cohort retention curves (week-1 to week-4 return of users who did X versus did not) rather than A/B tests.

### Gaps
- No source quantifies engineering cost of these mechanics; the effort column is my estimate.
- No evidence specific to PWAs or to the Vietnamese market was found in this pass; web-push reach on iOS and local notification norms (e.g. Zalo-based reminders) need separate research.
- Whether a weekly streak retains as well as a daily one has no published comparison that I found.
