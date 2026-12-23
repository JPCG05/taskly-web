import hashlib
import json

import pytest
import yaml

from conftest import connect_agent
from taskly import skill_library
from test_mcp import call, rpc

MODERN = "2026-07-28"
EXTENSION = "io.modelcontextprotocol/skills"
META = {"io.modelcontextprotocol/protocolVersion": MODERN,
        "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"},
        "io.modelcontextprotocol/clientCapabilities": {"extensions": {EXTENSION: {}}}}


@pytest.fixture
def token(client):
    return connect_agent(client)["access_token"]


def modern(client, token, method, **params):
    """A request as Claude sends it today (revision 2026-07-28, which has no initialize)."""
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json, text/event-stream",
               "MCP-Protocol-Version": MODERN, "Mcp-Method": method}
    if "uri" in params:
        headers["Mcp-Name"] = params["uri"]
    return client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method, "params": {**params, "_meta": META}},
                       headers=headers).json()


def test_the_skills_follow_the_format():
    assert list(skill_library.SKILLS) == ["game-master", "make-a-pallet", "upgrade-me"]
    for folder, skill in skill_library.SKILLS.items():
        assert skill.name == folder and set(skill.frontmatter) == {"name", "description"}
        assert yaml.safe_load(skill.files["SKILL.md"].split("---\n")[1]) == skill.frontmatter  # as apps read it
        assert 0 < len(skill.description) <= 1024
        assert list(skill.files)[0] == "SKILL.md"
        assert skill.name in skill_library.catalog()


def test_an_app_that_knows_skills_gets_them_with_true_digests(client, token):
    capabilities = modern(client, token, "server/discover")["result"]["capabilities"]
    assert EXTENSION in capabilities["extensions"] and "resources" in capabilities
    listed = modern(client, token, "skills/list")["result"]
    assert listed["resultType"] == "complete" and listed["cacheScope"] == "public" and listed["ttlMs"] > 0
    assert len(listed["skills"]) == 3
    for entry in listed["skills"]:
        assert modern(client, token, "skills/get", uri=entry["uri"])["result"]["skill"] == entry
        for file in entry["resources"]:
            content = modern(client, token, "resources/read", uri=file["uri"])["result"]["contents"][0]
            data = content["text"].encode()
            assert content["uri"] == file["uri"] and content["mimeType"] == "text/markdown"
            assert len(data) == file["size"] and "sha256:" + hashlib.sha256(data).hexdigest() == file["digest"]
    assert modern(client, token, "skills/get", uri="skill://nope/SKILL.md")["error"]["code"] == -32602


def test_other_apps_read_them_with_a_tool(client, token):
    tool = next(t for t in rpc(client, token, "tools/list")["tools"] if t["name"] == "read_skill")
    assert "make-a-pallet: Turn" in tool["description"] and tool["annotations"]["readOnlyHint"] is True
    assert "# Game Master" in call(client, token, "read_skill", name="game-master")["text"]
    science = call(client, token, "read_skill", name="upgrade-me", file="references/science.md")
    assert science["text"].startswith("# The research")
    assert "The skills: game-master" in call(client, token, "read_skill", name="nope")
    assert "Its files: SKILL.md" in call(client, token, "read_skill", name="game-master", file="../../db.py")
    assert json.dumps(tool["inputSchema"]["required"]) == '["name"]'
