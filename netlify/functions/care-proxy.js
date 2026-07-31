// CareAgent production proxy: browser + mobile can use server-side API keys.
// Set Netlify env: XAI_API_KEY (required for hosted), optional ELEVENLABS_API_KEY
exports.handler = async (event) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, xi-api-key, Accept, X-Care-Mode',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
  };
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' };
  }

  let rel = '';
  if (event.queryStringParameters && event.queryStringParameters.path) {
    rel = String(event.queryStringParameters.path).replace(/^\//, '');
  } else if (event.path) {
    rel = event.path
      .replace(/^\/\.netlify\/functions\/care-proxy\/?/, '')
      .replace(/^\/care-proxy\/?/, '');
  }

  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ok: true,
        service: 'careagent-hosted-proxy',
        path: rel,
        hostedXai: Boolean(process.env.XAI_API_KEY || process.env.XAI_KEY),
        hostedEleven: Boolean(process.env.ELEVENLABS_API_KEY),
      }),
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: cors, body: 'POST only' };
  }

  let target = null;
  const headers = {};
  if (rel.startsWith('xai/')) {
    target = 'https://api.x.ai/' + rel.slice(4);
    let auth = event.headers.authorization || event.headers.Authorization || '';
    const looksHosted =
      !auth ||
      /bearer\s+hosted/i.test(auth) ||
      /bearer\s*$/i.test(auth.trim());
    if (looksHosted) {
      const serverKey = process.env.XAI_API_KEY || process.env.XAI_KEY || '';
      if (!serverKey) {
        return {
          statusCode: 503,
          headers: { ...cors, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            error:
              'Hosted Grok not configured. Set Netlify env XAI_API_KEY or send user Authorization.',
          }),
        };
      }
      auth = 'Bearer ' + serverKey;
    }
    headers['Authorization'] = auth;
    headers['Content-Type'] = event.headers['content-type'] || 'application/json';
  } else if (rel.startsWith('eleven/')) {
    target = 'https://api.elevenlabs.io/' + rel.slice(7);
    let xi =
      event.headers['xi-api-key'] ||
      event.headers['Xi-Api-Key'] ||
      event.headers['xi-api-key'.toLowerCase()];
    if (!xi || String(xi).toUpperCase() === 'HOSTED') {
      xi = process.env.ELEVENLABS_API_KEY || '';
    }
    if (!xi) {
      return {
        statusCode: 503,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'ElevenLabs key missing (client or ELEVENLABS_API_KEY env)',
        }),
      };
    }
    headers['xi-api-key'] = xi;
    headers['Content-Type'] = event.headers['content-type'] || 'application/json';
    headers['Accept'] = event.headers.accept || event.headers.Accept || 'audio/mpeg';
  } else {
    return {
      statusCode: 404,
      headers: cors,
      body: 'Use /care-proxy/xai/... or /care-proxy/eleven/... got: ' + rel,
    };
  }

  try {
    const bodyBuf = event.body
      ? event.isBase64Encoded
        ? Buffer.from(event.body, 'base64')
        : Buffer.from(event.body, 'utf8')
      : null;
    const resp = await fetch(target, { method: 'POST', headers, body: bodyBuf });
    const ab = await resp.arrayBuffer();
    const buf = Buffer.from(ab);
    const ct = resp.headers.get('content-type') || 'application/octet-stream';
    const isBinary = /audio|octet-stream|mpeg/i.test(ct);
    return {
      statusCode: resp.status,
      headers: { ...cors, 'Content-Type': ct },
      body: isBinary ? buf.toString('base64') : buf.toString('utf8'),
      isBase64Encoded: isBinary,
    };
  } catch (e) {
    return {
      statusCode: 502,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: String(e && e.message ? e.message : e) }),
    };
  }
};
