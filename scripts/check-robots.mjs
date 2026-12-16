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
 * Usage: node scripts/check-robots.mjs <url> expect-noindex|expect-indexable
 */
const [url, expectation] = process.argv.slice(2);

if (!url || !['expect-noindex', 'expect-indexable'].includes(expectation ?? '')) {
  console.error('usage: check-robots.mjs <url> expect-noindex|expect-indexable');
  process.exit(2);
}

const WANT_NOINDEX = expectation === 'expect-noindex';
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

const want = WANT_NOINDEX ? TRIES : 0;
const ok = carried === want;

console.log(
  `robots: ${carried}/${TRIES} responses carried noindex, wanted ${want} — ${ok ? 'ok' : 'WRONG'}`,
);

if (!ok) {
  console.error(
    WANT_NOINDEX
      ? `\n${url} is meant to be hidden from search engines and is not.\n` +
          'Check that the build wrote dist/_headers (scripts/write-headers.mjs).'
      : `\n${url} is production and is telling search engines not to index it.\n` +
          'Check that the deploy ran with NOINDEX=0.',
  );
  process.exit(1);
}
