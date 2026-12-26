"""Exact committed-source package preflight, not runtime admission."""
import json, subprocess, tempfile, unittest, zipfile
from pathlib import Path
from unittest.mock import patch
import package_gramsetu_rich_city_closed as p
class RichClosed(unittest.TestCase):
    def test_exact_archive_and_determinism(self):
        repo=Path(__file__).resolve().parents[1]
        sha=subprocess.check_output(['git','-C',str(repo),'rev-parse','HEAD'],text=True).strip()
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);a=root/'a.zip';b=root/'b.zip'
            one=p.build(repo,sha,a);two=p.build(repo,sha,b)
            self.assertEqual(one,two);self.assertEqual(a.read_bytes(),b.read_bytes())
            self.assertEqual(one['source_count'],128);self.assertEqual(one['archive_members'],129)
            self.assertFalse(one['production_ready'])
            with zipfile.ZipFile(a) as z:
                pref='gramsetu/marketplace/'
                m=json.loads(z.read(pref+'review-manifest.json'))
                self.assertEqual(m['source_sha'],sha)
                self.assertEqual(m['source_allowlist_sha256'],p.h((p.HERE/'rich-city-closed-source-allowlist.json').read_bytes()))
                self.assertFalse(m['external_connections_allowed']);self.assertFalse(m['server_runtime_included']);self.assertFalse(m['deployable'])
                self.assertEqual(set(z.namelist()),{pref+n for n in m['files']}|{pref+'review-manifest.json'})
                self.assertNotIn('https://fonts.googleapis.com',z.read(pref+'index.html').decode())
                self.assertIn('Content-Security-Policy',z.read(pref+'index.html').decode())
            with self.assertRaises(ValueError):p.build(repo,sha,a)
            with self.assertRaises(ValueError):p.build(repo,'HEAD',root/'c.zip')
            bogus=json.loads((p.HERE/'rich-city-closed-source-allowlist.json').read_text());bogus['modules'].append('../private.mjs')
            (root/'rich-city-closed-source-allowlist.json').write_text(json.dumps(bogus))
            with patch.object(p,'HERE',root),self.assertRaises(ValueError):p.build(repo,sha,root/'d.zip')
if __name__=='__main__':unittest.main()
