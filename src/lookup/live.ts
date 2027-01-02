import worker, { type Bindings } from "./worker";

const origin = "https://comp-calculator.sidequestapps.workers.dev";

// Only the stable production URL can serve this build, even with a valid session.
export default {
  async fetch(request: Request, env: Bindings): Promise<Response> {
    if (new URL(request.url).origin !== origin) return new Response(null, { status: 404 });
    return worker.fetch(request, env);
  },
};
