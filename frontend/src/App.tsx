import { useState, useEffect, useRef } from "react";
import { FetchStreamTransport, useStream } from "@langchain/react";
import type { PythonDeepAgent } from "./deep-agent-type";
import { AIMessage } from "langchain";

const STREAM_URL = "http://localhost:8000/stream";

interface SubagentDebugInfo {
  timestamp: string;
  subagentsSize: number;
  subagentsEntries: Array<[string, unknown]>;
  activeSubagents: unknown[];
  messageSubagents: Array<{
    messageId: string;
    messageType: string;
    subagents: unknown[];
  }>;
}

export default function App() {
  const [input, setInput] = useState("");
  const [debugSnapshots, setDebugSnapshots] = useState<SubagentDebugInfo[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stream = useStream<PythonDeepAgent>(
    {
      transport: new FetchStreamTransport({
        apiUrl: STREAM_URL,
      }),
      // Runtime supports this for custom transports, but the published type
      // for this package version does not include it yet.
      filterSubagentMessages: true,
    } as any,
  );

  useEffect(() => {
    if (stream.isLoading) {
      intervalRef.current = setInterval(() => {
        const snapshot: SubagentDebugInfo = {
          timestamp: new Date().toISOString(),
          subagentsSize: stream.subagents?.size ?? 0,
          subagentsEntries: Array.from(stream.subagents?.entries() ?? []),
          activeSubagents: stream.activeSubagents ?? [],
          messageSubagents: stream.messages
            .filter((m) => m.getType() === "ai" && m.id)
            .map((m) => ({
              messageId: m.id!,
              messageType: m.getType(),
              subagents: stream.getSubagentsByMessage?.(m.id!) ?? [],
            })),
        };
        setDebugSnapshots((prev) => [...prev, snapshot]);
      }, 500);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;

      const finalSnapshot: SubagentDebugInfo = {
        timestamp: new Date().toISOString(),
        subagentsSize: stream.subagents?.size ?? 0,
        subagentsEntries: Array.from(stream.subagents?.entries() ?? []),
        activeSubagents: stream.activeSubagents ?? [],
        messageSubagents: stream.messages
          .filter((m) => m.getType() === "ai" && m.id)
          .map((m) => ({
            messageId: m.id!,
            messageType: m.getType(),
            subagents: stream.getSubagentsByMessage?.(m.id!) ?? [],
          })),
      };
      setDebugSnapshots((prev) => [...prev, finalSnapshot]);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [stream.isLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    setDebugSnapshots([]);
    stream.submit(
      { messages: [{ type: "human", content: input }] },
      { streamSubgraphs: true },
    );
    setInput("");
  };

  const hasSubagentData = debugSnapshots.some(
    (s) =>
      s.subagentsSize > 0 ||
      s.activeSubagents.length > 0 ||
      s.messageSubagents.some((ms) => ms.subagents.length > 0),
  );

  return (
    <div className="app">
      <header>
        <h1>Repro #2086 – Subagent Streaming Debug</h1>
        <p className="subtitle">
          Verifying <code>stream.subagents</code>,{" "}
          <code>stream.activeSubagents</code>, and{" "}
          <code>stream.getSubagentsByMessage()</code>
        </p>
      </header>

      <div className="main-layout">
        <section className="chat-panel">
          <h2>Chat</h2>
          <div className="messages">
            {stream.messages.length === 0 && (
              <p className="placeholder">
                Send a message to start the agent...
              </p>
            )}
            {stream.messages.map((msg, i) => (
              <div key={msg.id ?? i} className={`message ${msg.getType()}`}>
                <span className="badge">{msg.getType()}</span>
                <div className="content">
                  {typeof msg.content === "string"
                    ? msg.content
                    : JSON.stringify(msg.content, null, 2)}
                </div>
                {AIMessage.isInstance(msg) && msg.id && (
                  <div className="msg-subagents">
                    <strong>getSubagentsByMessage:</strong>{" "}
                    {JSON.stringify(
                      stream.getSubagentsByMessage?.(msg.id) ?? [],
                    )}
                  </div>
                )}
              </div>
            ))}
            {stream.isLoading && (
              <div className="loading">Agent running...</div>
            )}
          </div>

          <form onSubmit={handleSubmit}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Delegate to the worker subagent to fetch a number and return it."
              disabled={stream.isLoading}
            />
            <button type="submit" disabled={stream.isLoading || !input.trim()}>
              Send
            </button>
          </form>
        </section>

        <section className="debug-panel">
          <h2>Subagent Stream Debug</h2>

          <div className="live-state">
            <h3>Live State</h3>
            <table>
              <tbody>
                <tr>
                  <td>
                    <code>stream.subagents.size</code>
                  </td>
                  <td
                    className={
                      (stream.subagents?.size ?? 0) > 0 ? "ok" : "empty"
                    }
                  >
                    {stream.subagents?.size ?? 0}
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>stream.activeSubagents.length</code>
                  </td>
                  <td
                    className={
                      (stream.activeSubagents?.length ?? 0) > 0 ? "ok" : "empty"
                    }
                  >
                    {stream.activeSubagents?.length ?? 0}
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>stream.isLoading</code>
                  </td>
                  <td>{String(stream.isLoading)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="verdict">
            <h3>Verdict</h3>
            {debugSnapshots.length === 0 ? (
              <p>Waiting for a run...</p>
            ) : hasSubagentData ? (
              <p className="ok">
                Subagent data was observed in at least one snapshot.
              </p>
            ) : (
              <p className="bug">
                BUG CONFIRMED: No subagent data found in any of{" "}
                {debugSnapshots.length} snapshots. stream.subagents stayed
                empty, stream.activeSubagents stayed empty, and
                getSubagentsByMessage returned empty arrays.
              </p>
            )}
          </div>

          <div className="snapshots">
            <h3>Debug Snapshots ({debugSnapshots.length})</h3>
            <div className="snapshot-list">
              {debugSnapshots.map((s, i) => (
                <details key={i}>
                  <summary>
                    #{i + 1} – {s.timestamp} | subagents:{s.subagentsSize} |
                    active:{s.activeSubagents.length} | msgSubagents:
                    {s.messageSubagents.reduce(
                      (n, ms) => n + ms.subagents.length,
                      0,
                    )}
                  </summary>
                  <pre>{JSON.stringify(s, null, 2)}</pre>
                </details>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
