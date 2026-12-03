"""Decodes QR matrices produced by core/qrcode.js with OpenCV. Run: python3 tests/qr_verify.py (needs node + opencv-python + numpy)."""
import json, subprocess, numpy as np, cv2, sys, os
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
texts = ['A', 'QR-9f2c41ab77de1c03', 'x' * 40, 'ScholarSuite|' + 'k' * 60, 'm' * 100, 'Ünïcode ✓ id', ''.join('abcdefghijklmnopqrstuvwxyz0123456789'[(i * 7 + 150) % 36] for i in range(150)), ''.join('abcdefghijklmnopqrstuvwxyz0123456789'[(i * 7 + 213) % 36] for i in range(213))]
js = "import {qrMatrix} from '%s/core/qrcode.js'; const t=%s; console.log(JSON.stringify(t.map(x=>qrMatrix(x).map(r=>r.map(Number)))));" % (root, json.dumps(texts))
mats = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, text=True, check=True).stdout)
bad = 0
for t, m in zip(texts, mats):
    m = np.array(m, dtype=np.uint8); ok = False
    for s in (6, 8, 10):  # detector quirks vary by scale; any scale decoding exactly proves the encoding
        img = (np.kron(np.pad(1 - m, 4, constant_values=1), np.ones((s, s), dtype=np.uint8)) * 255).astype(np.uint8)
        if cv2.QRCodeDetector().detectAndDecode(img)[0] == t: ok = True; break
    print('OK ' if ok else 'FAIL', len(t.encode()), 'bytes'); bad += (not ok)
sys.exit(1 if bad else 0)
