"""Verify that the local adapter retains its workstation-only boundary."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest

SPEC = importlib.util.spec_from_file_location('radar_local_server', Path(__file__).parents[1] / 'local_server.py')
SERVER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SERVER)


class LocalBoundaryTests(unittest.TestCase):
    def allowed(self, host='127.0.0.1:8765', origin=None, site=None):
        headers = {'Host': host}
        if origin is not None:
            headers['Origin'] = origin
        if site is not None:
            headers['Sec-Fetch-Site'] = site
        handler = SimpleNamespace(headers=headers, server=SimpleNamespace(server_port=8765))
        return SERVER.Handler.authorized(handler)

    def test_exact_loopback_host_and_origin(self):
        self.assertTrue(self.allowed())
        self.assertTrue(self.allowed(origin='http://127.0.0.1:8765', site='same-origin'))
        self.assertFalse(self.allowed(host='radar.eventhacker.de'))
        self.assertFalse(self.allowed(host='127.0.0.1:9999'))
        self.assertFalse(self.allowed(origin='https://radar.eventhacker.de'))
        self.assertFalse(self.allowed(site='cross-site'))
        self.assertFalse(self.allowed(site='same-site'))

    def test_only_fixed_non_sensitive_assets_are_served(self):
        self.assertIn('/assets/fonts/montserrat-variable.woff2', SERVER.ASSETS)
        for path in ['/settings/', '/local_server.py', '/README.md', '/.git/config', '/tests/', '/../settings/', '/docs/deployment.md']:
            self.assertNotIn(path, SERVER.ASSETS)


if __name__ == '__main__':
    unittest.main()
