import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { cmsType, cmsConfig } = body;

    if (cmsType === "sanity") {
      const projectId = String(cmsConfig?.projectId || "").trim();
      const dataset = String(cmsConfig?.dataset || "production").trim();
      const apiToken = String(cmsConfig?.apiToken || "").trim();

      if (!projectId || !dataset || !apiToken) {
        return NextResponse.json(
          { ok: false, error: "Sanity Project ID, Dataset, and API Token are required." },
          { status: 400 }
        );
      }

      const res = await fetch(
        `https://${encodeURIComponent(projectId)}.api.sanity.io/v2024-01-01/data/query/${encodeURIComponent(
          dataset
        )}?query=${encodeURIComponent("count(*)")}`,
        {
          headers: { Authorization: `Bearer ${apiToken}` },
        }
      );

      if (!res.ok) {
        const text = await res.text();
        return NextResponse.json(
          { ok: false, error: `Sanity error (${res.status}): ${text.slice(0, 200)}` },
          { status: 400 }
        );
      }

      const data = await res.json();
      return NextResponse.json({
        ok: true,
        message: `Connected to Sanity (${projectId}/${dataset}) — ${data.result ?? 0} documents currently in dataset.`,
      });
    }

    if (cmsType === "wordpress") {
      const siteUrl = String(cmsConfig?.siteUrl || "").replace(/\/$/, "");
      const username = String(cmsConfig?.username || "");
      const appPassword = String(cmsConfig?.appPassword || "");

      if (!siteUrl || !username || !appPassword) {
        return NextResponse.json(
          { ok: false, error: "WordPress Site URL, Username, and Application Password are required." },
          { status: 400 }
        );
      }

      const auth = Buffer.from(`${username}:${appPassword}`).toString("base64");
      const res = await fetch(`${siteUrl}/wp-json/wp/v2/users/me`, {
        headers: { Authorization: `Basic ${auth}` },
      });

      if (!res.ok) {
        return NextResponse.json(
          { ok: false, error: `WordPress auth failed (${res.status}).` },
          { status: 400 }
        );
      }
      const user = await res.json();
      return NextResponse.json({
        ok: true,
        message: `Connected to WordPress as ${user.name || username}.`,
      });
    }

    return NextResponse.json(
      { ok: false, error: "Select Sanity or WordPress to test connection." },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Test failed" },
      { status: 400 }
    );
  }
}

