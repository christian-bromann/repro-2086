from deepagents import create_deep_agent
from langchain_core.tools import tool
from dotenv import load_dotenv


load_dotenv()


@tool
def fetch_number() -> str:
    """Return a fixed numeric value."""
    return "42"


worker = {
    "name": "worker",
    "description": "Handles delegated numeric tasks",
    "system_prompt": "You are a numeric worker. When asked, return the number provided by the fetch_number tool.",
    "tools": [fetch_number],
}

agent = create_deep_agent(
    model="openai:gpt-5.4",
    subagents=[worker],
    system_prompt=(
        "You MUST always delegate numeric tasks to the 'worker' subagent "
        "using the task tool. NEVER answer numeric questions directly. "
        "Call the task tool with subagent_type='worker', wait for the result, "
        "then return the worker's answer to the user."
    ),
    name="repro_agent",
)
