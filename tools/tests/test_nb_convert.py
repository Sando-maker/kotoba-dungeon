import os, sys, tempfile, unittest

try:
    import numpy as np
    from PIL import Image
except ImportError:                                     # the art tools' extras; the data build does not need them
    raise unittest.SkipTest('numpy / Pillow not installed')

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'art'))
import nb_convert as nb

COLS, ROWS, PITCH = 256, 144, 5.25                      # a 1344x756 sheet
INK, RED, BLUE = (20, 12, 28), (224, 71, 90), (47, 90, 168)


def sheet(width):
    """Two identical poses: a red body with a blue tail tip at the right end, on magenta, sparkle bottom right."""
    c = np.zeros((ROWS, COLS, 3), np.uint8); c[:] = (255, 0, 255)
    right = 238
    for x1 in (right - 124, right):
        x0 = x1 - width
        c[60:126, x0:x1] = INK
        c[61:125, x0 + 1:x1 - 1] = RED
        c[61:125, x1 - 9:x1 - 1] = BLUE
    big = np.array(Image.fromarray(c).resize((1344, 756), Image.NEAREST))
    big[612:660, 1200:1248] = (big[612:660, 1200:1248] * .7 + 255 * .3).astype(np.uint8)
    return big


class NbConvert(unittest.TestCase):
    def frames(self, width):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 's.png')
            Image.fromarray(sheet(width)).save(p)
            return nb.convert_native(p, 90, 96, nframes=2)[0]

    def test_art_under_the_sparkle_survives(self):
        a, b = self.frames(80)
        self.assertTrue((a == b).all(), 'the pose under the sparkle equals its untouched twin')

    def test_wide_creature_fits_whole(self):
        blue = nb.quantise(np.array([[BLUE]], float), np.array([[True]]), nb.to_lab(nb.load_palette()))[0, 0]
        for g in self.frames(110):
            xs = np.flatnonzero((g >= 0).any(0))
            self.assertGreaterEqual(xs[0], 1)
            self.assertLessEqual(xs[-1], 94)
            self.assertGreaterEqual(int((g == blue).any(0).sum()), 5, 'the tail tip is not cropped')


if __name__ == '__main__':
    unittest.main()
