#!/usr/bin/env python3
"""Lists the web app's modules in app/index.html, so a phone asks for them all
at once.

The app has no build step: app.js imports its screens, each of those imports
what it needs, and a browser finds out about a module only when it has read the
one before it. Four steps of that, each a trip to the server and back, is most
of what opening the site used to take. With the list in the page they all come
on the first trip.

    python3 tools/preload.py           writes the list
    python3 tools/preload.py --check   says whether it is out of date

Run it after adding, moving or removing a module. One that is missing from the
list still loads, only later.
"""

import os
import re
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir))
PAGE = os.path.join(ROOT, "app", "index.html")
FIRST = "/app/src/app.js"
START = "    <!-- modules: written by tools/preload.py -->\n"
END = "    <!-- /modules -->\n"

# `import … from '…'`, `export … from '…'` and `import '…'`. What is imported
# inside a function waits until it is needed, and stays out.
IMPORTS = re.compile(r"^(?:import|export)\b[^'\"()]*?\bfrom\s*'([^']+)'|^import\s*'([^']+)'", re.M)


def modules():
    """Every module app.js cannot start without, in the order they are met."""
    found = [FIRST]
    for module in found:
        with open(ROOT + module, encoding="utf-8") as file:
            source = file.read()
        for match in IMPORTS.finditer(source):
            path = os.path.normpath(os.path.join(os.path.dirname(module), match.group(1) or match.group(2)))
            if path not in found:
                found.append(path)
    return found


def main():
    with open(PAGE, encoding="utf-8") as file:
        page = file.read()
    before, _, rest = page.partition(START)
    _, _, after = rest.partition(END)
    if not rest or not after:
        sys.exit(f"{PAGE} has lost the two comments the list stands between.")
    links = "".join(f'    <link rel="modulepreload" href="{path}" />\n' for path in modules())
    written = before + START + links + END + after
    if "--check" in sys.argv:
        sys.exit(0 if written == page else "app/index.html is out of date: run python3 tools/preload.py")
    with open(PAGE, "w", encoding="utf-8") as file:
        file.write(written)
    print(f"{links.count('modulepreload')} modules")


if __name__ == "__main__":
    main()
