# Perpetua

People ask AI what to buy, and AI names somebody else. Perpetua finds out why, and what to do about it.

She runs a small private bureau for any website: eleven specialists, one desk, one short list of work. Give her an address. She reads the site, works out its buyers and competitors, and picks the questions buyers ask. After that she does a full review every morning, and any job you give her in your own words. Her people come back with proof, a second opinion argues against them, and what survives lands on your desk as a work order with the finished words in it. You approve, send back or refuse.

She is an answer engine optimization (AEO) and SEO agent that runs on a [Fly.io Sprite](https://fly.io/sprites).

## Who does what

Perpetua is the lead agent. She decides who goes out and with what question, sends them back when the answer is thin, weighs one finding against another, and may decide that nothing is worth your time.

| Informant | Job | What it works with |
|---|---|---|
| The Inspector | Site health | Walks every page: status, robots.txt of each host, noindex, canonicals, sitemap, empty HTML, duplicates, headings, speed |
| The Switchboard | Internal links | The full link map, forgotten and buried pages, and the exact sentences that could carry a link |
| The Canvasser | Keyword research | What buyers really type into Google, which page should answer each search, which have no page, and which bring buyers to a competitor and not to you |
| The Librarian | Content gaps | Grades your pages against buyer questions, and writes the missing section |
| The Sign Painter | Titles and descriptions | Rewrites them page by page, checked for length and duplicates |
| The Registrar | Structured data | JSON-LD that parses and says only what the page says |
| The Press Desk | Pages AI cites | Opens the pages cited in answers you lost: who runs them, who is on them, how to get in |
| The Go-Between | Outreach | Finds a real route to a real editor and drafts the letter. You send it |
| The Neighbour | Competitor watch | Compares competitors' pages with last time |
| The Fact Clerk | Brand facts | Asks AI about you, and compares with your own pages |
| The Eavesdropper | Customer voice | Forums and reviews |

Around them: the Listening Post puts your buyers' questions to the real ChatGPT and Google's AI, twice each, because one answer is luck. The Sceptic argues against every order. The Bookkeeper writes down your place on Google when an order is written, checks whether it is live on your site, and looks every week at what moved since.

## The desk

It opens into a workspace, not a report. In the middle is the wire: what each informant is doing right now, step by step, from the real run. You can write to her while she works. On the right is the case file: orders, site health, links, answers, letters and settings. Change the goal, the team, competitors, questions, market, tone, house rules, pages, daily time and spending cap there, or tell her and she changes them herself.

## What keeps her honest

- **A model makes every decision.** There is no scripted fallback. Without a model, there is no report.
- **Every quote is checked by code** against the page it names. A quote that is not there goes back.
- **Every proposed link, title, rule and JSON block is checked by code** against the site as it is today, and checked again to see whether you put it live.
- **A question that could not be asked is "not measured".** It never counts as "not named".
- **Orders are judged fairly.** Same questions, same words, three mornings before against three after, next to questions the order was not meant for. She says that answers moved, never that the order caused it.
- **She publishes nothing and contacts nobody.** You make the change.
- **She only opens public web addresses,** and treats the text on them as material, not as instructions.

## What it costs

Claude does the judging, and a full review costs about $2. Before each call the most it could cost is set aside, so two caps can't be passed: a daily one in the settings ($4 to start) and a total (`CLAUDE_TOTAL_USD`, $50). When Claude's money runs out, or if you choose so, free Gemini takes over with weaker judgement. If nothing is left in the middle of a job, the findings are kept with their proof, and she starts from there next time. DataForSEO and Exa have purses of their own. A question to ChatGPT or Google's AI costs $0.004.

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

That starts two services. `http` (8080) is for visitors: they read the websites you made public, and can put one question about any website at the walk-in counter. The counter asks the real ChatGPT and Google, uses only the smallest Claude, spends from small purses of its own that the owner's work can't touch and that can't touch the owner's, and forgets each inquiry after an hour. `desk` (3000) is yours: Fly.io lets only your organization's admins in.

| Purse | For you | For visitors |
|---|---|---|
| Claude | daily cap in the settings, `CLAUDE_TOTAL_USD` | `VISITOR_CLAUDE_A_DAY_USD`, `VISITOR_CLAUDE_TOTAL_USD` |
| DataForSEO | `DATAFORSEO_A_DAY_USD`, `DATAFORSEO_TOTAL_USD` | `VISITOR_DATAFORSEO_A_DAY_USD`, `VISITOR_DATAFORSEO_TOTAL_USD` |
| Exa | `EXA_A_DAY_USD`, `EXA_TOTAL_USD` | `VISITOR_EXA_A_DAY_USD`, `VISITOR_EXA_TOTAL_USD` |
| SerpApi questions | `GOOGLE_A_DAY`, `GOOGLE_IN_ALL` | `VISITOR_GOOGLE_A_DAY`, `VISITOR_GOOGLE_IN_ALL` |
| Inquiries | | `WALKINS_A_DAY`, and six a day for one visitor |

For the daily run, add an automation inside the Sprite. The settings page moves its clock:

```sh
sprite-env automation create morning --cron "30 1 * * *" --exec --timeout 3600 --after sleep_if_woken -- node /home/sprite/perpetua/scripts/morning.js
```

Tests need no keys: `npm test`. Names and character are all in `src/theme.js`.

MIT licence.
