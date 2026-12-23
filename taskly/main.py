import asyncio
import json
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles

from . import (ai_chat, ai_routes, auth, calendar_sync, db, game_routes, gcal, google_routes, mcp_server, oauth_routes, reminder_routes,
               reminders, routes)
from .settings import Settings

# On Windows, mimetypes reads .js from the registry, which can say text/plain;
# browsers then refuse to run the page's module script.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/webp", ".webp")  # Python 3.12 doesn't know it


async def invalid_request(request: Request, exc: RequestValidationError) -> Response:
    # FastAPI's own 422 echoes the input as UTF-8, which fails (a 500) on a lone surrogate:
    # valid JSON, and pydantic refuses it in any field with a length limit. Escape it instead.
    body = json.dumps({"detail": jsonable_encoder(exc.errors())}, ensure_ascii=True)
    return Response(body, status_code=422, media_type="application/json")


def create_app(settings: Settings | None = None) -> FastAPI:
    """App factory: uvicorn runs it with --factory, tests pass their own Settings."""
    settings = settings or Settings()
    db.migrate(settings.db_path)

    docs = settings.api_docs
    agents = mcp_server.build(settings)
    google = gcal.Google(settings.google_client_id, settings.google_client_secret) if settings.google_enabled else None

    @asynccontextmanager
    async def lifespan(app):
        # The MCP SDK's session manager needs a task group for the app's lifetime; the calendar sync runs
        # beside it when Google is set up, and the reminders' loop (one process, so one loop) when it's on.
        workers = []
        if google is not None and settings.google_worker:
            syncer = calendar_sync.Syncer(settings.db_path, google, settings.google_token_key)
            workers.append(asyncio.create_task(calendar_sync.run(syncer)))
        if settings.reminders:
            workers.append(asyncio.create_task(reminders.loop(settings.db_path)))
        try:
            async with mcp_server.running(agents):
                yield
        finally:
            for worker in workers:
                worker.cancel()

    app = FastAPI(title="Taskly", docs_url="/docs" if docs else None, redoc_url="/redoc" if docs else None,
                  openapi_url="/openapi.json" if docs else None, lifespan=lifespan)
    app.state.settings = settings
    app.state.google = google  # None: Google Calendar isn't set up (google_routes answers 404)
    app.state.chat = ai_chat.Chat(settings, agents) if settings.ai_keys_key else None  # None: no chat here
    app.add_exception_handler(RequestValidationError, invalid_request)
    auth.install(app)
    app.include_router(routes.router)
    app.include_router(game_routes.router)
    app.include_router(reminder_routes.router)
    app.include_router(google_routes.router)
    app.include_router(ai_routes.router)
    app.include_router(oauth_routes.router)
    # A route, not a mount: exactly /mcp, the address agents are given (a mount would redirect to /mcp/).
    app.add_route(oauth_routes.MCP_PATH, mcp_server.Guard(agents, settings))
    @app.middleware("http")
    async def revalidate_the_page(request, call_next):
        # index.html names this build's hashed asset files, so after a deploy browsers must
        # ask for it again; the hashed files themselves never change and can be cached.
        response = await call_next(request)
        if response.headers.get("content-type", "").startswith("text/html"):
            response.headers.setdefault("Cache-Control", "no-cache")
        return response

    # Last, so the API routes above win. html=True serves index.html at /.
    # No folder means no build yet (frontend/, npm run build): the API still works.
    static = Path(settings.static_dir)
    if static.is_dir():
        app.mount("/", StaticFiles(directory=static, html=True), name="static")
    return app
