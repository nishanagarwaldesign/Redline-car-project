/**
 * Thin Worker in front of the static assets.
 *
 * Its only job today is the preview guard: the preview Worker sets
 * NOINDEX=1 and every response leaves with X-Robots-Tag, so the staging
 * copy never reaches a search index. Production sets NOINDEX=0 and the
 * asset response is passed straight through.
 *
 * `run_worker_first` is on in wrangler.jsonc, so this runs for every
 * request rather than only for paths the asset server does not match.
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
