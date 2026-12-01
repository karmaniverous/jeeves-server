/**
 * `fileUpload` over real HTTP for tests: the MCP wire app listening on a free local port, a `put` that sends a whole (or chunked) body, and `answerBeforeBodyEnds`, which never finishes the body, so an answer proves the server refused without reading it. Test-only; opens a socket.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { getConfig } from '../config/index.js';
import { fsPathOf } from '../routes/api/routePath.js';
import { getRoots } from '../util/platform.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './mcpWire.js';

/** The admin insider's MCP key, as a header. */
export const ADMIN_MCP = { authorization: `Bearer ${MCP_KEYS.admin}` };

/** A reply: status, error code and parsed body. */
export interface Reply {
  status: number;
  code?: string;
  body: Record<string, unknown>;
}

/** An answer to a request whose body was never finished. */
export interface EarlyAnswer {
  status: number;
  code?: string;
  /** Whether a `100 Continue` came first. */
  continued: boolean;
}

/** The listening app and its request helpers. */
export interface UploadHttp {
  /** The MCP wire app. */
  mcp: McpWire;
  /** Browse path of the wire root. */
  root: string;
  /**
   * PUT a request. With `bytes` the body is sent after the headers (an
   * array of chunks goes chunked, with no length); without it only the
   * headers go.
   */
  put: (
    url: string,
    headers: Record<string, string>,
    bytes?: Buffer | Buffer[],
  ) => Promise<Reply>;
  /**
   * What the server answers to a PUT whose body is never finished: only
   * the headers go, or with `start` the start of a chunked body. Null when
   * no answer came within `waitMs` (default 2 s).
   */
  answerBeforeBodyEnds: (
    url: string,
    headers: Record<string, string>,
    start?: Buffer,
    waitMs?: number,
  ) => Promise<EarlyAnswer | null>;
  /** The bytes on disk at a browse path. */
  onDisk: (url: string) => Buffer;
}

/**
 * Read a JSON reply, then end the request.
 *
 * @param req - The request.
 * @param res - Its reply.
 * @param done - Takes the status and parsed body.
 */
function readReply(
  req: http.ClientRequest,
  res: http.IncomingMessage,
  done: (status: number, body: Record<string, unknown>) => void,
): void {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => {
    done(
      res.statusCode ?? 0,
      JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<
        string,
        unknown
      >,
    );
    req.destroy();
  });
}

/**
 * Start the MCP wire app listening on a free local port.
 *
 * @returns The app and helpers; `mcp.wire.close()` after the tests.
 */
export async function startUploadHttp(): Promise<UploadHttp> {
  const mcp = await startMcpWire();
  await mcp.wire.app.listen({ port: 0, host: '127.0.0.1' });
  const port = (mcp.wire.app.server.address() as AddressInfo).port;
  const request = (url: string, headers: Record<string, string>) =>
    http.request({
      host: '127.0.0.1',
      port,
      method: 'PUT',
      path: url,
      headers,
    });

  const put: UploadHttp['put'] = (url, headers, bytes) =>
    new Promise((resolve, reject) => {
      const req = request(url, headers);
      req.on('response', (res) => {
        readReply(req, res, (status, body) => {
          resolve({ status, code: body.code as string | undefined, body });
        });
      });
      req.on('error', reject);
      if (Array.isArray(bytes)) {
        for (const chunk of bytes) req.write(chunk);
        req.end();
      } else if (bytes) req.end(bytes);
      else req.flushHeaders();
    });

  const answerBeforeBodyEnds: UploadHttp['answerBeforeBodyEnds'] = (
    url,
    headers,
    start,
    waitMs = 2000,
  ) =>
    new Promise((resolve) => {
      let continued = false;
      const req = request(url, headers);
      req.on('response', (res) => {
        readReply(req, res, (status, body) => {
          resolve({ status, code: body.code as string | undefined, continued });
        });
      });
      req.on('continue', () => {
        continued = true;
      });
      req.on('error', () => undefined);
      if (start) req.write(start);
      else req.flushHeaders();
      setTimeout(() => {
        resolve(null);
        req.destroy();
      }, waitMs);
    });

  return {
    mcp,
    root: mcp.wire.rootUrl,
    put,
    answerBeforeBodyEnds,
    onDisk: (url) =>
      fs.readFileSync(fsPathOf(url, getRoots(getConfig().roots))),
  };
}
