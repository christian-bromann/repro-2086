import json
from collections.abc import AsyncGenerator
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from agent import agent


def _sse_event(event_name: str, data: Any) -> str:
    return f"event: {event_name}\ndata: {json.dumps(data, default=str)}\n\n"


def _message_to_dict(message: Any) -> dict[str, Any]:
    if isinstance(message, dict):
        return message
    if hasattr(message, "model_dump"):
        return message.model_dump()
    if hasattr(message, "dict"):
        return message.dict()
    return vars(message)


def _serialize_values_payload(payload: Any) -> Any:
    if not isinstance(payload, dict):
        return payload

    serialized = dict(payload)
    messages = serialized.get("messages")
    if isinstance(messages, list):
        serialized["messages"] = [_message_to_dict(message) for message in messages]
    return serialized


def _stream_event_name(part: dict[str, Any]) -> str:
    event_name = str(part.get("type", "message"))
    namespace = part.get("ns")
    if isinstance(namespace, (list, tuple)) and namespace:
        return "|".join([event_name, *[str(item) for item in namespace]])
    return event_name


def _serialize_stream_part(part: dict[str, Any]) -> tuple[str, Any]:
    event_type = part.get("type")
    payload = part.get("data")

    if event_type == "messages" and isinstance(payload, (list, tuple)) and len(payload) == 2:
        message, metadata = payload
        return _stream_event_name(part), [
            _message_to_dict(message),
            metadata if isinstance(metadata, dict) else {},
        ]

    if event_type == "values":
        return _stream_event_name(part), _serialize_values_payload(payload)

    return _stream_event_name(part), payload


class StreamPayload(BaseModel):
    input: dict[str, Any] | None = None
    context: dict[str, Any] | None = None
    command: dict[str, Any] | None = None
    streamSubgraphs: bool = Field(default=False)
    config: dict[str, Any] | None = None


app = FastAPI(title="Repro #2086 FastAPI Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/stream")
async def stream(payload: StreamPayload) -> StreamingResponse:
    async def event_stream() -> AsyncGenerator[str, None]:
        saw_values = False
        fallback_messages: list[dict[str, Any]] = []

        try:
            async for part in agent.astream(
                input=payload.input or {},
                stream_mode=["messages", "values", "updates"],
                version="v2",
                subgraphs=True,
            ):
                if not isinstance(part, dict):
                    continue

                event_name, event_data = _serialize_stream_part(part)

                if part.get("type") == "messages" and isinstance(event_data, list) and event_data:
                    message = event_data[0]
                    if isinstance(message, dict):
                        fallback_messages.append(message)
                elif part.get("type") == "values" and not part.get("ns"):
                    saw_values = True

                yield _sse_event(event_name, event_data)
        except Exception as exc:
            yield _sse_event(
                "error",
                {
                    "error": type(exc).__name__,
                    "message": str(exc),
                },
            )
            return

        if not saw_values and fallback_messages:
            yield _sse_event("values", {"messages": fallback_messages})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )
