"""Serve the local operator radar using the existing protected XvX mirror."""
import argparse
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
from urllib.request import Request, urlopen

ASSETS = {'/', '/index.html', '/radar.css', '/radar.mjs', '/model.mjs', '/assets/brand-typography.css', '/assets/fonts/eventhacker-display-bold.woff2', '/assets/fonts/montserrat-variable.woff2', '/assets/fonts/montserrat-OFL.txt'}
CONVERT = r'''
require $argv[1].'/vendor/autoload.php';
$app = require $argv[1].'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$data = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
$board = app(App\Services\GithubFlightBoard::class);
$out = ['read_only'=>true,'coverage'=>'Authorized owned repositories','snapshot'=>false,
    'sync_mode'=>'mysql','checked_at'=>$data['captured_at'],'sources'=>[],'flights'=>[]];
foreach ($data['sources'] as $source) {
    if (!str_starts_with($source['repository'], 'magnetix-cgn/')) { throw new RuntimeException('Invalid owner'); }
    $fresh = $source['status'] === 'fresh' && strtotime($source['captured_at']) >= time()-900;
    $out['sources'][] = ['repository'=>$source['repository'],'status'=>$fresh?'fresh':($source['status']==='fresh'?'stale':$source['status']),
        'updated_at'=>$source['captured_at'],'complete'=>$source['status']==='fresh','count'=>count($source['issues']),'limited_to'=>null];
    foreach ($source['status']==='unavailable'?[]:$source['issues'] as $issue) {
        $flight = $board->flight($source['repository'], $issue);
        $flight['stale'] = !$fresh || ($issue['source_missing']??false);
        $out['flights'][] = $flight;
    }
}
echo json_encode($out, JSON_THROW_ON_ERROR);
'''


def snapshot(config_path, map_root):
    config = json.loads(config_path.read_text(encoding='utf-8'))
    if config['url'].rstrip('/') != 'https://htki.de/git/mirror':
        raise ValueError('Unapproved mirror endpoint')
    request = Request(config['url'].rstrip('/') + '/snapshot', headers={
        'Authorization': 'Bearer ' + config['token'], 'Accept': 'application/json'})
    with urlopen(request, timeout=20) as response:
        data = json.load(response)
    if data.get('coverage') != 'Authorized owned repositories' or data.get('sync_mode') != 'mysql':
        raise ValueError('Protected source unavailable')
    result = subprocess.run(['php', '-r', CONVERT, str(map_root)], input=json.dumps(data),
                            text=True, capture_output=True, timeout=20, check=True)
    feed = json.loads(result.stdout)
    return json.dumps(feed, ensure_ascii=False).encode('utf-8')


class Handler(SimpleHTTPRequestHandler):
    def authorized(self):
        expected = f'127.0.0.1:{self.server.server_port}'
        origin = self.headers.get('Origin')
        return (self.headers.get('Host') == expected
                and origin in (None, 'http://' + expected)
                and self.headers.get('Sec-Fetch-Site') not in ('cross-site', 'same-site'))

    def do_GET(self):
        if not self.authorized():
            self.send_error(403)
            return
        path = self.path.split('?', 1)[0]
        if path == '/api/operator-flights':
            try:
                body = snapshot(self.server.config_path, self.server.map_root)
                status = 200
            except Exception:
                body = b'{"error":"Protected mirror unavailable; retry required"}'
                status = 503
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path in ASSETS:
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        if not self.authorized() or self.path.split('?', 1)[0] not in ASSETS:
            self.send_error(403)
            return
        super().do_HEAD()

    def end_headers(self):
        self.send_header('Cache-Control', 'private, no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        super().end_headers()

    def log_message(self, format, *args):
        # Never log request paths, source content or credentials.
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--xvx-root', type=Path, required=True)
    parser.add_argument('--map-root', type=Path, required=True)
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    server = ThreadingHTTPServer(('127.0.0.1', args.port),
        lambda *a, **kw: Handler(*a, directory=str(root), **kw))
    server.config_path = args.xvx_root / 'settings/github-mirror-client.credentials.json'
    server.map_root = args.map_root.resolve()
    print(f'Operator radar: http://127.0.0.1:{args.port}/', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
