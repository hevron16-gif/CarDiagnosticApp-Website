// Family household cloud sync for CareAgent.
// Prefers Netlify Blobs (durable). Falls back to process memory only if Blobs fail.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Care-Device',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

function json(status, obj) {
  return {
    statusCode: status,
    headers: { ...cors, 'Content-Type': 'application/json' },
    body: JSON.stringify(obj),
  };
}

function emptyHousehold(code) {
  return {
    code,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    devices: [],
    reminders: [],
    tasks: [],
    alerts: [],
    messages: [],
    deletedReminderIds: [],
    seniorName: '',
  };
}

function mergeById(localList, remoteList) {
  const map = new Map();
  for (const item of remoteList || []) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of localList || []) {
    if (!item || !item.id) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const a = Date.parse(item.updatedAt || item.createdAt || 0) || 0;
    const b = Date.parse(prev.updatedAt || prev.createdAt || 0) || 0;
    map.set(item.id, a >= b ? item : prev);
  }
  return Array.from(map.values());
}

function mergeDevices(local, remote) {
  const map = new Map();
  for (const d of remote || []) {
    if (d && d.id) map.set(d.id, d);
  }
  for (const d of local || []) {
    if (!d || !d.id) continue;
    const prev = map.get(d.id);
    if (!prev) {
      map.set(d.id, d);
      continue;
    }
    const a = Date.parse(d.lastSeen || 0) || 0;
    const b = Date.parse(prev.lastSeen || 0) || 0;
    map.set(d.id, a >= b ? { ...prev, ...d } : prev);
  }
  return Array.from(map.values());
}

const mem = globalThis.__careHouseholds || (globalThis.__careHouseholds = new Map());

async function openStore(event) {
  const siteID =
    process.env.SITE_ID ||
    process.env.NETLIFY_SITE_ID ||
    '6db08d89-fb07-4aac-8abd-33fd04a106f1';
  const token =
    process.env.NETLIFY_BLOBS_TOKEN ||
    process.env.NETLIFY_API_TOKEN ||
    process.env.NETLIFY_AUTH_TOKEN ||
    '';

  try {
    const blobs = require('@netlify/blobs');
    if (typeof blobs.connectLambda === 'function' && event) {
      try {
        blobs.connectLambda(event);
      } catch (_) {}
    }

    const opts = {
      name: 'careagent-households',
      consistency: 'strong',
    };
    if (token) {
      opts.siteID = siteID;
      opts.token = token;
    }

    const store = blobs.getStore(opts);

    // Verify Blobs works (probe). Empty miss is OK; env errors throw.
    try {
      await store.get('__probe__', { type: 'text' });
    } catch (probeErr) {
      const msg = String(probeErr && probeErr.message ? probeErr.message : probeErr);
      if (/MissingBlobs|not been configured|siteID|token/i.test(msg)) {
        throw probeErr;
      }
    }

    return {
      async get(code) {
        const data = await store.get(code, { type: 'json' });
        return data == null ? null : data;
      },
      async set(code, data) {
        await store.setJSON(code, data);
      },
      backend: token ? 'blobs+token' : 'blobs',
    };
  } catch (e) {
    console.error('[family-api] blobs unavailable, using memory:', e && e.message ? e.message : e);
    return {
      async get(code) {
        return mem.get(code) || null;
      },
      async set(code, data) {
        mem.set(code, data);
      },
      backend: 'memory',
      blobsError: String(e && e.message ? e.message : e),
    };
  }
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: cors, body: '' };
  }

  const store = await openStore(event);

  if (event.httpMethod === 'GET') {
    const code = String(
      (event.queryStringParameters && event.queryStringParameters.code) || '',
    )
      .trim()
      .toUpperCase();
    if (code.length < 4) return json(400, { error: 'code required' });
    const data = await store.get(code);
    if (!data) return json(404, { error: 'household not found', code });
    return json(200, {
      ok: true,
      household: data,
      backend: store.backend,
      blobsError: store.blobsError,
    });
  }

  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'GET or POST only' });
  }

  let body = {};
  try {
    body = JSON.parse(event.body || '{}');
  } catch (_) {
    return json(400, { error: 'invalid JSON' });
  }

  const action = String(body.action || 'push').toLowerCase();
  let code = String(body.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  try {
    if (action === 'create') {
      if (!code || code.length < 4) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        code = Array.from({ length: 6 }, () =>
          chars[Math.floor(Math.random() * chars.length)],
        ).join('');
      }
      const existing = await store.get(code);
      if (existing) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        code = Array.from({ length: 6 }, () =>
          chars[Math.floor(Math.random() * chars.length)],
        ).join('');
      }
      const hh = emptyHousehold(code);
      if (body.device) hh.devices = [body.device];
      if (body.seniorName) hh.seniorName = String(body.seniorName);
      if (Array.isArray(body.reminders)) hh.reminders = body.reminders;
      if (Array.isArray(body.tasks)) hh.tasks = body.tasks;
      hh.updatedAt = new Date().toISOString();
      await store.set(code, hh);
      return json(200, {
        ok: true,
        household: hh,
        backend: store.backend,
        blobsError: store.blobsError,
      });
    }

    if (!code || code.length < 4) {
      return json(400, { error: 'code required' });
    }

    let hh = await store.get(code);

    if (action === 'join') {
      if (!hh) hh = emptyHousehold(code);
      if (body.device) hh.devices = mergeDevices([body.device], hh.devices);
      hh.updatedAt = new Date().toISOString();
      await store.set(code, hh);
      return json(200, {
        ok: true,
        household: hh,
        backend: store.backend,
        blobsError: store.blobsError,
      });
    }

    if (action === 'pull') {
      if (!hh) return json(404, { error: 'household not found', code });
      return json(200, {
        ok: true,
        household: hh,
        backend: store.backend,
        blobsError: store.blobsError,
      });
    }

    if (action === 'sos') {
      if (!hh) hh = emptyHousehold(code);
      const alert = {
        id: body.alertId || `sos-${Date.now()}`,
        type: 'sos',
        severity: 'critical',
        messageRu: body.messageRu || 'SOS CareAgent',
        messageEn: body.messageEn || 'CareAgent SOS',
        locationUrl: body.locationUrl || null,
        fromDevice: body.device || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      hh.alerts = [alert, ...(hh.alerts || [])].slice(0, 50);
      // Also store as family message so members see it on open.
      const sosMsg = {
        id: `msg-${alert.id}`,
        type: 'sos',
        text: body.messageRu || body.messageEn || 'SOS',
        isVoice: false,
        to: 'all',
        fromDevice: body.device || null,
        createdAt: alert.createdAt,
        updatedAt: alert.updatedAt,
      };
      hh.messages = [sosMsg, ...(hh.messages || [])].slice(0, 200);
      if (body.device) hh.devices = mergeDevices([body.device], hh.devices);
      hh.updatedAt = new Date().toISOString();
      await store.set(code, hh);
      return json(200, {
        ok: true,
        household: hh,
        alert,
        backend: store.backend,
        blobsError: store.blobsError,
      });
    }

    if (action === 'message') {
      if (!hh) hh = emptyHousehold(code);
      const msg = {
        id: body.id || `msg-${Date.now()}`,
        type: body.type || 'chat',
        text: String(body.text || '').slice(0, 2000),
        isVoice: !!body.isVoice,
        to: body.to || 'all', // 'all' | deviceId
        fromDevice: body.device || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (!msg.text.trim()) {
        return json(400, { error: 'text required' });
      }
      hh.messages = [msg, ...(hh.messages || [])].slice(0, 200);
      if (body.device) hh.devices = mergeDevices([body.device], hh.devices);
      hh.updatedAt = new Date().toISOString();
      await store.set(code, hh);
      return json(200, {
        ok: true,
        household: hh,
        message: msg,
        backend: store.backend,
        blobsError: store.blobsError,
      });
    }

    if (!hh) {
      if (action === 'push') hh = emptyHousehold(code);
      else return json(404, { error: 'household not found', code });
    }

    if (body.device) hh.devices = mergeDevices([body.device], hh.devices);

    // Tombstones: permanently drop deleted reminder ids from household.
    if (Array.isArray(body.deletedReminderIds) && body.deletedReminderIds.length) {
      const prev = Array.isArray(hh.deletedReminderIds)
        ? hh.deletedReminderIds
        : [];
      const mergedDel = [
        ...new Set([
          ...prev.map(String),
          ...body.deletedReminderIds.map(String),
        ]),
      ].slice(-500);
      hh.deletedReminderIds = mergedDel;
      const del = new Set(mergedDel);
      hh.reminders = (hh.reminders || []).filter(
        (r) => r && r.id && !del.has(String(r.id)),
      );
    }

    if (Array.isArray(body.reminders)) {
      hh.reminders = mergeById(body.reminders, hh.reminders);
      const del = new Set(
        (hh.deletedReminderIds || []).map((x) => String(x)),
      );
      if (del.size) {
        hh.reminders = (hh.reminders || []).filter(
          (r) => r && r.id && !del.has(String(r.id)),
        );
      }
    }
    if (Array.isArray(body.tasks)) {
      hh.tasks = mergeById(body.tasks, hh.tasks);
    }
    if (Array.isArray(body.alerts)) {
      hh.alerts = mergeById(body.alerts, hh.alerts).slice(0, 50);
    }
    if (Array.isArray(body.messages)) {
      hh.messages = mergeById(body.messages, hh.messages).slice(0, 200);
    }
    if (body.seniorName) hh.seniorName = String(body.seniorName);
    hh.updatedAt = new Date().toISOString();
    await store.set(code, hh);
    return json(200, {
      ok: true,
      household: hh,
      backend: store.backend,
      blobsError: store.blobsError,
    });
  } catch (e) {
    return json(500, {
      error: 'family-api failed',
      detail: String(e && e.message ? e.message : e),
      backend: store.backend,
    });
  }
};
