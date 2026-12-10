import assert from 'node:assert/strict';

export async function prepareDeploymentAccess(context,target,env=process.env) {
  assert(target.protocol==='https:' && !target.username && !target.password && !target.port &&
    (target.hostname==='manch-staging.vercel.app' || /^manch-staging-[a-z0-9]+-rudra-bhavsars-projects\.vercel\.app$/.test(target.hostname)),
  'Unsafe deployment credential destination');
  if(!env.VERCEL_AUTOMATION_BYPASS_SECRET)return;
  // API requests share the browser cookie jar. Service-worker navigations cannot
  // rely on Playwright route headers, so establish Vercel's origin-scoped cookie.
  let response;
  try {response=await context.request.get(new URL('/auth/login',target).href,{
    headers:{'x-vercel-protection-bypass':env.VERCEL_AUTOMATION_BYPASS_SECRET,'x-vercel-set-bypass-cookie':'true'},
    maxRedirects:0,
    // Only this idempotent cookie-bootstrap GET may retry one ECONNRESET.
    // Admission, control publishing and load failure gates retain no retries.
    maxRetries:1,
  });} catch(error) {
    // Playwright's Error.message embeds request headers, including the bypass
    // credential. Never preserve its message, stack or cause across this boundary.
    const code=error.code==='ECONNRESET'||/\bECONNRESET\b/.test(error.message||'')?'ECONNRESET':'DEPLOYMENT_ACCESS_NETWORK_ERROR';
    throw Object.assign(new Error(`Deployment protection bootstrap failed: ${code}`),{code});
  }
  try {
    assert(response.status()>=200 && response.status()<400,'Deployment protection bootstrap failed');
  } finally {await response.dispose?.();}
}
