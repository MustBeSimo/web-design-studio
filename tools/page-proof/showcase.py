"""Serve the assembled site and run the no-JS and mobile showcase profiles."""
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]


class SiteHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()

    def log_message(self, *args):
        pass  # proof.mjs reports failed requests with their page and profile.


def main(site):
    pages = [Path('index.html'), Path('bench/index.html'), Path('stack/index.html'),
             *sorted(p.relative_to(site) for p in (site / 'examples').glob('*/index.html'))]
    profiles = {'no-js': ['--no-js', '--check-showcase'], 'mobile': ['--viewport', '390x844', '--mobile']}
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SiteHandler, directory=site)) as server, \
            tempfile.TemporaryDirectory() as tmp:
        Thread(target=server.serve_forever, daemon=True).start()

        def check(task):
            page, profile = task
            url = f'http://127.0.0.1:{server.server_port}/{page}'
            result = subprocess.run(['node', ROOT / 'tools/page-proof/proof.mjs', url,
                                     '--shots', '0,1', '--wait', '200', '--check-layout',
                                     '--out', Path(tmp) / profile / page.parent, *profiles[profile]],
                                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            print(f'{profile} {page}: exit {result.returncode}', flush=True)
            if result.returncode:
                print(result.stdout, flush=True)
            return result.returncode

        with ThreadPoolExecutor(max_workers=3) as pool:
            results = list(pool.map(check, ((p, profile) for p in pages for profile in profiles)))
        server.shutdown()
    print(f'{len(results) - sum(bool(r) for r in results)}/{len(results)} page profiles passed')
    return int(any(results))


if __name__ == '__main__':
    sys.exit(main(Path(sys.argv[1]).resolve()))
