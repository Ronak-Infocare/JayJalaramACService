import { Router } from 'express';
import { openApiSpec } from '../openapi.ts';

const router = Router();

router.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

// Self-contained interactive Swagger API Explorer (zero external CDN dependency)
router.get('/docs', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AeroCool API Documentation — Swagger Explorer</title>
  <style>
    :root { --navy: #0f2447; --slate: #0f172a; --muted: #64748b; --line: #e2e8f0; --bg: #f8fafc; --get: #1d4ed8; --post: #15803d; --put: #b45309; --patch: #7c3aed; --delete: #be123c; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--slate); }
    header { background: var(--navy); color: #fff; padding: 18px 28px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
    header h1 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
    header p { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; }
    .auth-bar { display: flex; align-items: center; gap: 8px; }
    .auth-bar input { width: 280px; padding: 8px 10px; border-radius: 6px; border: 1px solid #334155; background: #0a1830; color: #fff; font-size: 12px; }
    .btn { cursor: pointer; border-radius: 6px; border: 1px solid var(--line); background: #fff; color: var(--slate); padding: 7px 12px; font-size: 12px; font-weight: 600; text-decoration: none; }
    .btn-primary { background: var(--navy); color: #fff; border-color: var(--navy); }
    .btn-light { background: rgba(255,255,255,0.12); color: #fff; border-color: rgba(255,255,255,0.25); }
    main { max-width: 1120px; margin: 24px auto; padding: 0 20px 60px; }
    .tag-group { margin-bottom: 24px; }
    .tag-title { font-size: 15px; font-weight: 700; color: var(--navy); margin: 0 0 8px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
    .op-card { background: #fff; border: 1px solid var(--line); border-radius: 8px; margin-bottom: 8px; overflow: hidden; }
    .op-head { display: flex; align-items: center; gap: 12px; padding: 10px 14px; cursor: pointer; }
    .op-head:hover { background: #f8fafc; }
    .method { min-width: 64px; text-align: center; font-family: ui-monospace, monospace; font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 4px; color: #fff; text-transform: uppercase; }
    .GET { background: var(--get); } .POST { background: var(--post); } .PUT { background: var(--put); } .PATCH { background: var(--patch); } .DELETE { background: var(--delete); }
    .path { font-family: ui-monospace, monospace; font-size: 13px; font-weight: 600; color: #0f172a; }
    .summary { font-size: 12px; color: var(--muted); margin-left: auto; }
    .op-body { display: none; border-top: 1px solid var(--line); padding: 14px; background: #fcfdff; font-size: 12px; }
    .op-card.open .op-body { display: block; }
    textarea { width: 100%; font-family: ui-monospace, monospace; font-size: 12px; padding: 8px; border-radius: 6px; border: 1px solid var(--line); min-height: 84px; }
    pre { background: #0f172a; color: #e2e8f0; padding: 12px; border-radius: 6px; overflow-x: auto; font-size: 11px; max-height: 280px; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
    .param-input { padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; font-size: 12px; width: 220px; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>AeroCool AC Repairing ERP — OpenAPI 3.0 Explorer</h1>
      <p>Centralized REST API for Admin ERP, Customer App & Technician Mobile Clients</p>
    </div>
    <div class="auth-bar">
      <input id="bearer" type="password" placeholder="Firebase ID Token (Bearer)" />
      <a class="btn btn-light" href="/api/openapi.json" target="_blank" rel="noreferrer">Download JSON</a>
      <a class="btn btn-light" href="/">Back to App</a>
    </div>
  </header>
  <main id="root">Loading OpenAPI specification...</main>
  <script>
    (async () => {
      const root = document.getElementById('root');
      const spec = await (await fetch('/api/openapi.json')).json();
      const grouped = new Map();
      for (const [path, methods] of Object.entries(spec.paths || {})) {
        for (const [method, info] of Object.entries(methods)) {
          const tag = (info.tags && info.tags[0]) || 'General';
          if (!grouped.has(tag)) grouped.set(tag, []);
          grouped.get(tag).push({ path, method: method.toUpperCase(), info });
        }
      }

      root.innerHTML = '';
      for (const [tag, ops] of grouped.entries()) {
        const sec = document.createElement('section');
        sec.className = 'tag-group';
        const h = document.createElement('h2');
        h.className = 'tag-title';
        h.textContent = tag + ' (' + ops.length + ')';
        sec.appendChild(h);

        for (const op of ops) {
          const card = document.createElement('div');
          card.className = 'op-card';
          const head = document.createElement('div');
          head.className = 'op-head';
          const m = document.createElement('span');
          m.className = 'method ' + op.method;
          m.textContent = op.method;
          const p = document.createElement('span');
          p.className = 'path';
          p.textContent = '/api' + op.path;
          const s = document.createElement('span');
          s.className = 'summary';
          s.textContent = op.info.summary || '';
          head.append(m, p, s);
          head.onclick = () => card.classList.toggle('open');

          const body = document.createElement('div');
          body.className = 'op-body';
          const pathInput = document.createElement('input');
          pathInput.className = 'param-input';
          pathInput.value = '/api' + op.path;

          const row = document.createElement('div');
          row.className = 'row';
          const lbl = document.createElement('strong');
          lbl.textContent = 'Target URL:';
          const runBtn = document.createElement('button');
          runBtn.className = 'btn btn-primary';
          runBtn.textContent = 'Try It Out';
          row.append(lbl, pathInput, runBtn);
          body.appendChild(row);

          let bodyArea = null;
          if (['POST', 'PUT', 'PATCH'].includes(op.method)) {
            bodyArea = document.createElement('textarea');
            bodyArea.placeholder = '{ }';
            body.appendChild(bodyArea);
          }

          const out = document.createElement('pre');
          out.style.display = 'none';
          body.appendChild(out);

          runBtn.onclick = async () => {
            const headers = {};
            const token = document.getElementById('bearer').value.trim();
            if (token) headers['Authorization'] = 'Bearer ' + token;
            const opts = { method: op.method, headers };
            if (bodyArea && bodyArea.value.trim()) {
              headers['Content-Type'] = 'application/json';
              opts.body = bodyArea.value;
            }
            out.style.display = 'block';
            out.textContent = 'Sending request...';
            try {
              const r = await fetch(pathInput.value, opts);
              const text = await r.text();
              let formatted = text;
              try { formatted = JSON.stringify(JSON.parse(text), null, 2); } catch {}
              out.textContent = 'HTTP ' + r.status + '\\n\\n' + formatted;
            } catch (e) {
              out.textContent = 'Error: ' + e.message;
            }
          };

          card.append(head, body);
          sec.appendChild(card);
        }
        root.appendChild(sec);
      }
    })();
  </script>
</body>
</html>`);
});

export default router;
