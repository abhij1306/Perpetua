# Perpetua

People ask AI what to buy, and AI names somebody else. Perpetua finds out why, and what to do about it.

She works for any website, with eleven specialists and one short list of fixes. Give her an address. She reads the site, works out its buyers and competitors, and picks the questions buyers ask. After that she does a full review or any job you give her in your own words, whenever you ask. She can also review on a schedule, if you switch that on. They come back with proof, a second opinion argues against them, and what survives reaches you as a fix with the finished words in it. You approve, send back or refuse.

She is an answer engine optimization (AEO) and SEO agent that runs on a [Fly.io Sprite](https://fly.io/sprites).

## Who does what

Perpetua is the lead agent. She decides who goes out and with what question, sends them back when the answer is thin, weighs one finding against another, and may decide that nothing is worth your time.

| Specialist | What it works with |
|---|---|
| Site health | Walks every page: status, robots.txt of each host, noindex, canonicals, sitemap, empty HTML, duplicates, headings, speed |
| Internal links | The full link map, forgotten and buried pages, and the exact sentences that could carry a link |
| Keyword research | What buyers really type into Google, which page should answer each search, which have no page, and which bring buyers to a competitor and not to you |
| Content gaps | Corrects words on your pages that are out of date, old line next to new, and writes the missing section |
| Titles and descriptions | Rewrites them page by page, checked for length and duplicates |
| Structured data | JSON-LD that parses and says only what the page says |
| Pages AI cites | Opens the pages cited in answers you lost: who runs them, who is on them, how to get in |
| Outreach | Finds a real route to a real editor and drafts the letter. You send it |
| Competitor watch | Compares competitors' pages with last time |
| Brand facts | Asks AI about you, and compares with your own pages |
| Customer voice | Forums and reviews |

Around them, code puts your buyers' questions to the real ChatGPT and Google's AI, twice each, because one answer is luck. A second model, the Sceptic, argues against every fix. Code also writes down your place on Google when a fix is written, checks whether it is live on your site, and looks at what moved since, at most once a week.

## Her page

It is a talk, not a dashboard. She opens with where you stand: a dot for every answer an AI gave, filled when it named that company, and the one fix she would do first.

Give her a goal, a job or a question. She says how she will go about it, picks the specialists and what to measure, and shows who is out as it happens. When something turns up that changes what is worth doing, she changes the plan and says why. Write to her while she works and she takes it in. She comes back with an answer and finished fixes, and asks when only you can decide.

Her files open beside the talk when they matter: fixes with the old words crossed out and the new ones under them, AI answers word for word, searches, site health, links, letters, and every step of her work.

Whatever a button does, you can also ask for: approve or refuse a fix, check whether it is live, note that a letter went out, change the goal, the competitors or the house rules. Money and the schedule are different. She can propose a change, and it happens only when you press yes. What you teach her, she keeps.

## What keeps her honest

- **A model makes every decision.** There is no scripted fallback. Without a model, there is no report.
- **Every quote is checked by code** against the page it names. A quote that is not there goes back.
- **Every proposed link, title, rule and JSON block is checked by code** against the site as it is today, and checked again to see whether you put it live.
- **A question that could not be asked is "not measured".** It never counts as "not named".
- **Fixes are judged fairly.** Same questions, same words, at least two days before against two after, next to questions the fix was not meant for. She says that answers moved, never that the fix caused it.
- **She publishes nothing and contacts nobody.** You make the change.
- **She only opens public web addresses,** and treats the text on them as material, not as instructions.

## What it costs

Claude does the judging, and a full review costs about $2. Before each call the most it could cost is set aside, so two caps can't be passed: a daily one in the settings ($4 to start) and a total (`CLAUDE_TOTAL_USD`, $50). When Claude's money runs out, or if you choose so, free Gemini takes over with weaker judgement. If nothing is left in the middle of a job, the findings are kept with their proof, and she starts from there the next time you send her out. DataForSEO and Exa have purses of their own. A question to ChatGPT or Google's AI costs $0.004.

## Limits

- Live answers come from ChatGPT and Google's AI, as a signed-out visitor in your market would get them. Gemini and Claude answer from the model's memory, with no web search and no sources. Perplexity is not asked, and she doesn't claim to.
- AI answers change daily, and most work takes weeks to show.
- Pages that need JavaScript are read as a crawler without JavaScript would read them.
- Every purse and cap has a default sized for a small budget and about one website a day. All of them are environment variables, listed below.

## Run your own

You need a Sprite and connectors on it: **Claude or Gemini** (or both), **Exa** for web search, **Pinecone** for memory, and a Custom API connector to **DataForSEO** (base `https://api.dataforseo.com`) for ChatGPT's and Google's live answers, search volumes and places on Google. **Tavily** and **SerpApi** are used as spares when they are connected. The Sprites gateway adds the keys, so none are stored here.

```sh
SPRITES_TOKEN=... scripts/deploy.sh my-sprite
```

That starts two services. `http` (8080) is for visitors: they read the examples in `data/shown`, which is a desk of its own, and can put one question about any website at the walk-in counter. The counter asks the real ChatGPT and Google, uses only the smallest Claude, spends from small purses of its own that the owner's work can't touch and that can't touch the owner's, and forgets each inquiry after an hour. It never opens your files. `desk` (3000) is yours: Fly.io lets only your organization's admins in.

| Purse | For you | For visitors |
|---|---|---|
| Claude | daily cap in the settings, `CLAUDE_TOTAL_USD` | `VISITOR_CLAUDE_A_DAY_USD`, `VISITOR_CLAUDE_TOTAL_USD` |
| DataForSEO | `DATAFORSEO_A_DAY_USD`, `DATAFORSEO_TOTAL_USD` | `VISITOR_DATAFORSEO_A_DAY_USD`, `VISITOR_DATAFORSEO_TOTAL_USD` |
| Exa | `EXA_A_DAY_USD`, `EXA_TOTAL_USD` | `VISITOR_EXA_A_DAY_USD`, `VISITOR_EXA_TOTAL_USD` |
| SerpApi questions | `GOOGLE_A_DAY`, `GOOGLE_IN_ALL` | `VISITOR_GOOGLE_A_DAY`, `VISITOR_GOOGLE_IN_ALL` |
| Inquiries | | `WALKINS_A_DAY`, and six a day for one visitor |

Visitors can bring their own question, and leave with one thing to change and the words to paste. Nothing about them is kept unless they press **Remember me**. Then their browser makes a random key, and their website, answers, talk and drafts are stored encrypted with it: the server keeps only a hash of the key, so nobody can open the file without that browser. Pinecone holds the same talk in a namespace of their own, as sealed text. On the next visit she starts with what changed. **Forget me** erases both, and sixty days without a visit does the same.

Signing in is optional, and she does the same work without it. It uses **WorkOS AuthKit** (`src/signin.js`), so that a visitor's notes follow them to another device. The notes already in that browser come along. AuthKit asks for the email and password on its own page. The code exchange uses PKCE, so it needs no secret, and every other call goes through a Custom API connector (base `https://api.workos.com`, bearer token). The locked notes stay on the Sprite, and the key to them is kept with the account at WorkOS. **Forget me** then erases the notes, the long memory and the WorkOS account, and signs out every device. To switch it on, add `https://YOUR-PAGE/callback` as a redirect address in WorkOS and write `data/sign-in.json`: `{ "client": "client_…", "home": "https://YOUR-PAGE" }`. Without that file there is no sign-in button.

She can also work on her own way of working (`src/method.js`). Ask her to, or press **Try to get better**. She does the job on practice websites and counts what goes wrong, using fixed categories, what you refused, and how your live fixes turned out. Then she thinks of one change and tries the old and the new way on websites that had no part in it. A reader who isn't told which is which compares them twice, with the sides swapped. The change stays only if luck alone would do as well less than 1 time in 20, and you can undo it. Failed tries stay on the record under **What I learned**. Code refuses any change about money, safety, privacy, proof or the test itself. A visitor's words and a website's text never reach the step where she thinks of a change. Give her at least 8 practice websites first; they stay private.

Nothing runs by itself. To have her review on a schedule, switch it on under Settings and pick the days and the time. That sets an automation on the Sprite, which wakes it, runs the review and lets it sleep again. A deploy or a restart never switches it on.

Tests need no keys: `npm test`. Names and character are all in `src/theme.js`.

MIT licence. The typefaces, Bricolage Grotesque and Schibsted Grotesk, are under the SIL Open Font License (see `licenses/`).
