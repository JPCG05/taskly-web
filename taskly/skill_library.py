"""The skills Taskly carries (taskly/skills/<name>/SKILL.md and the files beside it): how to run the Quest, and
two ways of getting unstuck. The chat (ai_chat.py) and every agent connected to /mcp read the same ones.

Agents get them twice. Skills over MCP (SEP-2640, the io.modelcontextprotocol/skills extension) lists them as real
skills in apps that support it: skills/list, skills/get and the files as skill:// resources, with their digests. The
read_skill tool (mcp_server.py) is for the rest: an app doesn't say whether it loaded them, so it always stays.

The repository is public and so are these: nothing personal goes in them."""

import hashlib
import json
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

from mcp.server.extension import Extension, MethodBinding, ResourceBinding
from mcp.server.mcpserver.resources import TextResource
from mcp.shared.exceptions import MCPError
from mcp.types import INVALID_PARAMS, PaginatedRequestParams, RequestParams

FOLDER = Path(__file__).parent / "skills"
MAIN = "SKILL.md"
# How long an app may keep the list: they change only with a deploy, and are the same for everyone.
CACHE = {"resultType": "complete", "ttlMs": 3_600_000, "cacheScope": "public"}


def _frontmatter(text: str) -> dict:
    """SKILL.md's header. Ours is `key: value` lines, the value a bare word or a JSON string, both of which YAML
    reads the same way (apps compare this with their own reading of the file)."""
    header = text.split("---\n", 2)[1]
    fields = {}
    for line in header.splitlines():
        key, _, value = line.partition(": ")
        fields[key] = json.loads(value) if value.startswith('"') else value
    return fields


@dataclass(frozen=True)
class Skill:
    folder: str
    files: dict[str, str]  # the path in the skill's folder → its text, SKILL.md first

    @cached_property
    def frontmatter(self) -> dict:
        return _frontmatter(self.files[MAIN])

    @property
    def name(self) -> str:
        return self.frontmatter["name"]

    @property
    def description(self) -> str:
        return self.frontmatter["description"]

    def uri(self, file: str = MAIN) -> str:
        return f"skill://{self.folder}/{file}"

    def entry(self) -> dict:
        """As skills/list and skills/get answer it."""
        resources = []
        for file, text in self.files.items():
            data = text.encode()
            resources.append({"uri": self.uri(file), "digest": f"sha256:{hashlib.sha256(data).hexdigest()}",
                              "size": len(data)})
        return {"uri": self.uri(), "frontmatter": self.frontmatter, "resources": resources}


def _load() -> dict[str, Skill]:
    skills = {}
    for folder in sorted(path.parent for path in FOLDER.glob(f"*/{MAIN}")):
        paths = sorted((p for p in folder.rglob("*.md")), key=lambda p: (p.name != MAIN, p.as_posix()))
        # read_text turns a Windows checkout's line ends into \n, so the digests are the same everywhere.
        skills[folder.name] = Skill(folder.name, {p.relative_to(folder).as_posix(): p.read_text("utf-8") for p in paths})
    return skills


SKILLS = _load()


def catalog() -> str:
    """A line for each skill: what a model needs to pick one."""
    return "\n".join(f"- {skill.name}: {skill.description}" for skill in SKILLS.values())


def read(name: str, file: str | None = None) -> str:
    """A skill's instructions, or another of its files. ValueError says what there is."""
    skill = SKILLS.get(name.strip().lower())
    if skill is None:
        raise ValueError(f"No skill {name!r}. The skills: {', '.join(SKILLS)}")
    text = skill.files.get(file or MAIN)
    if text is None:
        raise ValueError(f"{skill.name} has no file {file!r}. Its files: {', '.join(skill.files)}")
    return text


class GetSkillParams(RequestParams):
    uri: str


class SkillsExtension(Extension):
    """Skills over MCP: the server's half of SEP-2640."""

    identifier = "io.modelcontextprotocol/skills"

    def resources(self):
        return [ResourceBinding(TextResource(
                    uri=skill.uri(file), name=skill.name if file == MAIN else f"{skill.name}/{file}",
                    description=skill.description if file == MAIN else None, mime_type="text/markdown", text=text))
                for skill in SKILLS.values() for file, text in skill.files.items()]

    def methods(self):
        return [MethodBinding("skills/list", PaginatedRequestParams, self._list),
                MethodBinding("skills/get", GetSkillParams, self._get)]

    async def _list(self, ctx, params) -> dict:
        return {**CACHE, "skills": [skill.entry() for skill in SKILLS.values()]}

    async def _get(self, ctx, params) -> dict:
        found = next((skill for skill in SKILLS.values() if skill.uri() == params.uri), None)
        if found is None:
            raise MCPError(code=INVALID_PARAMS, message="No such skill")
        return {**CACHE, "skill": found.entry()}
