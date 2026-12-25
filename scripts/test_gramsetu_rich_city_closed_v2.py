"""New exact twenty-flag review source; original packager remains byte-identical."""
import os, tempfile, unittest, pathlib, subprocess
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
            self.assertEqual(v2.build(repo,sha,a),v2.build(repo,sha,b));self.assertEqual(a.read_bytes(),b.read_bytes())
if __name__=='__main__': unittest.main()
