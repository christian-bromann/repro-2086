import type { Message } from "@langchain/langgraph-sdk";

/**
 * Phantom type to satisfy the IsDeepAgent<T> check in useStream's type
 * resolution. Required when the agent is defined in Python and we can't
 * import `typeof agent`.
 */
export interface PythonDeepAgent {
  "~deepAgentTypes": {
    Response: unknown;
    State: { messages: Message[] };
    Context: unknown;
    Middleware: unknown;
    Tools: unknown;
    Subagents: unknown;
  };
}
