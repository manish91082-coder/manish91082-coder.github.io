"""New exact twenty-flag review source; original packager remains byte-identical."""
import os, tempfile, unittest, pathlib, subprocess, json, zipfile
from unittest.mock import patch
import package_gramsetu_rich_city_closed_v2 as v2
class Flags(unittest.TestCase):
    def test_exact_names_and_null(self):
        good='\n'.join('export const '+n+'=null;' for n in sorted(v2.CLOSED_FLAGS))
        v2.verify_closed_flags(good)
        for bad in [good.replace('=null;','=true;',1), '\n'.join(good.splitlines()[1:]), good+'\n'+good.splitlines()[0], good.replace('RICH_CITY_BUILD','RICH_CITY_UNKNOWN'), good+'\nexport const RICH_CITY_EXTRA=null;']:
            with self.assertRaises(ValueError): v2.verify_closed_flags(bad)
    def test_exact_source(self):
        repo=pathlib.Path(__file__).resolve().parents[1]
        sha=os.environ.get('GS_REVIEW_SOURCE_SHA') or subprocess.check_output(['git','-C',str(repo),'rev-parse','HEAD'],text=True).strip()
        with tempfile.TemporaryDirectory() as d:
            a=pathlib.Path(d)/'a.zip'; b=pathlib.Path(d)/'b.zip'
            one=v2.build(repo,sha,a);two=v2.build(repo,sha,b)
            self.assertEqual(one,two);self.assertEqual(a.read_bytes(),b.read_bytes())
            self.assertEqual(one['source_count'],128);self.assertEqual(one['archive_members'],129)
            self.assertFalse(one['production_ready'])
            with zipfile.ZipFile(a) as z:
                pref='gramsetu/marketplace/'
                m=json.loads(z.read(pref+'review-manifest.json'))
                self.assertEqual(m['source_sha'],sha)
                self.assertEqual(m['source_allowlist_sha256'],v2.h((v2.HERE/'rich-city-closed-source-allowlist.json').read_bytes()))
                self.assertFalse(m['external_connections_allowed']);self.assertFalse(m['server_runtime_included']);self.assertFalse(m['deployable'])
                self.assertEqual(set(z.namelist()),{pref+n for n in m['files']}|{pref+'review-manifest.json'})
                self.assertNotIn('https://fonts.googleapis.com',z.read(pref+'index.html').decode())
                self.assertIn('Content-Security-Policy',z.read(pref+'index.html').decode())
            with self.assertRaises(ValueError):v2.build(repo,sha,a)
            with self.assertRaises(ValueError):v2.build(repo,'HEAD',pathlib.Path(d)/'c.zip')
            bogus=json.loads((v2.HERE/'rich-city-closed-source-allowlist.json').read_text());bogus['modules'].append('../private.mjs')
            (pathlib.Path(d)/'rich-city-closed-source-allowlist.json').write_text(json.dumps(bogus))
            with patch.object(v2,'HERE',pathlib.Path(d)),self.assertRaises(ValueError):v2.build(repo,sha,pathlib.Path(d)/'d.zip')
if __name__=='__main__': unittest.main()
