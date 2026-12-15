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

## Commands

```bash
npm install
npm run dev              # astro dev server
npm run build            # static build into dist/
npm run serve            # run the Worker locally against dist/
npm run deploy           # build and deploy to the redline Worker
npm run deploy:preview   # build and deploy to redline-preview
```

## The model

`reference/redline-source/model/CarConcept.glb` is the original Khronos
"Car Concept" model by Eric Chadwick and the Darmstadt Graphics Group, from a
model by Unity Fan, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It is kept in the
repository unmodified and compressed at build time; the credit is shown on the
site.
