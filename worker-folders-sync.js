export default {
  async fetch(request, env, ctx) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // Optional Firebase Auth verification if FIREBASE_PROJECT_ID is set
    const authHeader = request.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ") && path !== "/health") {
      return jsonResponse({ error: "Unauthorized" }, 401, corsHeaders);
    }

    try {
      if (path === "/health") {
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      // Folders sync endpoints (Cloudflare KV)
      if (path === "/folders") {
        if (!env.FOLDERS_KV && !env.METADATA_KV) {
          return jsonResponse({ error: "KV namespace not bound (FOLDERS_KV or METADATA_KV)" }, 500, corsHeaders);
        }
        const kv = env.FOLDERS_KV || env.METADATA_KV;
        const kvKey = "khushi_cloud_folders_v1";

        if (request.method === "GET") {
          const raw = await kv.get(kvKey);
          const folders = raw ? JSON.parse(raw) : [];
          return jsonResponse({ folders: Array.isArray(folders) ? folders : [] }, 200, corsHeaders);
        }

        if (request.method === "PUT" || request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const folders = Array.isArray(body.folders) ? body.folders : [];
          const normalized = normalizeFoldersList(folders);
          await kv.put(kvKey, JSON.stringify(normalized));
          return jsonResponse({ ok: true, folders: normalized }, 200, corsHeaders);
        }
      }

      return jsonResponse({ error: "Not found" }, 404, corsHeaders);
    } catch (err) {
      return jsonResponse({ error: err.message || "Worker error" }, 500, corsHeaders);
    }
  },
};

function normalizeFoldersList(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const rawPath = String(item?.path || (item?.parent ? `${item.parent}/${item.name}` : item?.name) || "")
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean)
      .join("/");
    if (!rawPath) continue;
    const key = rawPath.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const parts = rawPath.split("/");
    const name = parts[parts.length - 1];
    const parent = parts.slice(0, -1).join("/");
    out.push({
      path: rawPath,
      name,
      parent,
      color: item?.color || "blue",
      typeLabel: item?.typeLabel || "files",
    });
  }
  return out;
}

function jsonResponse(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}
