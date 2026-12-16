/**
 * Thin Worker in front of the static assets.
 *
 * Its only job today is the preview guard: the preview Worker sets
 * NOINDEX=1 and every response leaves with X-Robots-Tag, so the staging
 * copy never reaches a search index. Production sets NOINDEX=0 and the
 * asset response is passed straight through.
 *
 * This is the second of two layers, not the only one. `run_worker_first`
 * is on in wrangler.jsonc, but Cloudflare still caches the asset response
 * at the edge and can answer from it without running this Worker, which
 * dropped the header on a fraction of requests. The build therefore also
 * writes a `_headers` file that the asset server applies itself, so the
 * rule travels with the cached response; the production build removes it.
 *
 * What this layer still covers on its own is the 404, which is generated
 * rather than served from a file and so matches no `_headers` rule.
 */

interface Env {
  ASSETS: Fetcher;
  NOINDEX?: string;
}

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (env.NOINDEX !== '1') return response;

    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
} satisfies ExportedHandler<Env>;
