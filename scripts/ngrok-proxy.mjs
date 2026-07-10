import http from "node:http";
import net from "node:net";

const proxyPort = Number(process.env.NGROK_PROXY_PORT || 3002);
const frontendHost = process.env.FRONTEND_HOST || "127.0.0.1";
const frontendPort = Number(process.env.FRONTEND_PORT || 3000);
const backendHost = process.env.BACKEND_HOST || "127.0.0.1";
const backendPort = Number(process.env.BACKEND_PORT || 8000);

function targetForPath(path = "/") {
  if (path === "/api" || path.startsWith("/api/")) {
    return { host: backendHost, port: backendPort };
  }
  return { host: frontendHost, port: frontendPort };
}

function proxyHttp(req, res) {
  const target = targetForPath(req.url);
  const upstream = http.request(
    {
      hostname: target.host,
      port: target.port,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${target.host}:${target.port}`,
        "x-forwarded-host": req.headers.host,
        "x-forwarded-proto": "https"
      }
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    }
  );

  upstream.on("error", (error) => {
    res.writeHead(502, { "content-type": "text/plain" });
    res.end(`Proxy upstream unavailable: ${error.message}`);
  });

  req.pipe(upstream);
}

function proxyUpgrade(req, socket, head) {
  const target = targetForPath(req.url);
  const upstream = net.connect(target.port, target.host, () => {
    upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`);
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const item of value) upstream.write(`${name}: ${item}\r\n`);
      } else if (value !== undefined) {
        upstream.write(`${name}: ${value}\r\n`);
      }
    }
    upstream.write(`host: ${target.host}:${target.port}\r\n`);
    upstream.write("\r\n");
    if (head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on("error", () => {
    socket.destroy();
  });
}

const server = http.createServer(proxyHttp);
server.on("upgrade", proxyUpgrade);
server.listen(proxyPort, "127.0.0.1", () => {
  console.log(`Place Lens ngrok proxy listening on http://127.0.0.1:${proxyPort}`);
  console.log(`  /api -> http://${backendHost}:${backendPort}`);
  console.log(`  /*   -> http://${frontendHost}:${frontendPort}`);
});
