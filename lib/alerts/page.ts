/** Small standalone HTML pages for links opened from emails. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function htmlPage(title: string, bodyHtml: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)} · FirstLook</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f7f9;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#0b1220}
main{width:min(440px,calc(100% - 2rem));background:#fff;border:1px solid #e6e8ec;border-radius:16px;padding:28px;box-shadow:0 12px 32px rgba(15,23,42,.08)}
h1{font-size:1.25rem;margin:0 0 .5rem;letter-spacing:-.02em}p{color:#475569;line-height:1.55;margin:0 0 1rem}
a.btn,button{display:inline-block;border:0;cursor:pointer;background:#047857;color:#fff;text-decoration:none;font:inherit;font-weight:600;font-size:.9rem;padding:10px 18px;border-radius:9px}
.brand{font-weight:700;margin-bottom:1rem;display:block}
</style></head><body><main><span class="brand">FirstLook</span><h1>${escapeHtml(title)}</h1>${bodyHtml}</main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}

export { escapeHtml };
