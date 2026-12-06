import http from "http";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function forwardHttp(
  host: string,
  path: string,
  method: "GET" | "POST",
  body?: string,
  timeoutMs = 1500
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port: 80,
        path,
        method,
        family: 4, // Langsung IPv4 tanpa lookup IPv6/DNS Windows
        agent: false, // Hindari socket keep-alive nyangkut pada ESP32 WebServer
        headers: body
          ? {
              "Content-Type": "text/plain",
              "Content-Length": Buffer.byteLength(body),
              Connection: "close",
            }
          : { Connection: "close" },
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode || 200, body: data });
        });
      }
    );

    req.setNoDelay(true);
    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error("Request timeout"), { code: "ETIMEDOUT" }));
    });

    req.on("error", (err) => reject(err));

    if (body) req.write(body);
    req.end();
  });
}

async function proxyToEsp(req: NextRequest) {
  const ip = (req.nextUrl.searchParams.get("ip") || "192.168.4.1")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
  const rawPath = req.nextUrl.searchParams.get("path") || "/api/status";
  const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;

  try {
    const bodyText = req.method === "POST" ? await req.text() : undefined;
    const customTimeout = Number(req.nextUrl.searchParams.get("timeout") || "0");
    const result = await forwardHttp(
      ip,
      path,
      req.method === "POST" ? "POST" : "GET",
      bodyText,
      customTimeout > 0 ? customTimeout : req.method === "POST" ? 3200 : 3000
    );

    return new NextResponse(result.body, {
      status: result.status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (err) {
    const e = err as Error & { code?: string };
    return NextResponse.json(
      {
        ok: false,
        errorCode: e?.code || e?.name || "NET_ERROR",
        errorDetail: e?.message || String(err),
        targetUrl: `http://${ip}${path}`,
      },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  return proxyToEsp(req);
}

export async function POST(req: NextRequest) {
  return proxyToEsp(req);
}
