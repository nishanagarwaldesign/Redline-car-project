# Redline

An immersive 3D car page: one real car, taken apart as you scroll, ending in
a chase game.

This repository is a rebuild of a previously bundled artifact. The original
build is kept, unmodified, in `reference/redline-source/` and is used only as
a behavioural reference — see [ANALYSIS.md](ANALYSIS.md) for a full account of
what it does, interaction by interaction.

## Stack

- **Astro**, static output.
- **three.js** from npm, with the meshopt decoder for the compressed model.
- **Cloudflare Workers** with static assets, deployed from GitHub.

## Branches and deploys

| Branch | Worker | Notes |
| --- | --- | --- |
| `main` | `redline` | production |
| `preview` | `redline-preview` | sends `X-Robots-Tag: noindex, nofollow` |

Both use their `workers.dev` address. No custom domain or DNS record is
involved.

### Keeping preview out of search

`npm run build` writes `dist/_headers`, which makes the Cloudflare asset
server send `X-Robots-Tag: noindex, nofollow` with every file. `NOINDEX=0`
removes it, and `npm run deploy` sets that for production.

That way round is deliberate. A build that forgets the flag leaves a noindex
on production, which anyone can see and one deploy undoes. The other way
round quietly lets the staging copy into the search index, which is neither
visible nor easily undone.

The Worker in `worker/` sets the same header when `NOINDEX=1`, but it is the
second layer, not the first: Cloudflare caches the asset response at the edge
and can answer from it without running the Worker, so on its own the header
went missing on a share of requests. What the Worker still covers alone is
the 404, which is generated rather than served from a file.

Every deploy ends with `scripts/check-robots.mjs`, which asks the live URL
several times and fails the deploy if the answer is wrong.

### Deploying from GitHub

Workers Builds settings live under **Workers & Pages** -> the Worker ->
**Settings** -> **Build**. Set the deploy command to one of the `ci:` scripts
rather than to `npx wrangler deploy`: they run the robots check afterwards, so
a wrong setting fails the build instead of shipping quietly.

| Worker | Git branch | Build command | Deploy command | Build variable |
| --- | --- | --- | --- | --- |
| `redline-preview` | `preview` | `npm run build` | `npm run ci:deploy:preview` | none |
| `redline` | `main` | `npm run build` | `npm run ci:deploy` | `NOINDEX` = `0` |

`NOINDEX` goes in **Build variables and secrets**, which the build command can
read. Without it, production would ship with the noindex rule, which is the
intended direction of failure -- see above.

Leave **Enable Preview Builds** off under **Branch control**: it runs
`npx wrangler preview` on every other branch, which is not wanted here.

Neither Worker deploys the other's branch. If that ever stops being true, the
symptom is a `redline-preview` version whose bindings read `NOINDEX ("0")`:
that is the production configuration on the preview Worker, and it means the
deploy command has lost its `--env preview`. Check with

```bash
npx wrangler versions list --name redline-preview     # newest id
npx wrangler versions view <id> --name redline-preview
```

The version's bindings are the quickest way to tell which configuration a
build actually used, and `npm run check:robots` says whether the result is
reaching the public.

## Commands

```bash
npm install
npm run dev              # astro dev server
npm run build            # static build into dist/
npm run serve            # run the Worker locally against dist/
npm run deploy           # build and deploy to the redline Worker
npm run deploy:preview   # build and deploy to redline-preview
npm run check:robots     # assert both live URLs have the right robots rule
npm run ci:deploy        # deploy + check, for CI where the build already ran
```

## The model

`reference/redline-source/model/CarConcept.glb` is the original Khronos
"Car Concept" model by Eric Chadwick and the Darmstadt Graphics Group, from a
model by Unity Fan, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It is kept in the
repository unmodified and compressed at build time; the credit is shown on the
site.
