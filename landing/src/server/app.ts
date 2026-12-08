import { timingSafeEqual } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { HONEYPOT, submitToNocoDB, validateRegistration, type Registration } from "./registration.js";
import type { EnquiryStore } from "./store.js";

export interface AppOptions {
  /** Serve the static site from here (local/Node hosting). On Vercel the CDN serves public/ instead. */
  publicDir?: string;
  store: EnquiryStore;
  /** When set, GET /api/enquiries returns saved enquiries to requests with "Authorization: Bearer <token>". */
  adminToken?: string;
  /** Where registrations from the /contact form go. Default: the NocoDB shared form (tests pass a stub). */
  submitRegistration?: (record: Registration) => Promise<void>;
}

// The page loads its own scripts/styles/images and the YouTube thumbnail and player.
// The registration form is our own (POST /api/register); the server, not the browser, talks to NocoDB.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: https://i.ytimg.com",
  "frame-src https://www.youtube-nocookie.com",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join("; ");

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
}

function tokenMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(options: AppOptions): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Registration form on /contact: check, then forward to NocoDB. Answers JSON to the page's script;
  // a plain form post (JavaScript off) gets a redirect to /thanks instead.
  const submitRegistration = options.submitRegistration ?? submitToNocoDB;
  app.post(
    "/api/register",
    express.json({ limit: "10kb" }),
    express.urlencoded({ extended: false, limit: "10kb" }),
    async (req, res) => {
      const wantsJson = req.is("application/json") !== false;
      const body = (req.body ?? {}) as Record<string, unknown>;

      if (typeof body[HONEYPOT] === "string" && body[HONEYPOT] !== "") {
        // Bot: pretend it worked, send nothing.
        if (wantsJson) res.json({ ok: true });
        else res.redirect(303, "/thanks");
        return;
      }

      const result = validateRegistration(body);
      if ("errors" in result) {
        if (wantsJson) res.status(400).json({ message: "Please check the highlighted fields.", errors: result.errors });
        else res.redirect(303, "/contact?error=invalid");
        return;
      }

      try {
        await submitRegistration(result.record);
      } catch (err) {
        console.error(err);
        if (wantsJson) res.status(502).json({ message: "Sorry, we couldn't send your details just now." });
        else res.redirect(303, "/contact?error=send");
        return;
      }
      if (wantsJson) res.json({ ok: true });
      else res.redirect(303, "/thanks");
    },
  );

  // Enquiries the site's old built-in form saved (new registrations go to NocoDB).
  app.get("/api/enquiries", async (req, res, next) => {
    if (!options.adminToken) {
      res.status(404).json({ message: "Not found" });
      return;
    }
    const auth = req.get("authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!tokenMatches(token, options.adminToken)) {
      res.status(401).json({ message: "Unauthorised" });
      return;
    }
    try {
      res.json({ enquiries: await options.store.list() });
    } catch (err) {
      next(err);
    }
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ message: "Not found" });
  });

  // No long-lived caching: file names are not versioned, so browsers revalidate (ETag) and see edits right away.
  // extensions: /programs serves programs.html (Vercel does the same with cleanUrls).
  if (options.publicDir) {
    const publicDir = options.publicDir;
    app.use(express.static(publicDir, { extensions: ["html"], maxAge: 0 }));
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      res.status(404).sendFile("404.html", { root: publicDir }, (err) => {
        if (err) next(); // 404.html not built: fall through to Express's plain 404
      });
    });
  }

  // Malformed JSON and unexpected errors.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 413) {
      res.status(status).json({ message: "Invalid request." });
      return;
    }
    console.error(err);
    res.status(500).json({ message: "Sorry, something went wrong. Please try again." });
  });

  return app;
}
