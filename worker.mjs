import openNextWorker from "./.open-next/worker.js"

export * from "./.open-next/worker.js"

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url)
    if (url.pathname !== "/500" || !["GET", "HEAD"].includes(request.method)) {
      return openNextWorker.fetch(request, env, context)
    }

    // Render the app's error page before returning the status OpenNext reserves for internal errors.
    url.pathname = "/500-preview"
    const page = await openNextWorker.fetch(new Request(url, request), env, context)
    if (!page.ok) return page

    const headers = new Headers(page.headers)
    headers.set("Cache-Control", "no-store")
    return new Response(page.body, { status: 500, headers })
  },
}
