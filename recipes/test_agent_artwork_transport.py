import base64
import hashlib
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_artwork_transport import prepare

class ArtworkTransportTest(unittest.TestCase):
    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            p = root/"source.png"
            Image.new("RGBA", (600,600), (0,0,0,0)).save(p)
            m = prepare(p,"icon",root/"out","apple")
            data = (root/"out"/m["file"]).read_bytes()
            joined = "".join((root/"out"/x["file"]).read_text("ascii") for x in m["parts"])
            self.assertEqual(base64.b64decode(joined,validate=True),data)
            self.assertEqual(m["sha256"],hashlib.sha256(data).hexdigest())
            self.assertEqual(m["gitBlobSha"],hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest())
            self.assertEqual((m["width"],m["height"]),(600,600))
    def test_refuse_wrong_step_dimensions(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            p = root/"source.png"
            Image.new("RGB",(1200,800)).save(p)
            with self.assertRaisesRegex(ValueError,"native 2:1"):
                prepare(p,"step",root/"out","step")
    def test_refuse_opaque_icon(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            p = root/"source.png"
            Image.new("RGB",(600,600)).save(p)
            with self.assertRaisesRegex(ValueError,"transparent"):
                prepare(p,"icon",root/"out","apple")
if __name__ == "__main__":
    unittest.main()
