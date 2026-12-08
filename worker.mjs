import openNextWorker from "./.open-next/worker.js"

export * from "./.open-next/worker.js"

export default {
  async fetch(request, env, context) {
    const page = await openNextWorker.fetch(request, env, context)
    if (new URL(request.url).pathname !== "/wyy/500" || !["GET", "HEAD"].includes(request.method) || !page.ok) return page

    // The explicit preview page renders normally, then receives the matching HTTP status.
    const headers = new Headers(page.headers)
    headers.set("Cache-Control", "no-store")
    return new Response(page.body, { status: 500, headers })
  },
}
