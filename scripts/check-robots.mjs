/**
 * Asserts, against the live URL, that the robots rule is what this
 * environment wants. Run at the end of every deploy.
 *
 * Worth a script of its own because the mistake it catches is invisible:
 * a staging copy that is quietly indexable looks exactly like one that is
 * not. The header was wrong here for five of the seven build steps, and a
 * `curl -I` spot check missed it, because at the time it only went missing
 * on GET.
 *
 * Several requests, each with a different query string, because the failure
 * was intermittent: Cloudflare's edge cache answered some requests without
 * running the Worker that added the header.
 *
 * Usage: node scripts/check-robots.mjs production|preview
 */
/** The two deployments, and what each one's robots rule should be. */
const TARGETS = {
  production: {
    url: 'https://redline.nishanagarwal-design.workers.dev',
    noindex: false,
  },
  preview: {
    url: 'https://redline-preview.nishanagarwal-design.workers.dev',
    noindex: true,
  },
};

const target = TARGETS[process.argv[2]];

if (!target) {
  console.error(`usage: check-robots.mjs ${Object.keys(TARGETS).join('|')}`);
  process.exit(2);
}

const { url, noindex: wantNoindex } = target;
const TRIES = 8;

let carried = 0;
for (let i = 0; i < TRIES; i++) {
  const response = await fetch(`${url}?robots-check=${Date.now()}-${i}`, {
    // GET, not HEAD: the bug this catches only showed on GET.
    method: 'GET',
    headers: { 'Cache-Control': 'no-cache' },
  });
  // Drain, so the connection is not left hanging.
  await response.arrayBuffer();
  if ((response.headers.get('x-robots-tag') ?? '').includes('noindex')) carried++;
}

const want = wantNoindex ? TRIES : 0;
const ok = carried === want;

console.log(
  `robots ${process.argv[2]}: ${carried}/${TRIES} responses carried noindex, ` +
    `wanted ${want} — ${ok ? 'ok' : 'WRONG'}`,
);

if (!ok) {
  console.error(
    wantNoindex
      ? `\n${url} is meant to be hidden from search engines and is not.\n` +
          'Check that the build wrote dist/_headers (scripts/write-headers.mjs).'
      : `\n${url} is production and is telling search engines not to index it.\n` +
          'Check that the deploy ran with NOINDEX=0.',
  );
  process.exit(1);
}
