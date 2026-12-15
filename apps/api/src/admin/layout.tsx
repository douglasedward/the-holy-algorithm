import type { Child } from 'hono/jsx';

export function Layout(props: { title: string; csrf?: string; children?: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} · Lamp admin</title>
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
