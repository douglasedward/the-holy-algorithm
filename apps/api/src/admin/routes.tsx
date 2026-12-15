import { Hono } from 'hono';
import { z } from 'zod';
import { HELPLINES } from '../content/helplines';
import {
  audit,
  editDraft,
  listDrafts,
  listPackVersions,
  reviewBulk,
  reviewDraft,
  rollbackPack,
} from '../db/admin';
import { findDatasets, findTranslations } from '../db/bible';
import { getDb } from '../db/client';
import { findApproved, findCurrentPackFile } from '../db/packs';
import { buildPacks, PublishError } from '../services/packs/build';
import { publishPacks } from '../services/packs/publish';
import { blobStore } from '../services/packs/store';
import {
  clearSession,
  requireAdmin,
  setCsrf,
  setSession,
  validCsrf,
  verifyAdminPassword,
} from './auth';
import { Layout } from './layout';

const LoginSchema = z.object({ password: z.string().min(1).max(500), csrf: z.string().min(1) });
const EditSchema = z.object({
  csrf: z.string().min(1),
  osis: z.string().min(1).max(100),
  rationale: z.string().min(1).max(1000),
  payload: z.string().max(4000).optional(),
});

async function prospectiveFiles() {
  const db = getDb();
  return buildPacks({
    momentVerses: await findApproved(db, 'moment_verse'),
    votd: await findApproved(db, 'votd'),
    notes: await findApproved(db, 'note'),
    contexts: await findApproved(db, 'context'),
    translations: await findTranslations(db),
    datasets: await findDatasets(db),
    helplines: HELPLINES,
  });
}

export const admin = new Hono();

admin.get('/login', (c) => {
  const csrf = setCsrf(c);
  return c.html(
    <Layout title="Log in">
      <form method="post" action="/admin/login">
        <input type="hidden" name="csrf" value={csrf} />
        <p>
          <label>
            Password <input type="password" name="password" autocomplete="current-password" />
          </label>
        </p>
        <button type="submit">Log in</button>
      </form>
    </Layout>,
  );
});

admin.post('/login', async (c) => {
  if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
  const parsed = LoginSchema.safeParse(await c.req.parseBody());
  if (!parsed.success || !verifyAdminPassword(parsed.data.password)) {
    const csrf = setCsrf(c);
    return c.html(
      <Layout title="Log in">
        <p class="bad">Incorrect password</p>
        <form method="post" action="/admin/login">
          <input type="hidden" name="csrf" value={csrf} />
          <p>
            <label>
              Password <input type="password" name="password" autocomplete="current-password" />
            </label>
          </p>
          <button type="submit">Log in</button>
        </form>
      </Layout>,
      401,
    );
  }
  setSession(c);
  return c.redirect('/admin/drafts');
});

admin.use('/drafts/*', requireAdmin);
admin.use('/drafts', requireAdmin);
admin.use('/packs/*', requireAdmin);
admin.use('/packs', requireAdmin);

admin.post('/logout', async (c) => {
  if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
  clearSession(c);
  return c.redirect('/admin/login');
});

admin.get('/drafts', async (c) => {
  const kindParam = c.req.query('kind');
  const statusParam = c.req.query('status');
  const kind =
    kindParam === 'moment_verse' ||
    kindParam === 'votd' ||
    kindParam === 'note' ||
    kindParam === 'context'
      ? kindParam
      : undefined;
  const status =
    statusParam === 'draft' || statusParam === 'approved' || statusParam === 'rejected'
      ? statusParam
      : undefined;
  const csrf = setCsrf(c);
  const rows = await listDrafts(getDb(), kind, status);
  return c.html(
    <Layout title="Drafts" csrf={csrf}>
      <form method="get" action="/admin/drafts">
        <label>
          Kind{' '}
          <select name="kind">
            <option value="">All</option>
            <option value="moment_verse" selected={kind === 'moment_verse'}>
              Moment verse
            </option>
            <option value="votd" selected={kind === 'votd'}>
              Verse of the day
            </option>
            <option value="note" selected={kind === 'note'}>
              New-reader note
            </option>
            <option value="context" selected={kind === 'context'}>
              Context
            </option>
          </select>
        </label>{' '}
        <label>
          Status{' '}
          <select name="status">
            <option value="">All</option>
            <option value="draft" selected={status === 'draft'}>
              Draft
            </option>
            <option value="approved" selected={status === 'approved'}>
              Approved
            </option>
            <option value="rejected" selected={status === 'rejected'}>
              Rejected
            </option>
          </select>
        </label>{' '}
        <button type="submit">Filter</button>
      </form>
      <form method="post" action="/admin/drafts/bulk">
        <input type="hidden" name="csrf" value={csrf} />
        <p>
          <button type="submit" name="action" value="approve">
            Approve selected
          </button>
          <button type="submit" name="action" value="reject">
            Reject selected
          </button>
        </p>
        {rows.map((row) => (
          <article class="draft">
            {row.status === 'draft' ? (
              <input type="checkbox" name="ids" value={String(row.id)} />
            ) : null}
            <strong>
              {row.groupKey} · {row.position}
            </strong>
            <div>{row.osis}</div>
            <div>{row.rationale}</div>
            <small>
              {row.status} · {row.model} · {row.promptVersion}
            </small>
          </article>
        ))}
      </form>
      {rows
        .filter((row) => row.status === 'draft')
        .map((row) => (
          <article class="draft">
            <strong>
              Edit {row.groupKey} · {row.position}
            </strong>
            <form method="post" action={`/admin/drafts/${row.id}/approve`}>
              <input type="hidden" name="csrf" value={csrf} />
              <button type="submit">Approve</button>
            </form>
            <form method="post" action={`/admin/drafts/${row.id}/reject`}>
              <input type="hidden" name="csrf" value={csrf} />
              <button type="submit">Reject</button>
            </form>
            <form method="post" action={`/admin/drafts/${row.id}/edit`}>
              <input type="hidden" name="csrf" value={csrf} />
              <p>
                <label>
                  OSIS <input name="osis" value={row.osis} />
                </label>
              </p>
              <p>
                <label>
                  Rationale <textarea name="rationale">{row.rationale}</textarea>
                </label>
              </p>
              {row.kind === 'note' || row.kind === 'context' ? (
                <p>
                  <label>
                    Payload JSON{' '}
                    <textarea name="payload">{JSON.stringify(row.payload ?? {}, null, 2)}</textarea>
                  </label>
                </p>
              ) : null}
              <button type="submit">Save edit</button>
            </form>
          </article>
        ))}
    </Layout>,
  );
});

admin.post('/drafts/bulk', async (c) => {
  if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
  const body = await c.req.parseBody();
  const action =
    body.action === 'reject' ? 'reject' : body.action === 'approve' ? 'approve' : undefined;
  if (!action) return c.text('Invalid action', 400);
  const rawIds = body.ids;
  const values = Array.isArray(rawIds) ? rawIds : rawIds ? [rawIds] : [];
  const ids = values.flatMap((value) =>
    typeof value === 'string' && /^\\d+$/.test(value) ? [Number(value)] : [],
  );
  await reviewBulk(getDb(), ids, action);
  return c.redirect('/admin/drafts');
});

for (const action of ['approve', 'reject'] as const) {
  admin.post(`/drafts/:id/${action}`, async (c) => {
    if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
    const id = Number(c.req.param('id'));
    if (!Number.isSafeInteger(id)) return c.text('Invalid draft ID', 400);
    await reviewDraft(getDb(), id, action);
    return c.redirect('/admin/drafts');
  });
}

admin.post('/drafts/:id/edit', async (c) => {
  if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
  const id = Number(c.req.param('id'));
  if (!Number.isSafeInteger(id)) return c.text('Invalid draft ID', 400);
  const parsed = EditSchema.safeParse(await c.req.parseBody());
  if (!parsed.success) return c.text('Invalid edit', 400);
  let payload: unknown;
  if (parsed.data.payload) {
    try {
      payload = JSON.parse(parsed.data.payload);
    } catch {
      return c.text('Invalid payload JSON', 400);
    }
  }
  await editDraft(getDb(), id, parsed.data.osis, parsed.data.rationale, payload);
  return c.redirect('/admin/drafts');
});

admin.get('/packs', async (c) => {
  const csrf = setCsrf(c);
  const db = getDb();
  const versions = await listPackVersions(db);
  let problems: string[] = [];
  let diff: Array<{ name: string; changed: boolean; lines: string[] }> = [];
  try {
    const files = await prospectiveFiles();
    diff = await Promise.all(
      files.map(async (file) => {
        const current = await findCurrentPackFile(db, file.name);
        if (!current) return { name: file.name, changed: true, lines: ['New file'] };
        if (current.body === file.body) return { name: file.name, changed: false, lines: [] };
        const before = new Set(current.body.split('\n'));
        const after = new Set(file.body.split('\n'));
        const lines = [
          ...[...before].filter((line) => line && !after.has(line)).map((line) => `- ${line}`),
          ...[...after].filter((line) => line && !before.has(line)).map((line) => `+ ${line}`),
        ].slice(0, 80);
        return { name: file.name, changed: true, lines };
      }),
    );
  } catch (error) {
    problems =
      error instanceof PublishError
        ? error.problems
        : [error instanceof Error ? error.message : 'Unable to build preview'];
  }
  return c.html(
    <Layout title="Pack versions" csrf={csrf}>
      {problems.length ? (
        <p class="bad">{problems.join('; ')}</p>
      ) : (
        <>
          <h2>Publish preview</h2>
          {diff.map((item) => (
            <section>
              <h3>
                {item.name}.json · {item.changed ? 'changed' : 'unchanged'}
              </h3>
              {item.lines.length ? <pre>{item.lines.join('\n')}</pre> : null}
            </section>
          ))}
          <form method="post" action="/admin/packs/publish">
            <input type="hidden" name="csrf" value={csrf} />
            <button type="submit">Publish new version</button>
          </form>
        </>
      )}
      <h2>History</h2>
      {versions.map((row) => (
        <p>
          <strong>Version {row.version}</strong> · {row.publishedAt.toISOString()} ·{' '}
          {row.current ? 'current' : 'archived'}
          {!row.current ? (
            <form
              method="post"
              action={`/admin/packs/${row.version}/rollback`}
              style="display:inline"
            >
              <input type="hidden" name="csrf" value={csrf} />
              <button type="submit">Rollback</button>
            </form>
          ) : null}
        </p>
      ))}
    </Layout>,
  );
});

admin.post('/packs/publish', async (c) => {
  if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
  const manifest = await publishPacks(getDb(), blobStore());
  await audit(getDb(), 'publish', 'pack', String(manifest.version), JSON.stringify(manifest));
  return c.redirect('/admin/packs');
});

admin.post('/packs/:version/rollback', async (c) => {
  if (!(await validCsrf(c))) return c.text('Invalid CSRF token', 403);
  const version = Number(c.req.param('version'));
  if (!Number.isSafeInteger(version) || version < 1) return c.text('Invalid pack version', 400);
  await rollbackPack(getDb(), version);
  return c.redirect('/admin/packs');
});
