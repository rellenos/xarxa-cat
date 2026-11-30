// Cloudflare Worker that starts the data update on GitHub Actions twice a week.
// GitHub's own `schedule:` trigger is best effort and did not fire for this repository, so this calls the
// workflow_dispatch API instead. Needs one secret, GITHUB_TOKEN: a fine-grained token limited to the
// xarxa-cat repository with "Actions: Read and write".
const REPO = 'rellenos/xarxa-cat';
const WORKFLOW = 'deploy.yml';

async function dispatch(env) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'xarxa-cron-worker',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (res.status !== 204) throw new Error(`GitHub answered ${res.status}: ${await res.text()}`);
}

export default {
  // Cron Triggers (wrangler.toml / dashboard): Monday and Thursday 04:37 UTC
  async scheduled(event, env, ctx) {
    ctx.waitUntil(dispatch(env));
  },
  // No public endpoint: anyone could otherwise start builds
  async fetch() {
    return new Response('Not found', { status: 404 });
  },
};
