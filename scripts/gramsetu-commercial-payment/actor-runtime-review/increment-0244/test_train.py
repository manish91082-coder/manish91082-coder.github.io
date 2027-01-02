import unittest
from train_synthetic import *
class TestSynthetic(unittest.TestCase):
 def test_reproducible(self):
  result=build();self.assertEqual((HERE/"experiment-artifact.json").read_bytes(),canonical(result));self.assertEqual((result["trainingPairs"],result["evaluationPairs"],result["modelCorrect"],result["baselineCorrect"]),(360,180,178,144))
 def test_explicit_choice_suggestions_only(self):
  w=build()["weights"];cards=[{"reference":"QA-REFERENCE-"+x,"synthetic":True,"features":v} for x,v in zip('ABCD',([10,0,0],[0,10,0],[0,0,10],[1,1,1]))]
  for p,expected in zip(PREFS,'ABC'):
   r=recommend(preference=p,candidates=cards,weights=w);self.assertEqual(r["suggestions"][0],"QA-REFERENCE-"+expected);self.assertEqual(len(r["suggestions"]),3)
   self.assertTrue(all(r[k] is False for k in ("automaticCartChange","automaticOrder","automaticPriceChange","purchaseEligibility")))
  for p in (None,"historic","location"):
   with self.assertRaises(ValueError):recommend(preference=p,candidates=cards,weights=w)
  for bad in ({"reference":"REAL-PRODUCT","synthetic":True,"features":[1,1,1]},{"reference":"QA-REFERENCE-A","synthetic":False,"features":[1,1,1]},{"reference":"QA-REFERENCE-A","synthetic":True,"features":[1,1,1],"userId":"raw"},{"reference":"QA-REFERENCE-A","synthetic":True,"features":[-1,1,1]}):
   with self.assertRaises(ValueError):recommend(preference="budget",candidates=[bad],weights=w)
if __name__=='__main__':unittest.main()
