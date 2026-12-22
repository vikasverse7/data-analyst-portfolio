const encoder = new TextEncoder();
const decoder = new TextDecoder();

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {"content-type": "application/json", ...headers}
  });
}

function corsHeaders(origin) {
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type"
  };
}

function bytesToBase64(bytes) {
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function deriveKey(secret, usage) {
  const material = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), "PBKDF2", false, ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {name:"PBKDF2", salt:encoder.encode("portfolio-" + usage), iterations:100000, hash:"SHA-256"},
    material,
    {name:"AES-GCM", length:256},
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptJSON(secret, value) {
  const key = await deriveKey(secret, "session");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    {name:"AES-GCM", iv},
    key,
    encoder.encode(JSON.stringify(value))
  );
  return bytesToBase64(iv) + "." + bytesToBase64(new Uint8Array(encrypted));
}

async function decryptJSON(secret, value) {
  const [ivText, encryptedText] = value.split(".");
  if (!ivText || !encryptedText) throw new Error("Invalid session");
  const key = await deriveKey(secret, "session");
  const decrypted = await crypto.subtle.decrypt(
    {name:"AES-GCM", iv:base64ToBytes(ivText)},
    key,
    base64ToBytes(encryptedText)
  );
  return JSON.parse(decoder.decode(decrypted));
}

function cookies(request) {
  return Object.fromEntries(
    (request.headers.get("cookie") || "").split(";")
      .map(part => part.trim().split("="))
      .filter(part => part.length === 2)
      .map(([name, value]) => [name, decodeURIComponent(value)])
  );
}

function randomState() {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(24)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/") +
    "=".repeat((4 - value.length % 4) % 4);
  return base64ToBytes(base64);
}

async function signState(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return value + "." + bytesToBase64Url(new Uint8Array(signature));
}

async function verifySignedState(secret, signedState) {
  const separator = signedState.lastIndexOf(".");
  if (separator < 1) return false;
  const value = signedState.slice(0, separator);
  const suppliedSignature = signedState.slice(separator + 1);
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), {name:"HMAC", hash:"SHA-256"}, false, ["verify"]
  );
  return crypto.subtle.verify(
    "HMAC", key, base64UrlToBytes(suppliedSignature), encoder.encode(value)
  );
}

function validatePath(path) {
  if (!path || path.includes("\\") || path.includes("\0")) return false;
  const parts = path.split("/");
  if (parts.some(part => !part || part === "." || part === "..")) return false;
  // Git refuses .git internals, but ordinary dot-prefixed project files are valid.
  return !parts.some(part => part.toLowerCase() === ".git" || part.toLowerCase() === ".gitmodules");
}

async function githubRequest(env, token, path, options = {}) {
  const response = await fetch("https://api.github.com/" + path, {
    ...options,
    headers: {
      "authorization": "Bearer " + token,
      "accept": "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "Vikas-Portfolio-Worker",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    throw new Error("GitHub API " + response.status + ": " + await response.text());
  }
  return response.status === 204 ? null : response.json();
}

async function getSession(request, env) {
  const sessionCookie = cookies(request).portfolio_session;
  if (!sessionCookie) return null;
  try {
    return await decryptJSON(env.GITHUB_CLIENT_SECRET, sessionCookie);
  } catch {
    return null;
  }
}

async function requireOwner(request, env) {
  const session = await getSession(request, env);
  if (!session?.token || session.login !== env.GITHUB_OWNER) return null;
  return session;
}

async function putFile(env, token, path, bytes, message) {
  let sha;
  try {
    const existing = await githubRequest(
      env,
      token,
      "repos/" + env.GITHUB_REPOSITORY + "/contents/" + encodeURIComponent(path).replaceAll("%2F", "/") + "?ref=" + encodeURIComponent(env.GITHUB_BRANCH)
    );
    sha = existing.sha;
  } catch {}
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const body = {message, content:btoa(binary), branch:env.GITHUB_BRANCH};
  if (sha) body.sha = sha;
  await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/contents/" + encodeURIComponent(path).replaceAll("%2F", "/"),
    {method:"PUT", headers:{"content-type":"application/json"}, body:JSON.stringify(body)}
  );
}

async function deleteFile(env, token, path, message) {
  const existing = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/contents/" + encodeURIComponent(path).replaceAll("%2F", "/") + "?ref=" + encodeURIComponent(env.GITHUB_BRANCH)
  );
  await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/contents/" + encodeURIComponent(path).replaceAll("%2F", "/"),
    {method:"DELETE", headers:{"content-type":"application/json"}, body:JSON.stringify({
      message,
      sha:existing.sha,
      branch:env.GITHUB_BRANCH
    })}
  );
}

async function deleteProjectFiles(env, token, slug) {
  const branchRef = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/ref/heads/" + encodeURIComponent(env.GITHUB_BRANCH)
  );
  const commit = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/commits/" + branchRef.object.sha
  );
  const tree = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/trees/" + commit.tree.sha + "?recursive=1"
  );
  const prefix = "projects/" + slug + "/";
  const files = (tree.tree || []).filter(item => item.type === "blob" && item.path.startsWith(prefix));
  for (const file of files) {
    try {
      await deleteFile(env, token, file.path, "Delete project " + slug);
    } catch (error) {
      if (!error.message.includes("GitHub API 404")) throw error;
    }
  }
}

function decodeGitHubBase64(value) {
  return decoder.decode(base64ToBytes(value.replace(/\n/g, "")));
}

async function createProjectCommitAttempt(env, token, slug, name, projectFiles, thumbnailPath, thumbnailBytes, manifestBytes) {
  const branchRef = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/ref/heads/" + encodeURIComponent(env.GITHUB_BRANCH)
  );
  const commit = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/commits/" + branchRef.object.sha
  );

  const entries = [];
  for (const projectFile of projectFiles) {
    const blob = await githubRequest(
      env,
      token,
      "repos/" + env.GITHUB_REPOSITORY + "/git/blobs",
      {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
        content:bytesToBase64(projectFile.bytes),
        encoding:"base64"
      })}
    );
    entries.push({path:"projects/" + slug + "/" + projectFile.path, mode:"100644", type:"blob", sha:blob.sha});
  }
  const thumbnailBlob = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/blobs",
    {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
      content:bytesToBase64(thumbnailBytes),
      encoding:"base64"
    })}
  );
  entries.push({path:thumbnailPath, mode:"100644", type:"blob", sha:thumbnailBlob.sha});

  const manifestBlob = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/blobs",
    {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
      content:bytesToBase64(manifestBytes),
      encoding:"base64"
    })}
  );
  entries.push({path:"projects.json", mode:"100644", type:"blob", sha:manifestBlob.sha});

  const tree = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/trees",
    {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
      base_tree:commit.tree.sha,
      tree:entries
    })}
  );
  const newCommit = await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/commits",
    {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
      message:"Upload project " + name,
      tree:tree.sha,
      parents:[branchRef.object.sha]
    })}
  );
  await githubRequest(
    env,
    token,
    "repos/" + env.GITHUB_REPOSITORY + "/git/refs/heads/" + encodeURIComponent(env.GITHUB_BRANCH),
    {method:"PATCH", headers:{"content-type":"application/json"}, body:JSON.stringify({sha:newCommit.sha})}
  );
}

async function createProjectCommit(env, token, slug, name, projectFiles, thumbnailPath, thumbnailBytes, manifestBytes) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await createProjectCommitAttempt(env, token, slug, name, projectFiles, thumbnailPath, thumbnailBytes, manifestBytes);
      return;
    } catch (error) {
      lastError = error;
      if (!error.message.includes("GitHub API 422") && !error.message.includes("Update is not a fast forward")) throw error;
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw lastError;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin") || "";
    const allowedOrigin = env.PORTFOLIO_ORIGIN;
    const isAllowed = origin === allowedOrigin;
    const cors = isAllowed ? corsHeaders(origin) : corsHeaders(allowedOrigin);

    if (request.method === "OPTIONS") {
      return new Response(null, {status:204, headers:cors});
    }

    if (url.pathname === "/auth/login") {
      const state = await signState(env.GITHUB_CLIENT_SECRET, randomState());
      const redirect = "https://github.com/login/oauth/authorize?" + new URLSearchParams({
        client_id: env.GITHUB_CLIENT_ID,
        redirect_uri: url.origin + "/auth/callback",
        scope: "public_repo",
        state
      });
      return new Response(null, {
        status:302,
        headers: {
          location:redirect
        }
      });
    }

    if (url.pathname === "/auth/callback") {
      const state = url.searchParams.get("state");
      const code = url.searchParams.get("code");
      if (!code || !state || !(await verifySignedState(env.GITHUB_CLIENT_SECRET, state))) {
        return new Response("OAuth state validation failed", {status:400});
      }
      const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
        method:"POST",
        headers:{"accept":"application/json","content-type":"application/json"},
        body:JSON.stringify({client_id:env.GITHUB_CLIENT_ID, client_secret:env.GITHUB_CLIENT_SECRET, code})
      });
      const tokenData = await tokenResponse.json();
      if (!tokenData.access_token) return new Response("GitHub OAuth failed", {status:401});
      const user = await githubRequest(env, tokenData.access_token, "user");
      const session = await encryptJSON(env.GITHUB_CLIENT_SECRET, {
        token:tokenData.access_token,
        login:user.login,
        createdAt:Date.now()
      });
      return new Response(null, {
        status:302,
        headers:{
          location:url.origin + "/",
          "set-cookie":
            "portfolio_session=" + encodeURIComponent(session) +
            "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800"
        }
      });
    }

    if (url.pathname === "/auth/logout") {
      return new Response(null, {
        status:302,
        headers:{
          location:url.origin + "/",
          "set-cookie":"portfolio_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"
        }
      });
    }

    if (url.pathname === "/api/session") {
      const session = await getSession(request, env);
      return json({
        login:session?.login || null,
        owner:session?.login === env.GITHUB_OWNER
      }, 200, cors);
    }

    if (url.pathname === "/api/contact" && request.method === "POST") {
      if (!env.RESEND_API_KEY) {
        return json({error:"Contact delivery is not configured. Set RESEND_API_KEY and CONTACT_TO in the Worker."}, 503, cors);
      }
      const body = await request.json().catch(() => null);
      const name = String(body?.name || "").trim();
      const email = String(body?.email || "").trim();
      const message = String(body?.message || "").trim();
      if (!name || !email || !message) return json({error:"Name, email and message are required."}, 400, cors);
      if (name.length > 100 || email.length > 254 || message.length > 5000) return json({error:"Message is too long."}, 400, cors);
      const to = env.CONTACT_TO || "vikasg16777@gmail.com";
      const from = env.CONTACT_FROM || "Portfolio <onboarding@resend.dev>";
      const response = await fetch("https://api.resend.com/emails", {
        method:"POST",
        headers:{
          "authorization":"Bearer " + env.RESEND_API_KEY,
          "content-type":"application/json"
        },
        body:JSON.stringify({
          from,
          to:[to],
          reply_to:email,
          subject:"Portfolio enquiry from " + name,
          text:"Name: " + name + "\nEmail: " + email + "\n\n" + message
        })
      });
      if (!response.ok) return json({error:"Message delivery failed: " + await response.text()}, 502, cors);
      return json({ok:true}, 200, cors);
    }

    if (url.pathname === "/api/resume/upload" && request.method === "POST") {
      const session = await requireOwner(request, env);
      if (!session) return json({error:"Owner authentication required"}, 403, cors);
      try {
        await githubRequest(env, session.token, "repos/" + env.GITHUB_REPOSITORY + "/contents/resume.pdf?ref=" + encodeURIComponent(env.GITHUB_BRANCH));
        return json({error:"A resume already exists. Delete it before uploading another resume."}, 409, cors);
      } catch {}
      const form = await request.formData();
      const file = form.get("resume");
      if (!(file instanceof File) || file.size === 0) return json({error:"PDF resume required"}, 400, cors);
      if (file.type && file.type !== "application/pdf") return json({error:"Resume must be a PDF"}, 400, cors);
      await putFile(env, session.token, "resume.pdf", new Uint8Array(await file.arrayBuffer()), "Update portfolio resume");
      return json({ok:true, path:"resume.pdf"}, 200, cors);
    }

    if (url.pathname === "/api/resume" && request.method === "DELETE") {
      const session = await requireOwner(request, env);
      if (!session) return json({error:"Owner authentication required"}, 403, cors);
      try {
        await deleteFile(env, session.token, "resume.pdf", "Delete portfolio resume");
      } catch (error) {
        if (error.message.includes("GitHub API 404")) {
          return json({ok:true, path:"resume.pdf", alreadyMissing:true}, 200, cors);
        }
        return json({error:"Resume delete failed: " + error.message}, 500, cors);
      }
      return json({ok:true, path:"resume.pdf"}, 200, cors);
    }

    if (url.pathname === "/api/projects/upload" && request.method === "POST") {
      const session = await requireOwner(request, env);
      if (!session) return json({error:"Owner authentication required"}, 403, cors);
      let body;
      try { body = await request.json(); }
      catch { return json({error:"Invalid JSON request"}, 400, cors); }
      const title = String(body.title || "").trim();
      const description = String(body.description || "").trim();
      const projectUrl = String(body.url || "").trim();
      if (!title || !description || !projectUrl) return json({error:"Title, description and project link are required"}, 400, cors);
      try { const parsed = new URL(projectUrl); if (!["http:","https:"].includes(parsed.protocol)) throw new Error(); }
      catch { return json({error:"Project link must be a valid HTTP(S) URL"}, 400, cors); }

      let manifest = [];
      try {
        const existing = await githubRequest(
          env,
          session.token,
          "repos/" + env.GITHUB_REPOSITORY + "/contents/projects.json?ref=" + encodeURIComponent(env.GITHUB_BRANCH)
        );
        manifest = JSON.parse(decodeGitHubBase64(existing.content));
      } catch (error) {
        if (!error.message.includes("GitHub API 404")) throw error;
      }
      if (!Array.isArray(manifest)) manifest = [];
      const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g,"") || "project";
      manifest = manifest.filter(project => (project.id || project.slug) !== id);
      manifest.push({id,title,description,url:projectUrl,publishedAt:new Date().toISOString()});
      await putFile(env, session.token, "projects.json", encoder.encode(JSON.stringify(manifest,null,2)+"\n"), "Publish project " + title);
      return json({ok:true,id},200,cors);
    }

    if (url.pathname === "/api/projects/upload-files" && request.method === "POST") {
      const session = await requireOwner(request, env);
      if (!session) return json({error:"Owner authentication required"}, 403, cors);
      const form = await request.formData();
      const name = String(form.get("name") || "").trim();
      const description = String(form.get("description") || "").trim();
      const objective = String(form.get("objective") || "").trim();
      const dataset = String(form.get("dataset") || "").trim();
      const tools = String(form.get("tools") || "").trim();
      const process = String(form.get("process") || "").trim();
      const result = String(form.get("result") || "").trim();
      const challenges = String(form.get("challenges") || "").trim();
      const projectType = String(form.get("projectType") || "").trim();
      const github = String(form.get("github") || "").trim();
      const demo = String(form.get("demo") || "").trim();
      const dashboard = String(form.get("dashboard") || "").trim();
      const thumbnail = form.get("thumbnail");
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!slug) return json({error:"Project name required"}, 400, cors);
      if (!description) return json({error:"Project description required"}, 400, cors);
      if (!(thumbnail instanceof File) || !thumbnail.type.startsWith("image/")) return json({error:"Project thumbnail image required"}, 400, cors);
      const files = form.getAll("files");
      const paths = form.getAll("paths");
      if (!files.length) return json({error:"Project files required"}, 400, cors);
      for (let i = 0; i < files.length; i++) {
        const relative = String(paths[i] || files[i].name).replace(/^\/+/, "");
        if (!validatePath("projects/" + slug + "/" + relative)) {
          return json({error:"Invalid project path"}, 400, cors);
        }
      }
      const thumbnailExtension = (thumbnail.name.match(/\.[a-z0-9]+$/i)?.[0] || ".jpg").toLowerCase();
      const thumbnailPath = "projects/" + slug + "/thumbnail" + thumbnailExtension;

      let manifest = [];
      try {
        const existing = await githubRequest(
          env,
          session.token,
          "repos/" + env.GITHUB_REPOSITORY + "/contents/projects.json?ref=" + encodeURIComponent(env.GITHUB_BRANCH)
        );
        manifest = JSON.parse(decodeGitHubBase64(existing.content));
      } catch (error) {
        if (!error.message.includes("GitHub API 404")) throw error;
      }
      manifest = manifest.filter(item => item.slug !== slug);
      const uploadedPaths=paths.map(relative => String(relative).replace(/^\/+/, ""));
      const entryFile=uploadedPaths.find(path => path.toLowerCase().endsWith('/index.html') || path.toLowerCase() === 'index.html') ||
        uploadedPaths.find(path => /\.html?$/i.test(path)) ||
        uploadedPaths[0] || "";
      manifest.push({
        name,
        slug,
        description,
        objective,
        dataset,
        tools,
        process,
        result,
        challenges,
        projectType,
        github,
        demo,
        dashboard,
        publishedAt:new Date().toISOString(),
        thumbnail:thumbnailPath,
        url:"projects/" + slug + "/",
        entryFile,
        entryUrl:entryFile ? "projects/" + slug + "/" + entryFile : "projects/" + slug + "/",
        files:uploadedPaths,
        fileCount:files.length
      });
      const projectFiles=[];
      for (let i = 0; i < files.length; i++) {
        const relative = String(paths[i] || files[i].name).replace(/^\/+/, "");
        projectFiles.push({path:relative, bytes:new Uint8Array(await files[i].arrayBuffer())});
      }
      try {
        await createProjectCommit(
          env,
          session.token,
          slug,
          name,
          projectFiles,
          thumbnailPath,
          new Uint8Array(await thumbnail.arrayBuffer()),
          encoder.encode(JSON.stringify(manifest, null, 2) + "\n")
        );
      } catch (error) {
        return json({error:"Project upload failed: " + error.message}, 502, cors);
      }
      return json({ok:true, slug}, 200, cors);
    }

    if (url.pathname === "/api/projects" && request.method === "DELETE") {
      const session = await requireOwner(request, env);
      if (!session) return json({error:"Owner authentication required"}, 403, cors);
      let body;
      try { body = await request.json(); }
      catch { return json({error:"Invalid JSON request"}, 400, cors); }
      const id = String(body.id || body.slug || "").trim();
      if (!id || !/^[a-z0-9-]+$/.test(id)) return json({error:"Valid project id required"}, 400, cors);

      let manifest = [];
      try {
        const existing = await githubRequest(
          env,
          session.token,
          "repos/" + env.GITHUB_REPOSITORY + "/contents/projects.json?ref=" + encodeURIComponent(env.GITHUB_BRANCH)
        );
        manifest = JSON.parse(decodeGitHubBase64(existing.content));
      } catch {}
      manifest = manifest.filter(item => (item.id || item.slug) !== id);
      try {
        await putFile(
          env,
          session.token,
          "projects.json",
          encoder.encode(JSON.stringify(manifest, null, 2) + "\n"),
          "Remove project " + id
        );
      } catch (error) {
        return json({error:"Project files deleted, but manifest update failed: " + error.message}, 500, cors);
      }
      return json({ok:true,id}, 200, cors);
    }

    // Serve the GitHub Pages portfolio through the Worker. OAuth and session
    // requests are therefore same-origin, avoiding third-party cookie blocking.
    const upstreamBase = env.PORTFOLIO_UPSTREAM || "https://vikasverse7.github.io/data-analyst-portfolio/";
    const upstreamUrl = url.pathname === "/" || url.pathname === ""
      ? upstreamBase
      : new URL(url.pathname.slice(1), upstreamBase).toString() +
        (url.search || "");
    const upstreamResponse = await fetch(upstreamUrl, {
      headers:{accept:request.headers.get("accept") || "*/*","user-agent":"Vikas-Portfolio-Worker"}
    });
    if (!upstreamResponse.ok) return new Response("Not found", {status:upstreamResponse.status});
    const headers = new Headers(upstreamResponse.headers);
    headers.delete("x-frame-options");
    headers.delete("content-security-policy");
    return new Response(upstreamResponse.body, {status:upstreamResponse.status, headers});
  }
};
