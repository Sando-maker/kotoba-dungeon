import os, unittest

from tools import preload


class Preload(unittest.TestCase):
    def test_index_lists_every_module(self):
        html = preload.read(os.path.join(preload.WEB, 'index.html'))
        self.assertEqual(preload.render(html), html, 'run: py tools/preload.py')

    def test_graph_is_found(self):
        self.assertIn('js/sprites/bosses_hd.js', preload.modules())


if __name__ == '__main__':
    unittest.main()
