import { createServer } from "node:net";
import { findMatchingRule, buildProxyUrl } from "./proxy.js";
const TUNNEL_TIMEOUT = 30_000;
let debug = false;
function log(msg) { if (debug)
    console.log("[LocalProxy]", msg); }
export function startLocalProxy(config, port) {
    debug = config.debug ?? false;
    return new Promise((resolve, reject) => {
        const server = createServer((clientSocket) => {
            let buf = Buffer.alloc(0);
            let headersParsed = false;
            function onData(chunk) {
                if (headersParsed)
                    return;
                buf = Buffer.concat([buf, chunk]);
                const headerEnd = buf.indexOf("\r\n\r\n");
                if (headerEnd === -1) {
                    if (buf.length > 65536)
                        clientSocket.destroy();
                    return;
                }
                headersParsed = true;
                clientSocket.removeListener("data", onData);
                const headerText = buf.subarray(0, headerEnd).toString("utf-8");
                const firstLineEnd = headerText.indexOf("\r\n");
                const firstLine = firstLineEnd > 0 ? headerText.slice(0, firstLineEnd) : headerText;
                const parts = firstLine.split(" ");
                const method = (parts[0] || "").toUpperCase();
                const target = parts[1] || "";
                const remaining = buf.subarray(headerEnd + 4);
                if (!method || !target) {
                    clientSocket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
                    clientSocket.end();
                    return;
                }
                if (method === "CONNECT")
                    handleConnect(clientSocket, target, remaining, config);
                else
                    handleHttp(clientSocket, method, target, config);
            }
            function onError(err) { log("Client error: " + err.message); clientSocket.destroy(); }
            clientSocket.on("data", onData);
            clientSocket.on("error", onError);
            clientSocket.setTimeout(300_000);
            clientSocket.on("timeout", () => clientSocket.destroy());
        });
        server.on("error", (err) => {
            if (err.code === "EADDRINUSE" && port !== 0) {
                server.listen(0, "127.0.0.1");
                return;
            }
            reject(err);
        });
        server.listen(port, "127.0.0.1", () => {
            const addr = server.address();
            const actualPort = typeof addr === "object" && addr ? addr.port : port;
            resolve({ port: actualPort, close() { server.close(); } });
        });
    });
}
function handleConnect(client, target, remaining, config) {
    const [host, portStr] = target.split(":");
    const port = parseInt(portStr || "443", 10) || 443;
    if (!host) {
        client.write("HTTP/1.1 400 Bad Request\r\n\r\n");
        client.end();
        return;
    }
    const rule = findMatchingRule(host.toLowerCase(), config.rules);
    if (!rule || rule.action.type === "direct") {
        directTunnel(client, host, port, remaining);
        return;
    }
    const profile = config.profiles[rule.action.profile];
    if (!profile || profile.type === "direct") {
        directTunnel(client, host, port, remaining);
        return;
    }
    const proxyUrl = buildProxyUrl(profile);
    if (!proxyUrl) {
        directTunnel(client, host, port, remaining);
        return;
    }
    proxyTunnel(client, host, port, remaining, proxyUrl, profile);
}
function directTunnel(client, host, port, initialData) {
    const net = require("node:net");
    const target = net.createConnection({ host, port });
    target.on("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (initialData.length > 0)
            target.write(initialData);
        client.pipe(target);
        target.pipe(client);
    });
    target.on("error", (err) => {
        log("Direct tunnel failed: " + err.message);
        if (!client.destroyed) {
            client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
            client.end();
        }
    });
    client.on("close", () => target.destroy());
    target.on("close", () => client.destroy());
}
function proxyTunnel(client, host, port, initialData, proxyUrl, profile) {
    const net = require("node:net");
    const pu = safeParseUrl(proxyUrl);
    const upstream = net.createConnection({ host: pu.host, port: pu.port });
    upstream.on("connect", () => {
        let cmd = "CONNECT " + host + ":" + port + " HTTP/1.1\r\n";
        cmd += "Host: " + host + ":" + port + "\r\n";
        const auth = buildAuthHeader(profile);
        if (auth)
            cmd += auth;
        cmd += "\r\n";
        upstream.write(cmd);
    });
    let usBuf = Buffer.alloc(0);
    let established = false;
    upstream.on("data", (data) => {
        if (established) {
            if (!client.destroyed)
                client.write(data);
            return;
        }
        usBuf = Buffer.concat([usBuf, data]);
        const he = usBuf.indexOf("\r\n\r\n");
        if (he === -1)
            return;
        const hdr = usBuf.subarray(0, he).toString("utf-8");
        const code = parseInt((hdr.split("\r\n")[0] || "").split(" ")[1] || "0", 10);
        established = true;
        if (code >= 200 && code < 300) {
            client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
            const extra = usBuf.subarray(he + 4);
            if (extra.length > 0)
                client.write(extra);
            if (initialData.length > 0)
                upstream.write(initialData);
            client.pipe(upstream);
            upstream.pipe(client);
        }
        else {
            client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
            client.end();
            upstream.destroy();
        }
    });
    upstream.on("error", (err) => {
        log("Upstream error: " + err.message);
        if (!client.destroyed) {
            client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
            client.end();
        }
    });
    client.on("close", () => upstream.destroy());
    upstream.on("close", () => client.destroy());
}
async function handleHttp(client, method, target, config) {
    let hostname;
    try {
        hostname = new URL(target).hostname.toLowerCase();
    }
    catch {
        client.write("HTTP/1.1 400 Bad Request\r\n\r\n");
        client.end();
        return;
    }
    const rule = findMatchingRule(hostname, config.rules);
    if (!rule || rule.action.type === "direct") {
        await directHttp(client, method, target);
        return;
    }
    const profile = config.profiles[rule.action.profile];
    if (!profile || profile.type === "direct") {
        await directHttp(client, method, target);
        return;
    }
    await proxyHttp(client, method, target, profile);
}
async function directHttp(client, method, target) {
    try {
        const res = await fetch(target, {
            method, headers: { "User-Agent": "opencode-proxy/1.0" },
            signal: AbortSignal.timeout(TUNNEL_TIMEOUT),
        });
        let status = "HTTP/1.1 " + res.status + " " + res.statusText + "\r\n";
        res.headers.forEach((value, key) => {
            const lk = key.toLowerCase();
            if (lk === "transfer-encoding" || lk === "connection" || lk === "keep-alive")
                return;
            status += key + ": " + value + "\r\n";
        });
        status += "\r\n";
        client.write(status);
        const reader = res.body ? res.body.getReader() : null;
        if (reader) {
            while (true) {
                const r = await reader.read();
                if (r.done)
                    break;
                client.write(r.value);
            }
        }
        client.end();
    }
    catch (err) {
        log("Direct HTTP error: " + (err instanceof Error ? err.message : String(err)));
        if (!client.destroyed) {
            client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
            client.end();
        }
    }
}
async function proxyHttp(client, method, target, profile) {
    try {
        const proxyUrl = buildProxyUrl(profile);
        if (!proxyUrl) {
            await directHttp(client, method, target);
            return;
        }
        const net = require("node:net");
        const pu = safeParseUrl(proxyUrl);
        const upstream = net.createConnection({ host: pu.host, port: pu.port });
        upstream.on("connect", () => {
            let req = method + " " + target + " HTTP/1.1\r\n";
            req += "Host: " + extractHostHeader(target) + "\r\n";
            req += "User-Agent: opencode-proxy/1.0\r\n";
            const auth = buildAuthHeader(profile);
            if (auth)
                req += auth;
            req += "Connection: close\r\n\r\n";
            upstream.write(req);
        });
        upstream.on("data", (data) => { if (!client.destroyed)
            client.write(data); });
        upstream.on("end", () => { if (!client.destroyed)
            client.end(); });
        upstream.on("error", (err) => {
            log("Proxy HTTP error: " + err.message);
            if (!client.destroyed) {
                client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
                client.end();
            }
        });
        client.on("close", () => upstream.destroy());
    }
    catch (err) {
        log("Proxy HTTP error: " + (err instanceof Error ? err.message : String(err)));
        if (!client.destroyed) {
            client.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
            client.end();
        }
    }
}
function safeParseUrl(url) {
    try {
        const u = new URL(url);
        return { host: u.hostname, port: parseInt(u.port, 10) || 8080 };
    }
    catch {
        return { host: "127.0.0.1", port: 8080 };
    }
}
function buildAuthHeader(profile) {
    if (!profile.auth)
        return null;
    const user = profile.auth.usernameEnv ? process.env[profile.auth.usernameEnv] || "" : "";
    const pass = profile.auth.passwordEnv ? process.env[profile.auth.passwordEnv] || "" : "";
    if (!user && !pass)
        return null;
    const encoded = Buffer.from(user + ":" + pass).toString("base64");
    return "Proxy-Authorization: Basic " + encoded + "\r\n";
}
function extractHostHeader(target) {
    try {
        return new URL(target).host;
    }
    catch {
        return "localhost";
    }
}
//# sourceMappingURL=local-proxy.js.map