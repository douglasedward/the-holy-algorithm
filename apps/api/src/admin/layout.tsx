import type { Child } from 'hono/jsx';

export function Layout(props: { title: string; csrf?: string; children?: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} · Lamp admin</title>
        <style>{`
          :root { color-scheme: light; font-family: system-ui, sans-serif; background: #f7f3ec; color: #1c1a17; }
          body { max-width: 980px; margin: 0 auto; padding: 24px; }
          nav { display:flex; gap:16px; margin-bottom:24px; }
          a { color:#7a5100; } table { width:100%; border-collapse:collapse; }
          th, td { text-align:left; border-bottom:1px solid #e6dfd3; padding:10px 8px; vertical-align:top; }
          .draft { margin-bottom:16px; padding:16px; border:1px solid #e6dfd3; background:#fffdf8; }
          button, input, textarea, select { font:inherit; }
          button { margin-right:8px; }
          .ok { color:#1f6b3b; } .bad { color:#b42318; }
          pre { overflow:auto; background:#fffdf8; border:1px solid #e6dfd3; padding:12px; }
        `}</style>
      </head>
      <body>
        <nav>
          <a href="/admin/drafts">Drafts</a>
          <a href="/admin/packs">Packs</a>
          {props.csrf ? (
            <form method="post" action="/admin/logout" style="margin-left:auto">
              <input type="hidden" name="csrf" value={props.csrf} />
              <button type="submit">Log out</button>
            </form>
          ) : null}
        </nav>
        <h1>{props.title}</h1>
        {props.children}
      </body>
    </html>
  );
}
