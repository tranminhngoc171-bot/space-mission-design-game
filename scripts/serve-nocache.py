"""Simple static HTTP server with Cache-Control: no-store for local testing."""
import http.server
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8356


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('', PORT), NoCacheHandler) as httpd:
        print(f'Serving no-cache on http://localhost:{PORT}/', flush=True)
        httpd.serve_forever()
