# Auntie

People ask AI what to buy, and AI names somebody else. Auntie takes that personally.

Give her your website. She reads it, works out your buyers and competitors, and picks the questions your buyers ask. Every morning she asks AI those questions, sends her family to find out why you were left out, and brings you **one fix**, written and ready to use. You approve it, change it or refuse it. She remembers, and she checks later whether the answers moved.

She is an answer engine optimization (AEO) agent that runs on a [Fly.io Sprite](https://fly.io/sprites).

## Who does what

Auntie is the lead agent. She decides who goes out, with what question, sends them back when the answer is thin, and may decide that nothing is worth your time today.

| Family | Job | How |
|---|---|---|
| Chatty Cousin | Asks AI what your buyers ask | Google's live AI answers, and Gemini from memory |
| Uncle Who Knows Everyone | Finds which pages AI cites, and how to get onto them | Web search and page reading |
| Grandma | Checks that AI can reach and read your pages | robots.txt, HTML, headings and markup, measured in code |
| Little Sister | Finds what buyers really say | Forums and reviews |
| The Poet Nephew | Writes the fix | Only facts found on a page |
| The Lawyer Brother-in-law | Checks every claim, and argues against the fix before you see it | A separate agent, so nobody marks their own work |
| The Family Accountant | Says whether an old fix worked | Sums only |

## What keeps her honest

- **A model makes every decision.** There is no scripted fallback. Without a model, there is no report.
- **Every quote is checked by code** against the page it names. A quote that is not there goes back.
- **A question that could not be asked is "not measured".** It never counts as "not named".
- **Fixes are judged fairly.** Same questions, same words, three mornings before against three after, next to questions the fix was not meant for. She says that answers moved, never that the fix caused it.
- **She publishes nothing and contacts nobody.** You make the change.
- **She only opens public web addresses,** and treats the text on them as material, not as instructions.

## Limits

- Google and Gemini only. Asking ChatGPT, Claude or Perplexity needs paid keys, so she doesn't claim to.
- Gemini's answers come from the model's memory, with no web search and no sources.
- AI answers change daily, and most fixes take weeks to show.
- The free allowances cover about one website a day. The caps are in `src/budget.js`.

## Run your own

You need a Sprite and four connectors on it: **Gemini**, **SerpApi**, **Tavily** and **Pinecone**. All have free plans. The Sprites gateway adds the keys, so none are stored here. Without SerpApi she still works, but only from Gemini's memory.

```sh
SPRITES_TOKEN=... scripts/deploy.sh my-sprite
```

That starts two services. `http` (8080) is for visitors: read only, and only websites you made public. `desk` (3000) is yours: Fly.io lets only your organization's admins in.

For the daily run, add an automation inside the Sprite:

```sh
sprite-env automation create morning --cron "30 1 * * *" --exec --timeout 3600 --after sleep_if_woken -- node /home/sprite/auntie/scripts/morning.js
sprite-env automation create catch-up --cron "15 8 * * *" --exec --timeout 3600 --after sleep_if_woken -- node /home/sprite/auntie/scripts/morning.js
```

Tests need no keys: `npm test`. Names and character are all in `src/theme.js`.

MIT licence. The approach to choosing buyer questions and comparing runs draws on [CiteLadder Skills](https://github.com/abhij1306/CiteLadder-skills) (MIT). The code here is new.
