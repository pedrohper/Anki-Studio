import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { POST as exportApkg } from "@/app/api/apkg/route";
import { readJson } from "@/lib/server/errors";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { proxy } from "@/proxy";

describe("public-mode safeguards", () => {
  it("enforces a JSON byte budget on a request with no Content-Length", async () => {
    const body = JSON.stringify({ title: "révision" });
    const request = new Request("https://studio.example/api/extract", { method: "POST", body });
    const schema = z.object({ title: z.string() });

    expect(request.headers.has("content-length")).toBe(false);
    await expect(readJson(request.clone(), schema, { maxBytes: Buffer.byteLength(body) })).resolves.toEqual({
      title: "révision",
    });
    await expect(readJson(request, schema, { maxBytes: body.length })).rejects.toMatchObject({
      status: 413,
      code: "payload_too_large",
    });
  });

  it("keeps the global ceiling when no trusted proxy identity is configured", () => {
    vi.stubEnv("ANKI_STUDIO_TRUSTED_IP_HEADER", "");
    try {
      const request = new Request("https://studio.example/api/extract");
      const rule = { global: 2, perClient: 1 };
      enforceRateLimit("network", request, rule, 1_000);
      enforceRateLimit("network", request, rule, 1_000);
      expect(() => enforceRateLimit("network", request, rule, 1_000)).toThrow(
        expect.objectContaining({ status: 429, code: "rate_limited" }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("gives the page renderer and browser the same restrictive CSP", async () => {
    vi.stubEnv("ANKI_STUDIO_MODE", "public");
    try {
      const response = await proxy(new NextRequest("https://studio.example/"));
      const policy = response.headers.get("content-security-policy");
      const nonce = response.headers.get("x-middleware-request-x-nonce");

      expect(nonce).toBeTruthy();
      expect(policy).toBe(response.headers.get("x-middleware-request-content-security-policy"));
      expect(policy).toContain(`script-src 'self' 'nonce-${nonce}'`);
      expect(policy).toContain("script-src-attr 'none'");
      expect(policy).toContain("object-src 'none'");
      expect(policy).toContain("frame-ancestors 'none'");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("refuses an export whose card references media absent from the package", async () => {
    const response = await exportApkg(
      new Request("https://studio.example/api/apkg", {
        method: "POST",
        body: JSON.stringify({
          deckName: "Geography",
          cards: [{ type: "basic", front: "Capital of France?", back: "Paris", audioFilename: "paris.mp3" }],
          media: [],
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: "invalid_card", message: expect.stringContaining("Card 1") },
    });
  });
});
