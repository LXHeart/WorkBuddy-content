import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT=Path('/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-test-team/scripts/visual_index.py')
spec=importlib.util.spec_from_file_location('visual_index',SCRIPT)
module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)

class VisualIndexTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name); self.image=self.root/'image.png'; self.image.write_bytes(b'image bytes A')
        self.manifest=self.root/'batch.json'; self.responses=self.root/'raw.jsonl'; self.output=self.root/'index.json'
        self.criteria={'caseId':'TC1-a','criterion':'visible','file':str(self.image),'imageSha256':module.sha256(self.image.read_bytes()),'expectedSource':'AC01/version1','captureSource':'results#attempt1'}
        self.batch={'schema':1,'batchId':'B1','baseline':'source1','reader':'judge','imageChannel':'native','criteria':[self.criteria]}
        self.raw={'caseId':'TC1-a','file':str(self.image),'verdict':'inconclusive','evidence':'needs geometry'}
        self.write()
    def write(self, rows=None):
        self.manifest.write_text(json.dumps(self.batch))
        self.responses.write_text('\n'.join(json.dumps(x) for x in (rows if rows is not None else [self.raw]))+'\n')
    def build(self): return module.build_index(self.manifest,self.responses)
    def cli(self): return subprocess.run([sys.executable,str(SCRIPT),'--manifest',str(self.manifest),'--responses',str(self.responses),'--output',str(self.output)],capture_output=True,text=True)
    def test_distinct_hashes_preserve_raw_verdict(self):
        result=self.build(); row=result['criteria'][0]
        self.assertEqual(row['verdict'],'inconclusive')
        self.assertEqual(row['imageSha256'],hashlib.sha256(self.image.read_bytes()).hexdigest())
        self.assertEqual(row['responseSha256'],hashlib.sha256(self.responses.read_bytes()).hexdigest())
        self.assertNotEqual(row['imageSha256'],row['responseSha256'])
        self.assertEqual(row['responseLine'],1)
    def test_tampered_image_rejected_zero_output(self):
        self.image.write_bytes(b'changed'); result=self.cli()
        self.assertNotEqual(result.returncode,0); self.assertFalse(self.output.exists())
    def test_swapped_response_hash_rejected(self):
        self.criteria['imageSha256']=module.sha256(self.responses.read_bytes()); self.write()
        with self.assertRaises(ValueError): self.build()
    def test_missing_response(self):
        self.write([])
        with self.assertRaises(ValueError): self.build()
    def test_duplicate_response(self):
        self.write([self.raw,self.raw])
        with self.assertRaises(ValueError): self.build()
    def test_unexpected_response(self):
        row=dict(self.raw,caseId='unknown'); self.write([row])
        with self.assertRaises(ValueError): self.build()
    def test_wrong_response_image(self):
        other=self.root/'other.png'; other.write_bytes(b'other'); self.raw['file']=str(other); self.write()
        with self.assertRaises(ValueError): self.build()
    def test_reference_drift(self):
        other=self.root/'ref.png'; other.write_bytes(b'reference')
        self.criteria['references']=[{'file':str(other),'imageSha256':module.sha256(other.read_bytes())}]
        self.write(); self.assertEqual(len(self.build()['criteria'][0]['references']),1)
        other.write_bytes(b'replaced')
        with self.assertRaises(ValueError): self.build()
    def test_image_limit_counts_unique_files_including_references(self):
        refs=[]
        for i in range(8):
            p=self.root/f'r{i}.png'; p.write_bytes(str(i).encode()); refs.append({'file':str(p),'imageSha256':module.sha256(p.read_bytes())})
        self.criteria['references']=refs; self.write()
        with self.assertRaises(ValueError): self.build()
        self.criteria['references']=refs[:7]; self.write(); self.assertEqual(len(self.build()['criteria']),1)
    def test_existing_output_not_overwritten(self):
        self.output.write_text('keep'); result=self.cli()
        self.assertNotEqual(result.returncode,0); self.assertEqual(self.output.read_text(),'keep')
    def test_bad_json_and_invalid_verdict(self):
        self.responses.write_text('not json')
        with self.assertRaises(ValueError): self.build()
        self.raw['verdict']='PASS'; self.write()
        with self.assertRaises(ValueError): self.build()
    def test_duplicate_dispatch_and_relative_path(self):
        self.batch['criteria'].append(copy.deepcopy(self.criteria)); self.write()
        with self.assertRaises(ValueError): self.build()
        self.batch['criteria']=self.batch['criteria'][:1]; self.criteria['file']='relative.png'; self.write()
        with self.assertRaises(ValueError): self.build()
    def test_cli_success_no_input_mutation(self):
        before=[p.read_bytes() for p in [self.image,self.manifest,self.responses]]
        result=self.cli(); self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(json.loads(self.output.read_text())['criteria'][0]['verdict'],'inconclusive')
        self.assertEqual(before,[p.read_bytes() for p in [self.image,self.manifest,self.responses]])

if __name__=='__main__': unittest.main(verbosity=2)
