#!/usr/bin/env python3
"""Serves the site locally with the same rewrites netlify.toml applies.

`python3 -m http.server` is enough for the landing page, but /event/<id>,
/join/<code> and /app/<screen> are web-app routes, not files, and it answers
them with a 404. This adds those rules (plus /admin) so local behaviour
matches production.

    python3 tools/serve.py [port]

Then http://localhost:4173/app/?demo=1 runs the member web app against its
local fixture — no Supabase project, no email, no writes to a real group.
"""

import http.server
import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4173

# Same order and meaning as the [[redirects]] in netlify.toml: a rewrite only
# applies when no file matches the path.
REWRITES = [
    ("/admin", "/admin.html", True),
    ("/event/", "/app/index.html", False),
    ("/join/", "/app/index.html", False),
    ("/app/", "/app/index.html", False),
]


class SiteHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def translate_path(self, path):
        resolved = super().translate_path(path)
        if os.path.isfile(resolved):
            return resolved
        route = path.split("?", 1)[0].split("#", 1)[0]
        for prefix, target, exact in REWRITES:
            if (route == prefix) if exact else route.startswith(prefix):
                return super().translate_path(target)
        return resolved

    # Safari plays no video from a server that cannot give a part of a file.
    part = None

    def send_head(self):
        asked = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        path = self.translate_path(self.path)
        if not asked or not any(asked.groups()) or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        first, last = asked.groups()
        start = int(first) if first else max(0, size - int(last))
        end = min(int(last), size - 1) if first and last else size - 1
        if start > end:
            self.send_error(416)
            return None
        source = open(path, "rb")
        source.seek(start)
        self.part = end - start + 1
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(self.part))
        self.end_headers()
        return source

    def copyfile(self, source, outputfile):
        if self.part is None:
            return super().copyfile(source, outputfile)
        outputfile.write(source.read(self.part))

    def end_headers(self):
        # Editing a file and reloading should show the edit.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class SiteServer(http.server.ThreadingHTTPServer):
    # The web app is a few dozen small modules asked for at once; one at a time
    # with a short queue, some of them were refused and the page stayed empty.
    request_queue_size = 128


with SiteServer(("127.0.0.1", PORT), SiteHandler) as httpd:
    print(f"تمرين على http://localhost:{PORT}  (تطبيق الويب: /app/?demo=1)")
    httpd.serve_forever()
