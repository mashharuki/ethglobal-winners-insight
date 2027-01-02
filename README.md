# ETHGlobal Winners Insight

[日本語版](README.ja.md) · [Try the data](#try-the-data) · [Context.dev integration](#how-contextdev-powers-the-collection) · [Run locally](#run-the-dashboard-locally) · [API](#query-the-api) · [AWS architecture](#aws-architecture) · [Operations](#aws-operations)

**Which projects win sponsor prizes at ETHGlobal?** Explore 20,142 submissions from 72 hackathons, compare sponsors across events, and follow the links back to the original projects.

[Context.dev](https://context.dev) powers the collection. Its Scrape API retrieves the [ETHGlobal Showcase](https://ethglobal.com/showcase) pages, and its Batch API can fetch project details in bulk. The included [public dataset](data/public/) lets you reproduce the analysis without an API key or an AWS account.

> **Disclosure**<br>
> Context.dev provides API credits for this project through its [Ambassador Program](https://www.context.dev/ambassadors).

[![English dashboard showing submissions and winners by year, top sponsors and recent hackathons](docs/img/dashboard-en.png)](docs/img/dashboard-en.png)

| Hackathons | Submissions | Winning projects | Finalists | Sponsors |
| ---: | ---: | ---: | ---: | ---: |
| 72 | 20,142 | 7,796 | 605 | 254 |

Figures come from the [December 2026 snapshot](apps/frontend/public/dashboard.json). Winners include finalists. A project can win several prizes, so counting prize rows would overstate the number of winning projects. Some events had incomplete results at collection time.

<table>
  <tr>
    <td align="center" width="33%">
      <a href="#how-contextdev-powers-the-collection"><img src="docs/img/irasutoya/team.png" height="112" alt="Developers working together"><br><strong>Collect with Context.dev</strong></a>
    </td>
    <td align="center" width="33%">
      <a href="#run-the-dashboard-locally"><img src="docs/img/irasutoya/analysis.png" height="112" alt="A magnifying glass over charts"><br><strong>Explore the dashboard</strong></a>
    </td>
    <td align="center" width="33%">
      <a href="#try-the-data"><img src="docs/img/irasutoya/award.png" height="112" alt="A winner holding up a trophy"><br><strong>Count winning projects</strong></a>
    </td>
  </tr>
</table>

## Try the data

Use **Node.js 26** and **pnpm 10**. If you use nvm, run `nvm use` after entering the repository.

```bash
git clone https://github.com/mashharuki/ethglobal-winners-insight.git
cd ethglobal-winners-insight
pnpm install --frozen-lockfile
pnpm ingest summary --event lisbon2026 --out data/public
```

The command reads [Lisbon 2026](data/public/lisbon2026/projects.json) locally and prints a Markdown report in Japanese. No database or scraping credits are needed.

**What happened in Lisbon?** Of 173 submissions, 55 won an award, including 10 finalists. Seven projects earned at least two sponsor prizes. Hedera, The Graph and World each awarded prizes to 10 projects. To compare another event, replace `lisbon2026` with a [registered event slug](packages/ingest/src/config/events.ts).

For a quick visual tour, run `pnpm --filter frontend dev` and open the address Vite prints. If the local API is offline, the dashboard home page shows the saved snapshot. Start the [full local stack](#run-the-dashboard-locally) for search, detail pages and chat.

## How Context.dev powers the collection

Showcase lists and project pages answer different questions. The list gives us the full field of submissions, including those without prizes. A winning project's detail page tells us **which sponsor awarded which prize**.

```mermaid
flowchart TD
  source["ETHGlobal Showcase"] -->|Event listings| scrape["Context.dev Scrape"]
  scrape -->|HTML bytes| cards["Project IDs and award badges"]
  cards -->|Selected URLs| details["Context.dev Scrape or Batch"]
  details -->|Markdown| prizes["Sponsors and prizes"]
  cards -->|All submissions| records["Project records"]
  prizes --> records
  records --> db[(PostgreSQL)]
  db --> api["Dashboard API"]
  api --> ui["English / Japanese UI"]
  api --> agent["Strands agent on Bedrock"]
```

### Two formats for two jobs

| Page | Context.dev output | What the importer does |
| --- | --- | --- |
| Event listing | `formats.bytes` | Decode the original HTML, then extract cards, prize badges and pagination links with Cheerio. Rendered HTML can lose the page number and repeat page one. |
| Project detail | `formats.markdown` | Parse the **Winner of** section into sponsor, prize and placement fields. Keep unmatched lines for review. |

For example, [NpmGuard](https://ethglobal.com/showcase/npmguard-wt7wh) appears once in the Lisbon list. Its detail page gives the [prize parser](packages/ingest/src/parse/parseDetail.ts) two awards to attach to project `wt7wh`.

| Sponsor | Prize | Placement |
| --- | --- | --- |
| 0G | Keep Building on 0G | Unspecified |
| World | Identity Check Beta Test -- Continuity | 2nd place |

That gives each sponsor one winning project while the event total counts NpmGuard once.

The [TypeScript adapter](packages/ingest/src/fetch/fetcher.ts) makes the format choice in one place. Here is the relevant call from `ContextDevFetcher.scrape`.

```ts
const list = req.format === "html";
const res = await this.client.web.scrape({
  url: req.url,
  formats: list ? { bytes: true } : { markdown: true },
  maxAgeMs: req.fresh ? 0 : this.maxAgeMs,
  sharedParams: req.mainContentOnly ? { mainContentOnly: true } : {},
  tags: ["ethglobal-winners-insight"],
});
```

- **Recover from repeated pages.** The [list crawler](packages/ingest/src/fetch/listPages.ts) tracks project IDs. If a page unexpectedly yields no new projects, it retries once with `maxAgeMs: 0`. Persistent duplicates leave the event incomplete.
- **Control detail requests.** By default, the [detail fetcher](packages/ingest/src/fetch/details.ts) requests winning projects sequentially, spacing calls by at least 2.2 seconds. Opt into `--detail-mode batch` to submit jobs, poll their status and page through the results. Context.dev controls batch concurrency.
- **Reuse previous work.** The default cache age is three days. Independently, `--resume` reuses saved files from the latest local run for each event. `reparse` runs entirely offline.
- **Check the cost and quality.** Each [event report](data/public/lisbon2026/report.json) records credits consumed, cache hits, failed details and prize parsing coverage. Credits describe that run only. A replay can show zero credits even when the original collection cost credits.

### Collect a small sample

Only live collection requires `CONTEXT_DEV_API_KEY`. Copy [.env.example](.env.example) to `.env` if needed, then set the key there. Keep it out of version control.

```bash
# Limit the trial to one list page and up to three winning project details.
pnpm ingest ingest --event lisbon2026 --max-pages 1 --limit-details 3 --out data/trial --raw raw/trial

# Inspect the trial without making any more API calls.
pnpm ingest summary --event lisbon2026 --out data/trial
```

Inspect `data/trial/lisbon2026/report.json` for credit usage and `data/trial/lisbon2026/projects.json` for the parsed records.

The first `ingest` selects the workspace script. The second selects the collection command. The trial is a partial sample, so its totals will differ from the complete Lisbon snapshot.

<details>
<summary>Refresh an event, resume a collection or reparse saved pages</summary>

These commands write to `raw/` and `data/<event>/` by default. Each run replaces the parsed output for that event. Keep the same `--raw` and `--out` paths when resuming a trial.

```bash
# Collect only listing pages for one event.
pnpm ingest ingest --event lisbon2026 --list-only

# Reuse those pages and request winning project details through Batch.
pnpm ingest ingest --event lisbon2026 --detail-mode batch --resume

# Rebuild parsed records offline. Replace the date with a folder under raw/.
pnpm ingest reparse --event lisbon2026 --date 2026-12-20

# Load the local records into the database configured by DATABASE_URL.
pnpm ingest load --event lisbon2026
```

**Large runs consume credits.** `--all-events` visits every registered event. Adding `--all-projects` requests details for non-winners too. For a full collection, run `pnpm ingest ingest --all-events --all-projects --resume`. An incomplete run exits with code 3. Check the reported events and rerun with `--resume`. Omit `--resume` when refreshing a listing after awards are announced.

</details>

## Run the dashboard locally

Start Docker with Compose support. The following steps use the public snapshot and dictionary-based technology tags. They do not call Context.dev or Bedrock.

```bash
pnpm db:up
export DATABASE_URL=postgres://postgres@127.0.0.1:55433/ethglobal_winners
pnpm ingest load --all-events --out data/public
pnpm analyze --public --all-events --save-db
pnpm api:dev
```

In a second terminal, run `pnpm --filter frontend dev`. Open the URL Vite prints and switch between English and Japanese in the header. Vite proxies `/v1` to `127.0.0.1:3000`. Set `VITE_API_BASE_URL` to use a different API.

| If you want to… | Start here |
| --- | --- |
| Compare sponsor activity | Open **Sponsors**, select a sponsor and inspect its prizes by event. |
| Find examples for a build | Open **Projects** and combine an event, sponsor, technology tag and award status. Follow a project's Showcase link to read the submission. |
| Compare outcomes over time | Open **Trends**. Treat missing award records cautiously, especially for recent events. |
| Compare AI scores with awards | Open **AI Insights** after loading scored projects. The public snapshot alone has no model scores. |

Stop the two development servers with Ctrl+C. `pnpm db:down` stops PostgreSQL and keeps the development volume.

## Query the API

```bash
curl http://127.0.0.1:3000/v1/dashboard/summary
curl http://127.0.0.1:3000/v1/events/lisbon2026/summary
curl 'http://127.0.0.1:3000/v1/projects?eventSlug=lisbon2026&isWinner=true&limit=5'
```

| Route | Returns |
| --- | --- |
| `GET /v1/dashboard/summary` | Aggregate counts. Add `?includeInsights=true` for score comparisons. |
| `GET /v1/events` · `GET /v1/events/{eventSlug}/summary` | Event catalog and sponsor breakdowns |
| `GET /v1/projects` · `GET /v1/projects/{id}` | Filtered results and individual public project records |
| `GET /v1/sponsors` · `GET /v1/sponsors/{id}/summary` | Sponsor rankings, event history and prize names |
| `GET /v1/trends` · `GET /v1/tags` | Annual outcomes and technology tags |
| `POST /v1/chat` | Aggregate answers or optional agent responses |

Project search combines `eventSlug`, `sponsorId`, `tag`, `isWinner`, `isFinalist` and `q` with AND. Use `limit` (1–100) and `offset` for pagination. See the [OpenAPI contract](packages/openapi/openapi.json) and [SQL queries](packages/db/query/api/).

## Optional AI analysis

Use **History** to search questions and answers, resume a thread with charts and sources, or delete a conversation. Reopening history does not invoke Bedrock. Follow-up questions use excerpts from the last two completed exchanges.

- **Signed in** — Conversations sync to DynamoDB when a response finishes, stops or fails. Wait for saving to finish before closing the tab. Sign in on another device with the same Cognito account to resume. Signing out or clearing browser data leaves cloud history intact.
- **Guest** — Chats stay in this browser’s local storage. Delete them on shared devices. Older signed-in chats stored locally move to AWS only after you confirm when continuing them.
- The chat Function URL handles `POST /v1/chat/history` using the sub verified by Cognito GetUser. Save requests are limited to 380 KiB per conversation. Reopen History after a version conflict. Destroying the development stack removes the history table.

The default chat answers predefined statistical questions from PostgreSQL. To ask open-ended questions, restart the API in the terminal where you exported `DATABASE_URL` with AWS credentials that allow Bedrock inference.

```bash
CHAT_BEDROCK=1 pnpm api:dev
```

**Bedrock inference incurs charges.** When inference runs, the model receives the question, recent conversation excerpts and selected records, including relevant announcement excerpts. The [Strands agent](apps/analysis/src/) uses bounded search and aggregation tools. It can compare topics across all matching submissions and link to individual examples.

> Should I build an NFT project for the next hackathon? Compare the last two years.

Charts and tables use database aggregates. Topic searches match words in titles and taglines, so a project can appear in several groups. A keyword match alone cannot establish what a team built or why it won.

<details>
<summary>Score projects and compare them with recorded awards</summary>

Scoring requires locally collected descriptions or implementation notes. Public JSON omits both. The [judging skill](apps/analysis/skills/ethglobal-judge/SKILL.md) adapts criteria from [ethglobal-judge](https://github.com/austintgriffith/ethglobal-judge) for written submissions. Award flags, prize lists and project URLs are excluded from the input fields.

```bash
# Estimate the scope and cost without invoking a model or writing to the DB.
pnpm analyze --all-events --bedrock --judge --score --eligible-only --limit 100 --sample-seed pilot-v1 --dry-run
```

The default inference profile is `jp.amazon.nova-2-lite-v1:0` in `ap-northeast-1`. Review the estimate before removing `--dry-run`. Use `--save-db` to persist results for projects already loaded into PostgreSQL. Scores are experimental and do not represent ETHGlobal judging decisions.

#### Sample winners evenly by sponsor

```bash
pnpm analyze --all-events --bedrock --judge --score --top-sponsors 20 --per-sponsor 10 --dry-run
```

This selects ten distinct eligible winners for each of the top twenty sponsors by winner count. Finalist awards are excluded. The sample prioritizes the original pilot cohort and fills remaining slots with a fixed seed per sponsor. Shared winners are scored once. The product of the two counts cannot exceed 1,000.

Check `newCalls` and `estimatedNewUsd` before replacing `--dry-run` with `--resume --max-cost-usd 0.50` for paid inference. Once scoring completes, use the same dataset and options to add dictionary tags and scores to an AWS deployment that already has the projects. Missing scores stop the import before any writes.

```bash
pnpm aws:seed --top-sponsors 20 --per-sponsor 10 --dry-run
pnpm aws:seed --top-sponsors 20 --per-sponsor 10
```

The comparison requires at least two sponsors with five originality scores each. Shared awards, previous scores and missing ratings can change the displayed counts. Oversampling winners biases the overall win rates by difficulty.

</details>

### Check recent announcements and winner materials

Run these commands against the same PostgreSQL database as chat, after loading events. Set `DATABASE_URL` with write access for ingestion. Refresh reader grants after migrations. The updated AWS import function applies those grants.

```bash
pnpm news:refresh
pnpm materials:scan --event agenticmarkets
pnpm materials:scan --event paris2023 --project n8b96
```

Use the [cron example](packages/ingest/scripts/news.crontab) to refresh the [Ethereum Foundation](https://blog.ethereum.org/en/feed.xml) and [Base](https://www.base.org/blog/rss.xml) feeds daily. Chat checks the stored articles when answering a strategy question. It compares two consecutive 12-month windows ending today in UTC. The [topic dictionary](apps/api/src/chat/request.ts) selects keywords and falls back to six examples plus up to two topics from recent headlines. A recommendation requires both feeds to have refreshed successfully within 48 hours and a matching headline in the past 90 days. Small samples and declining win rates also block recommendations. These sources cover two publishers, not the entire industry.

Try “How do winners present their demos? event:paris2023”. Filter materials by `event:slug`, `sponsor:id`, `prize:"name"` or `project:id`. The answer reports coverage and links one example per detected pattern. Chat checks reference IDs before displaying the analysis.

Scanning needs saved detail Markdown in `raw/`. The public export omits it. The scanner checks title matches, then inspects up to eight code files, three documents and two presentation files per repository, plus public Google Slides. It looks for patterns in code, headings, instructions and VTT or SRT captions. It does not execute code or transcribe videos. A linked commit or the HEAD at scan time may differ from the submitted version. Use `--project ID --refresh` to retry an unchanged input. Run ingestion separately for each database.

## AWS architecture

[![AWS architecture showing Amplify, the API Gateway and Lambda path to RDS PostgreSQL, and the Cognito-authenticated Strands chat with Amazon Bedrock](docs/img/aws-architecture.png)](docs/img/aws-architecture.png)

[Full-size PNG](docs/img/aws-architecture.png) · [Editable draw.io diagram](docs/drawio/aws-architecture.drawio)

The [CDK stack](apps/cdk/lib/cdk-stack.ts) runs the API on Lambda with API Gateway and an isolated PostgreSQL database on RDS. Amplify hosts the dashboard. Cognito restricts paid chat to invited users. GitHub Actions can publish the frontend through OIDC. Infrastructure changes run separately.

## AWS operations

| Command | Purpose |
| --- | --- |
| `pnpm cdk:synth` | Build the Lambda packages and synthesize CloudFormation locally. |
| `pnpm aws:status` | Check the deployed stacks, database and frontend. |
| `pnpm aws:cost` | Show month-to-date service charges for `Project=ethglobal-winners-insight`. Use `--account` for all charges in the selected account. |
| `pnpm aws:deploy --dry-run` | Preview deployment. An existing Amplify app is needed for a CDK diff. |
| `pnpm aws:seed --dry-run --public-only` | Preview a public-only import for an existing deployment. |
| `pnpm aws:destroy` | Preview resources that would be removed or retained. |

This is a **disposable development environment**. RDS and VPC endpoints incur ongoing charges. Stack deletion removes database contents without a final snapshot. Before deploying, review the [stack settings](apps/cdk/config/stack.ts), configure `EWI_AWS_ACCOUNT_ID` and `EWI_BUDGET_EMAIL`, and check the target AWS profile. Budget alerts do not stop spending.

Activate the `Project` cost allocation tag in AWS Billing to see tagged charges. Untagged charges and credits are excluded from the project view. Cost Explorer queries incur API fees. The [Japanese operations guide](README.ja.md#aws-運用コマンド) covers setup, seeding, OIDC and teardown.

## Development

| Area | Source |
| --- | --- |
| Collection, parsing and replay | [packages/ingest](packages/ingest/) |
| Database and shared records | [packages/db](packages/db/) · [packages/shared](packages/shared/) |
| API contract and Postman collection | [packages/openapi](packages/openapi/) |
| Dashboard and HTTP API | [apps/frontend](apps/frontend/) · [apps/api](apps/api/) |
| Classification, scoring and chat | [apps/analysis](apps/analysis/) |
| Infrastructure and operations CLI | [apps/cdk](apps/cdk/) |

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm api:test
```

`pnpm api:test` runs the [Postman collection](packages/openapi/postman/dashboard.postman_collection.json) with Newman against a local example server. Run `pnpm api:generate` with Java 17 after editing the OpenAPI contract. With Docker services running, `pnpm test:db` also runs integration tests against the disposable database on port 55432. These tests recreate tables.

## Data and attribution

Project titles, taglines, award records and source links come from [ETHGlobal Showcase](https://ethglobal.com/showcase). The [public export](data/public/) sets full descriptions, implementation notes and remaining credit balances to `null`. Follow each project's original link for the full submission.

Keep `raw/`, local analysis caches and `.env` private. Never point a collection or replay at `data/public`. To regenerate the sanitized snapshot from all local event records, run `pnpm --filter @ewi/ingest export:public` and review the diff before sharing.

Illustrations © Takashi Mifune ([Irasutoya](https://www.irasutoya.com/)) · [Team programming](https://www.irasutoya.com/2020/04/blog-post_53.html) · [Data analysis](https://www.irasutoya.com/2019/09/blog-post_40.html) · [Trophy](https://www.irasutoya.com/2018/06/blog-post_90.html)

## License

The original code and documentation are available under the [MIT License](LICENSE). This grant excludes the ETHGlobal Showcase data and third-party assets, including the Irasutoya illustrations. The adapted judging skill retains its [upstream license](apps/analysis/skills/ethglobal-judge/LICENSE).
