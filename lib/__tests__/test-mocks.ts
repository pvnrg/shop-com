import { vi } from "vitest";

// Referenced from vitest.config.ts's `setupFiles` — runs once per test
// file, before that file's own imports (of lib/auth.ts etc.) are
// evaluated, so the mocks below are already registered by the time any
// application code imports "next/headers" or "next/navigation". Test files
// import the exported state/classes directly (same module instance) to
// drive and inspect these mocks — see lib/__tests__/db-helpers.ts's
// `loginAs()` for the usual way to set mockCookieStore.

export const mockCookieStore: { sessionId: string | undefined } = { sessionId: undefined };
export const mockRequestHeaders: Map<string, string> = new Map();

export function resetMockRequestState() {
  mockCookieStore.sessionId = undefined;
  mockRequestHeaders.clear();
}

// Next's real redirect()/notFound() throw special errors the framework
// recognizes to unwind to a redirect response / 404 boundary — outside of
// that framework, there's nothing to unwind to, so these throw distinct,
// inspectable classes instead. A test asserts "this code tried to
// redirect" the same way it would assert on any other thrown error.
export class RedirectSignal extends Error {
  constructor(public readonly url: string) {
    super(`REDIRECT:${url}`);
  }
}

export class NotFoundSignal extends Error {
  constructor() {
    super("NOT_FOUND");
  }
}

// The real package throws unconditionally unless resolved under Next's
// "react-server" bundler condition (see node_modules/server-only/index.js)
// — Vitest's plain Node resolution doesn't apply that condition, so
// without this mock every lib/*.ts file that starts with `import
// "server-only"` (i.e. all of them) would throw on import here even
// though they're only ever actually used server-side.
vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "session_id" && mockCookieStore.sessionId
        ? { name, value: mockCookieStore.sessionId }
        : undefined,
    set: (name: string, value: string) => {
      if (name === "session_id") mockCookieStore.sessionId = value;
    },
    delete: (name: string) => {
      if (name === "session_id") mockCookieStore.sessionId = undefined;
    },
  }),
  headers: async () => ({
    get: (name: string) => mockRequestHeaders.get(name.toLowerCase()) ?? null,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
  notFound: () => {
    throw new NotFoundSignal();
  },
}));
